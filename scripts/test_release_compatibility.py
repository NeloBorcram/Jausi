"""CI acceptance test: old -> candidate -> old -> candidate on one throwaway DB.

No production data, configured identity provider, or deployment credentials are used.
The previous binary and the candidate are supplied by CI. This exercises the stable
legacy API only, not all contracts or the identity cutover.
"""
from contextlib import contextmanager
import http.cookiejar
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = "http://127.0.0.1:18080"
PASSWORD = "Compatibility-test-123!"
DB_URL = "jdbc:postgresql://127.0.0.1:5432/jausi_compatibility"


def check(condition, message):
    if not condition:
        raise AssertionError(message)


class Client:
    def __init__(self):
        self.cookies = http.cookiejar.CookieJar()
        self.http = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookies),
            urllib.request.ProxyHandler({}),
        )

    def request(self, method, path, status, body=None, csrf=True):
        headers = {"Accept": "application/json", "Accept-Language": "en"}
        payload = None
        if body is not None:
            payload = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if method not in ("GET", "HEAD") and csrf:
            # Fetch a fresh token from the current app after session rotation.
            self._send("GET", "/api/session", {200, 401}, None, headers)
            token = next((c.value for c in self.cookies if c.name == "XSRF-TOKEN"), None)
            check(token is not None, "Missing CSRF cookie")
            headers["X-XSRF-TOKEN"] = urllib.parse.unquote(token)
        return self._send(method, path, {status}, payload, headers)

    def _send(self, method, path, statuses, body, headers):
        request = urllib.request.Request(BASE + path, data=body, headers=headers, method=method)
        try:
            response = self.http.open(request, timeout=12)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = response.read()
            check(response.status in statuses,
                  f"{method} {path}: expected {statuses}, received {response.status}")
            return json.loads(data) if data else None

    def authenticate(self, email, register=False):
        self.request("GET", "/api/session", 401)
        body = {"email": email, "password": PASSWORD}
        path, status = ("/api/account", 201) if register else ("/api/session", 200)
        result = self.request("POST", path, status, body)
        check(result["email"] == email, "Wrong authenticated account")
        check(self.request("GET", "/api/session", 200)["email"] == email,
              "Session not established")
        return self

    def pantry(self):
        return {item["ingredientId"]: bool(item.get("usedUp", False))
                for item in self.request("GET", "/api/pantry", 200)}

    def recipe(self, name, ingredient):
        return self.request("POST", "/api/recipes", 201, {
            "name": name, "ingredients": [{"ingredientId": ingredient, "quantity": "1"}],
            "instructions": "Compatibility test only",
        })["id"]

    def recipes(self):
        return {item["name"] for item in self.request("GET", "/api/recipes", 200)}


@contextmanager
def app(jar, label):
    # Fixed loopback-only CI database and throwaway fixture credentials.
    # Do not inherit a configured datasource, active IdP or production credentials.
    env = dict(os.environ, SPRING_DATASOURCE_URL=DB_URL,
               SPRING_DATASOURCE_USERNAME="postgres",
               SPRING_DATASOURCE_PASSWORD="compat-ci-only",
               SPRING_PROFILES_ACTIVE="default", JAUSI_IDENTITY_ENABLED="false",
               SERVER_SERVLET_SESSION_COOKIE_SECURE="false", SERVER_PORT="18080",
               SERVER_ADDRESS="127.0.0.1")
    with tempfile.TemporaryFile(mode="w+b") as output:
        print(f"Starting {label}", flush=True)
        process = subprocess.Popen(["java", "-jar", str(Path(jar).resolve())],
                                   env=env, stdout=output, stderr=subprocess.STDOUT)
        try:
            health = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            for _ in range(90):
                check(process.poll() is None, f"{label} exited before readiness")
                try:
                    with health.open(BASE + "/actuator/health", timeout=2) as response:
                        if json.load(response)["status"] == "UP":
                            break
                except (OSError, ValueError):
                    pass
                time.sleep(2)
            else:
                raise RuntimeError(f"{label} never became healthy")
            yield
        except BaseException:
            output.seek(0)
            print(output.read().decode(errors="replace")[-20000:], file=sys.stderr)
            raise
        finally:
            process.terminate()
            try:
                process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def scenario(previous, candidate):
    old_email = f"compat-{uuid.uuid4()}@example.org"
    new_email = f"compat-{uuid.uuid4()}@example.org"
    with app(previous, "N-1 / initial"):
        owner = Client().authenticate(old_email, register=True)
        catalog = owner.request("GET", "/api/ingredients", 200)
        check(len(catalog) >= 2, "Fixture requires two catalog ingredients")
        first, second = catalog[0]["id"], catalog[1]["id"]
        owner.request("PUT", f"/api/pantry/{first}", 200)
        first_recipe = owner.recipe("Compatibility previous recipe", first)
        check(owner.pantry() == {first: False}, "Initial write missing")
    with app(candidate, "N / upgrade"):
        owner = Client().authenticate(old_email)
        check(owner.pantry() == {first: False}, "Upgrade lost previous pantry")
        check(owner.recipes() == {"Compatibility previous recipe"}, "Upgrade lost recipe")
        owner.request("PUT", f"/api/pantry/{second}", 200)
        second_recipe = owner.recipe("Compatibility candidate recipe", second)
        other = Client().authenticate(new_email, register=True)
        check(other.pantry() == {}, "Candidate leaked account pantry")
        other.request("GET", f"/api/recipes/{first_recipe}", 404)
        other.request("PUT", f"/api/pantry/{second}", 200)
        Client().request("GET", "/api/pantry", 401)
    with app(previous, "N-1 / rollback without schema downgrade"):
        owner = Client().authenticate(old_email)
        check(owner.pantry() == {first: False, second: False}, "Rollback lost new writes")
        check(owner.recipes() == {"Compatibility previous recipe", "Compatibility candidate recipe"},
              "Rollback cannot read candidate recipes")
        owner.request("PUT", f"/api/pantry/{second}/used-up", 200)
        other = Client().authenticate(new_email)
        check(other.pantry() == {second: False}, "Rollback lost or mixed candidate account")
        other.request("GET", f"/api/recipes/{second_recipe}", 404)
        Client().request("GET", "/api/pantry", 401)
    with app(candidate, "N / re-promotion"):
        owner = Client().authenticate(old_email)
        check(owner.pantry() == {first: False, second: True}, "Re-promotion lost rollback writes")
        check(owner.recipes() == {"Compatibility previous recipe", "Compatibility candidate recipe"},
              "Re-promotion lost recipes")
        other = Client().authenticate(new_email)
        check(other.pantry() == {second: False}, "Re-promotion mixed accounts")
    print("N-1 compatibility smoke test passed", flush=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: test_release_compatibility.py PREVIOUS_JAR CANDIDATE_JAR")
    if os.environ.get("GITHUB_ACTIONS") != "true":
        sys.exit("Use only a disposable GitHub Actions compatibility database")
    for jar in sys.argv[1:]:
        check(Path(jar).is_file(), f"Missing artifact: {jar}")
    scenario(*sys.argv[1:])
