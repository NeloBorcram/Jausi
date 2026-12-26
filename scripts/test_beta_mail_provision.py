"""Exercise private optional relay provisioning with synthetic settings only."""
import importlib.util
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

IDENTITY = Path(__file__).resolve().parents[1] / "infra/identity"
sys.path.insert(0, str(IDENTITY))
spec = importlib.util.spec_from_file_location("admin_write_setup", IDENTITY / "admin_write_setup.py")
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

CONFIG = b"""SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525
SMTP_FROM=noreply@jausi.at
SMTP_USER=fixture@smtp-brevo.com
SMTP_PASSWORD=synthetic-password-at-least-20
KC_BOOTSTRAP_ADMIN_PASSWORD=not-a-mail-secret
IDENTITY_DB_PASSWORD=not-a-mail-secret
"""


class BetaMailProvisionTest(unittest.TestCase):
    def test_only_exact_relay_values_copied(self):
        settings = setup.beta_mail_settings(CONFIG)
        self.assertEqual(settings, {
            "JAUSI_BETA_MAIL_ENABLED": "true",
            "JAUSI_BETA_MAIL_HOST": "smtp-relay.brevo.com",
            "JAUSI_BETA_MAIL_PORT": "2525",
            "JAUSI_BETA_MAIL_FROM": "noreply@jausi.at",
            "JAUSI_BETA_MAIL_USERNAME": "fixture@smtp-brevo.com",
            "JAUSI_BETA_MAIL_PASSWORD": "synthetic-password-at-least-20",
        })

    def test_ambiguous_or_inappropriate_settings_are_not_copied(self):
        for changed in (
            CONFIG.replace(b"noreply@jausi.at", b"admin@jausi.at"),
            CONFIG.replace(b"smtp-relay.brevo.com", b"other.example"),
            CONFIG.replace(b"2525", b"25"),
            CONFIG.replace(b"fixture@smtp-brevo.com", b"fixture@example.invalid"),
            CONFIG.replace(b"synthetic-password-at-least-20", b"too-short"),
            CONFIG + b"SMTP_PASSWORD=duplicate-secret\n",
            CONFIG.replace(b"SMTP_PASSWORD=", b"export SMTP_PASSWORD="),
            CONFIG.replace(b"SMTP_PASSWORD=", b"SMTP_PASSWORD ="),
            CONFIG.replace(b"SMTP_PASSWORD=synthetic-password-at-least-20",
                           b"SMTP_PASSWORD=${PRIVATE_SECRET}"),
        ):
            with self.subTest():
                self.assertEqual(setup.beta_mail_settings(changed), {})

    def test_setup_skips_without_exposing_credentials_or_blocking_role_setup(self):
        identity = Path("/opt/jausi-staging-identity")
        with patch.object(setup.backup, "require_private_directory") as directory, \
                patch.object(setup.ops, "private", return_value=CONFIG.replace(
                    b"noreply@jausi.at", b"different@jausi.at")) as private, \
                patch.object(setup.ops, "report") as report:
            self.assertEqual(setup.optional_beta_mail_settings(identity, {}), {})
            directory.assert_called_once_with(identity)
            private.assert_called_once_with(identity / ".env")
            report.assert_called_once_with(
                "Beta mail: skipped; private noreply relay configuration unavailable or invalid")

    def test_existing_app_specific_configuration_is_not_overwritten(self):
        with patch.object(setup.ops, "private") as private, patch.object(setup.ops, "report") as report:
            self.assertEqual(setup.optional_beta_mail_settings(Path("/fixture"),
                             {"JAUSI_BETA_MAIL_ENABLED": "false"}), {})
            private.assert_not_called()
            report.assert_called_once_with("Beta mail: existing app configuration retained")

    def test_valid_config_is_provisioned_without_claiming_delivery(self):
        with patch.object(setup.backup, "require_private_directory"), \
                patch.object(setup.ops, "private", return_value=CONFIG), \
                patch.object(setup.ops, "report") as report:
            settings = setup.optional_beta_mail_settings(Path("/fixture"), {})
            self.assertEqual(settings, setup.beta_mail_settings(CONFIG))
            report.assert_called_once_with(
                "Beta mail: relay configured for application; delivery not tested")


if __name__ == "__main__":
    unittest.main()
