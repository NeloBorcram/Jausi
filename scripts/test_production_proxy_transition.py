"""Independent tests for the reversible production proxy transition."""
import importlib.util
import pathlib
import sys
import unittest

IDENTITY = pathlib.Path(__file__).resolve().parents[1] / "infra/identity"
sys.path.insert(0, str(IDENTITY))
from production_proxy_transition import transition, validate_publication_gate

BASE = b"COMPOSE_FILE=compose.yml:compose.staging-proxy.yml"
WITH_PROXY = BASE + b":/opt/jausi-production-identity/compose.production-proxy.yml"
ORIGINAL = b"# unchanged\r\n" + BASE + b"\r\nOTHER=example\r\n"
CANDIDATE = ORIGINAL.replace(BASE, WITH_PROXY)


class TransitionTest(unittest.TestCase):
    def execute(self, original=ORIGINAL, enable=True, fail=()):
        events = []
        calls = 0

        def record(*event):
            nonlocal calls
            calls += 1
            events.append(event)
            if calls in fail:
                raise OSError("simulated failure")

        try:
            transition(original, enable, persist=lambda value: record("persist", value),
                       recreate=lambda: record("recreate"),
                       verify=lambda enabled: record("verify", enabled))
            return events, None
        except Exception as exc:
            return events, exc

    def test_enable_exact_order_and_byte_preservation(self):
        events, err = self.execute()
        self.assertIsNone(err)
        self.assertEqual(events, [("persist", CANDIDATE), ("recreate",), ("verify", True)])

    def test_disable_exact_order_and_byte_preservation(self):
        events, err = self.execute(CANDIDATE, False)
        self.assertIsNone(err)
        self.assertEqual(events, [("persist", ORIGINAL), ("recreate",), ("verify", False)])

    def test_each_forward_failure_restores_original_and_verifies(self):
        forward = [("persist", CANDIDATE), ("recreate",), ("verify", True)]
        rollback = [("persist", ORIGINAL), ("recreate",), ("verify", False)]
        for step in (1, 2, 3):
            with self.subTest(step=step):
                events, err = self.execute(fail=(step,))
                self.assertIsInstance(err, RuntimeError)
                self.assertEqual(events, forward[:step] + rollback)

    def test_disable_failure_restores_enabled_config(self):
        events, err = self.execute(CANDIDATE, False, fail=(3,))
        self.assertIsInstance(err, RuntimeError)
        self.assertEqual(events[-3:], [("persist", CANDIDATE), ("recreate",), ("verify", True)])

    def test_rollback_failure_never_reports_success(self):
        _, restored = self.execute(fail=(3,))
        for step in (4, 5, 6):
            with self.subTest(step=step):
                events, err = self.execute(fail=(3, step))
                self.assertIsInstance(err, RuntimeError)
                self.assertNotEqual(str(err), str(restored))

    def test_invalid_input_never_invokes_callbacks(self):
        for bad in (b"OTHER=value", ORIGINAL + b"\n" + BASE, CANDIDATE, b"\xff"):
            with self.subTest(bad=bad):
                events, err = self.execute(bad)
                self.assertIsNotNone(err)
                self.assertEqual(events, [])


class PublicationGateTest(unittest.TestCase):
    def setUp(self):
        self.realm = dict(realm="jausi", enabled=True, registrationAllowed=False,
                          verifyEmail=True, sslRequired="all", bruteForceProtected=True)
        self.providers = [dict(alias="google", providerId="google", enabled=False, trustEmail=False,
                               storeToken=False, firstBrokerLoginFlowAlias="first broker login",
                               config=dict(useJwksUrl="true", defaultScope="openid profile email",
                                           clientId="123456789-test.apps.googleusercontent.com"))]
        self.client = dict(clientId="jausi", enabled=True, protocol="openid-connect",
                           publicClient=False, standardFlowEnabled=True,
                           implicitFlowEnabled=False, directAccessGrantsEnabled=False,
                           serviceAccountsEnabled=False,
                           redirectUris=["https://app.jausi.at/login/oauth2/code/keycloak"],
                           webOrigins=[], attributes={"pkce.code.challenge.method":"S256"})
        self.environment = {}

    def check(self):
        validate_publication_gate(self.realm, self.providers, self.client, self.environment)

    def test_isolated_prepared_settings_allow_publication_preflight(self):
        self.check()

    def test_public_registration_is_blocked(self):
        self.realm["registrationAllowed"] = True
        with self.assertRaises(ValueError):
            self.check()

    def test_enabled_or_unexpected_broker_is_blocked(self):
        self.providers[0]["enabled"] = True
        with self.assertRaises(ValueError):
            self.check()
        self.providers[0]["enabled"] = False
        self.providers.append(dict(alias="other", enabled=False))
        with self.assertRaises(ValueError):
            self.check()

    def test_wildcard_redirect_is_blocked(self):
        self.client["redirectUris"] = ["https://app.jausi.at/*"]
        with self.assertRaises(ValueError):
            self.check()

    def test_active_identity_profile_is_blocked(self):
        self.environment["SPRING_PROFILES_ACTIVE"] = "identity"
        with self.assertRaises(ValueError):
            self.check()


if __name__ == "__main__":
    unittest.main()
