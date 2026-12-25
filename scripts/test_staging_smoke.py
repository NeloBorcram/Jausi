"""Independent tests for read-only staging smoke checks."""
import json
import unittest
from unittest.mock import patch

from staging_smoke import APP_HOST, AUTH_HOST, ISSUER, fetch_https, run_checks


class StagingSmokeTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.overrides = {}

    def fetch(self, host, path, authorization=None):
        self.calls.append((host, path, authorization))
        key = (host, path, authorization is not None)
        if key in self.overrides:
            result = self.overrides[key]
            if isinstance(result, Exception):
                raise result
            return result
        if host == APP_HOST:
            if path == "/actuator/health":
                return 200, b'{"status":"UP"}'
            if path == "/login" and authorization is not None:
                return 200, b"<html>Login</html>"
            if authorization is not None and path.startswith("/api/"):
                return 401, b'{"error":{"code":"UNAUTHENTICATED"}}'
            return 401, b"Unauthorized"
        if host == AUTH_HOST:
            if path == "/realms/jausi/.well-known/openid-configuration":
                return 200, json.dumps({"issuer": ISSUER}).encode()
            if path.startswith("/admin/") or path.startswith("/realms/master/"):
                return 404, b"Not found"
            return 401, b"Unauthorized"
        raise AssertionError("Unexpected host")

    def test_transport_refuses_unlisted_host_path_and_auth_scope_before_network(self):
        with patch("staging_smoke.http.client.HTTPSConnection") as connection:
            for host,path,auth in [
                ("app.jausi.at", "/login", None),
                (APP_HOST, "/api/account", None),
                (AUTH_HOST, "/realms/jausi/.well-known/openid-configuration", "Basic fake"),
                (APP_HOST, "/actuator/health", "Basic fake"),
            ]:
                with self.subTest(host=host,path=path), self.assertRaises(ValueError):
                    fetch_https(host, path, auth)
            connection.assert_not_called()

    def test_transport_does_not_follow_redirect_and_checks_tls(self):
        import ssl
        with patch("staging_smoke.http.client.HTTPSConnection") as connection:
            remote = connection.return_value
            remote.getresponse.return_value.status = 302
            remote.getresponse.return_value.read.return_value = b"redirect"
            self.assertEqual(fetch_https(APP_HOST, "/login"), (302, b"redirect"))
            connection.assert_called_once()
            kwargs = connection.call_args.kwargs
            self.assertTrue(kwargs["context"].check_hostname)
            self.assertEqual(kwargs["context"].verify_mode, ssl.CERT_REQUIRED)
            remote.request.assert_called_once()
            self.assertEqual(remote.request.call_args.args, ("GET", "/login"))

    def test_public_checks_all_pass_and_only_fixed_hosts_contacted(self):
        checks = run_checks(self.fetch)
        self.assertTrue(checks)
        self.assertTrue(all(c.passed for c in checks))
        self.assertTrue(all(host in (APP_HOST, AUTH_HOST) and auth is None for host, _, auth in self.calls))

    def test_health_bad_issuer_redirect_and_public_protected_route_fail(self):
        for key, response in (
            ((APP_HOST, "/actuator/health", False), (200, b'{"status":"DOWN"}')),
            ((AUTH_HOST, "/realms/jausi/.well-known/openid-configuration", False), (200, b'{"issuer":"https://wrong.invalid"}')),
            ((AUTH_HOST, "/realms/jausi/.well-known/openid-configuration", False), (200, b'not-json')),
            ((APP_HOST, "/login", False), (302, b"redirect")),
            ((APP_HOST, "/api/session", False), (200, b"unexpected")),
            ((AUTH_HOST, "/admin/", False), (200, b"unexpected")),
        ):
            with self.subTest(key=key,response=response):
                self.overrides = {key: response}
                self.assertFalse(all(c.passed for c in run_checks(self.fetch)))

    def test_network_failure_report_is_redacted(self):
        self.overrides[(APP_HOST, "/actuator/health", False)] = RuntimeError("private-error-test-123")
        result = run_checks(self.fetch)
        self.assertFalse(all(c.passed for c in result))
        self.assertNotIn("private-error-test-123", repr(result))

    def test_credentialed_401_requires_the_app_error_envelope(self):
        for body in (
            b"<html>proxy response</html>",
            b'{"code":"UNAUTHENTICATED"}',
            b'{"error":{"code":"FORBIDDEN"}}',
            b'{"error":"UNAUTHENTICATED"}',
        ):
            with self.subTest(body=body):
                self.overrides[(APP_HOST, "/api/session", True)] = (401, body)
                result = run_checks(self.fetch, ("fake-user", "secret-test-only"))
                self.assertFalse(all(c.passed for c in result))
                self.assertNotIn(body.decode(), repr(result))

    def test_optional_credentials_never_sent_to_oidc_discovery(self):
        checks = run_checks(self.fetch, ("fake-user", "secret-test-only"))
        self.assertTrue(all(c.passed for c in checks))
        self.assertTrue(any(host == APP_HOST and path == "/login" and auth for host, path, auth in self.calls))
        self.assertTrue(all(auth is None for host, path, auth in self.calls
                            if host == AUTH_HOST and path.endswith("openid-configuration")))
        self.assertNotIn("secret-test-only", repr(checks))

    def test_receipt_is_revision_bound_and_never_claims_authenticated_flows(self):
        from staging_smoke import receipt
        checks=run_checks(self.fetch, ("fake-user", "secret-test-only"))
        report=receipt(checks,"a"*40,True)
        self.assertTrue(report["passed"])
        self.assertEqual("a"*40,report["revision"])
        self.assertIn("protected_app_authorization",report["coverage"])
        self.assertFalse(report["account_flows_executed"])
        self.assertNotIn("secret-test-only",repr(report))
        public=receipt(run_checks(self.fetch),"a"*40,False)
        self.assertNotIn("protected_app_authorization",public["coverage"])
        with self.assertRaises(ValueError):receipt(checks,"invalid",True)

if __name__ == "__main__":
    unittest.main()
