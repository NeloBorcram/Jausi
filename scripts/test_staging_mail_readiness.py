"""Private staging account-lifecycle readiness acceptance tests.

No actual mail, Docker, credentials, or account data is used.
"""
import copy
import importlib.util
import unittest
from pathlib import Path
from unittest.mock import Mock, call

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "jausi-staging-identity"
REALM = {
    "realm": "jausi",
    "enabled": True,
    "sslRequired": "all",
    "registrationAllowed": True,
    "registrationEmailAsUsername": True,
    "loginWithEmailAllowed": True,
    "duplicateEmailsAllowed": False,
    "verifyEmail": True,
    "resetPasswordAllowed": True,
    "bruteForceProtected": True,
    "actionTokenGeneratedByUserLifespan": 300,
    "smtpServer": {
        "host": "smtp-relay.brevo.com",
        "port": "2525",
        "from": "staging@example.invalid",
        "auth": "true",
        "starttls": "true",
        "ssl": "false",
        "user": "synthetic-placeholder",
        "password": "synthetic-placeholder",
    },
}
ACTIONS = [
    {"alias": "VERIFY_EMAIL", "providerId": "VERIFY_EMAIL", "enabled": True},
    {"alias": "UPDATE_PASSWORD", "providerId": "UPDATE_PASSWORD", "enabled": True},
    {"alias": "UPDATE_PROFILE", "providerId": "UPDATE_PROFILE", "enabled": True},
]


class StagingMailReadinessTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "staging_mail_readiness", ROOT / "infra/identity/check-staging-mail-readiness.py")
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.realm = copy.deepcopy(REALM)
        self.actions = copy.deepcopy(ACTIONS)
        self.read = Mock(side_effect=self.read_state)

    def read_state(self, resource=""):
        if resource == "":
            return self.realm
        if resource == "authentication/required-actions":
            return self.actions
        self.fail("Unexpected read outside the private realm and required actions")

    def verify(self, project=PROJECT):
        return self.module.verify_mail_readiness(project, self.read)

    def test_reads_only_the_staging_realm_and_required_actions(self):
        self.assertIsNone(self.verify())
        self.assertEqual(self.read.call_args_list, [
            call(), call("authentication/required-actions")
        ])

    def test_wrong_project_rejected_without_reads(self):
        for project in ("jausi-production-identity", "", None):
            with self.subTest(project=project):
                with self.assertRaises(RuntimeError):
                    self.verify(project)
        self.read.assert_not_called()

    def test_rejects_missing_or_insecure_realm_policies(self):
        for key in ("realm", "enabled", "sslRequired", "registrationAllowed",
                    "registrationEmailAsUsername", "loginWithEmailAllowed",
                    "duplicateEmailsAllowed", "verifyEmail", "resetPasswordAllowed",
                    "bruteForceProtected"):
            with self.subTest(key=key):
                self.realm = copy.deepcopy(REALM)
                del self.realm[key]
                with self.assertRaises(RuntimeError):
                    self.verify()
                self.realm = copy.deepcopy(REALM)
                value = self.realm[key]
                self.realm[key] = not value if type(value) is bool else "other"
                with self.assertRaises(RuntimeError):
                    self.verify()

    def test_boolean_strings_and_numbers_are_not_valid_policies(self):
        for value in (1, "true", None):
            with self.subTest(value=value):
                self.realm["verifyEmail"] = value
                with self.assertRaises(RuntimeError):
                    self.verify()

    def test_user_generated_verification_and_reset_lifetime_is_bounded(self):
        for value in (None, 0, -1, 301, 86400, "300", True):
            with self.subTest(value=value):
                self.realm["actionTokenGeneratedByUserLifespan"] = value
                with self.assertRaises(RuntimeError):
                    self.verify()
        for value in (1, 120, 300):
            self.realm["actionTokenGeneratedByUserLifespan"] = value
            self.assertIsNone(self.verify())

    def test_smtp_requires_expected_private_config_shape_and_starttls(self):
        for key, value in (("host", "smtp.example.invalid"), ("port", "25"),
                           ("starttls", "false"), ("ssl", "true"), ("auth", "false"),
                           ("starttls", True), ("from", "not-an-address"),
                           ("from", "a@example.invalid\r\nBcc: b@example.invalid"),
                           ("from", "${SMTP_FROM}"), ("user", ""),
                           ("user", "${SMTP_USER}")):
            with self.subTest(key=key, value=value):
                self.realm = copy.deepcopy(REALM)
                self.realm["smtpServer"][key] = value
                with self.assertRaises(RuntimeError):
                    self.verify()

    def test_password_may_be_masked_or_omitted_because_readiness_does_not_verify_it(self):
        for value in ("**********", None):
            with self.subTest(value=value):
                self.realm["smtpServer"]["password"] = value
                self.assertIsNone(self.verify())
        del self.realm["smtpServer"]["password"]
        self.assertIsNone(self.verify())

    def test_missing_ambiguous_disabled_or_wrong_provider_required_action_rejected(self):
        for alias in ("VERIFY_EMAIL", "UPDATE_PASSWORD"):
            source = next(action for action in ACTIONS if action["alias"] == alias)
            for replacement in ([], [dict(source, enabled=False)],
                                [dict(source, enabled="true")],
                                [dict(source, providerId="unexpected")],
                                [source, source]):
                with self.subTest(alias=alias, replacement=replacement):
                    self.actions = [action for action in ACTIONS
                                    if action["alias"] != alias] + replacement
                    with self.assertRaises(RuntimeError):
                        self.verify()

    def test_malformed_realm_and_actions_fail_without_echoing_data(self):
        self.realm = {"realm": "sensitive-synthetic-value"}
        with self.assertRaises(RuntimeError) as error:
            self.verify()
        self.assertNotIn("sensitive-synthetic-value", str(error.exception))
        self.realm = copy.deepcopy(REALM)
        for malformed in (None, {}, [None], ["sensitive-synthetic-value"]):
            self.actions = malformed
            with self.assertRaises(RuntimeError) as error:
                self.verify()
            self.assertNotIn("sensitive-synthetic-value", str(error.exception))

    def test_config_error_does_not_echo_smtp_fields(self):
        self.realm["smtpServer"]["host"] = "sensitive-synthetic-value"
        with self.assertRaises(RuntimeError) as error:
            self.verify()
        self.assertNotIn("sensitive-synthetic-value", str(error.exception))


if __name__ == "__main__":
    unittest.main()
