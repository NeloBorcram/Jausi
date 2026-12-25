"""Verify the Keycloak default auth_time exception in the staging MFA checker."""
import runpy
from pathlib import Path
import unittest
from unittest.mock import patch


CHECKER = Path(__file__).resolve().parents[1] / "infra/identity/check-staging-privileged-mfa.py"


class StagingMfaMapperTest(unittest.TestCase):
    def setUp(self):
        self.check_mappers = runpy.run_path(str(CHECKER))["mappers"]
        self.policy = {"requiredIdTokenMappers": ["oidc-acr-mapper", "oidc-amr-mapper"]}
        self.stock = {
            "name": "auth_time",
            "protocol": "openid-connect",
            "protocolMapper": "oidc-usersessionmodel-note-mapper",
            "config": {"claim.name": "auth_time", "user.session.note": "AUTH_TIME",
                       "jsonType.label": "long", "id.token.claim": "true",
                       "access.token.claim": "true", "introspection.token.claim": "true"},
        }
        self.responses = {
            "/clients/app/protocol-mappers/models": [
                {"protocolMapper": provider, "config": {"id.token.claim": "true"}}
                for provider in self.policy["requiredIdTokenMappers"]
            ],
            "/clients/app/default-client-scopes": [{"id": "basic-id", "name": "basic"}],
            "/clients/app/optional-client-scopes": [],
            "/client-scopes/basic-id/protocol-mappers/models": [self.stock],
        }

    def check(self):
        with patch.dict(self.check_mappers.__globals__, read=self.responses.__getitem__):
            self.check_mappers({"id": "app"}, self.policy)

    def test_exact_native_default_auth_time_is_preserved(self):
        self.check()

    def test_custom_source_note_is_rejected(self):
        self.stock["config"]["user.session.note"] = "CUSTOM"
        with self.assertRaises(RuntimeError):
            self.check()

    def test_optional_auth_time_is_rejected(self):
        self.responses["/clients/app/optional-client-scopes"] = self.responses[
            "/clients/app/default-client-scopes"]
        self.responses["/clients/app/default-client-scopes"] = []
        with self.assertRaises(RuntimeError):
            self.check()

    def test_duplicate_auth_time_is_rejected(self):
        self.responses["/client-scopes/basic-id/protocol-mappers/models"].append(self.stock.copy())
        with self.assertRaises(RuntimeError):
            self.check()

    def test_custom_reserved_acr_and_amr_are_rejected(self):
        direct = self.responses["/clients/app/protocol-mappers/models"]
        for field in ("acr", "amr"):
            with self.subTest(field=field):
                direct.append({"config": {"claim.name": field}})
                try:
                    with self.assertRaises(RuntimeError):
                        self.check()
                finally:
                    direct.pop()
