"""Check the exact PAT allowlist, Swagger security alternatives and staging proxy boundary."""
import re
import unittest
from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]


class PersonalAccessTokenContractTest(unittest.TestCase):
    def test_contract_matches_explicit_product_allowlist(self):
        contract = yaml.safe_load((ROOT / "api/openapi.yaml").read_text())
        actual = {}
        for path, methods in contract["paths"].items():
            for method, operation in methods.items():
                if not isinstance(operation, dict) or "x-jausi-pat-scope" not in operation:
                    continue
                self.assertEqual(operation["security"], [
                    {"session": []}, {"personalAccessToken": []}, {"stagingPersonalAccessToken": []}
                ])
                pattern = re.sub(
                    r"\{[^}]+\}",
                    lambda _: "[A-Za-z0-9_-]{1,80}" if path.startswith("/recipes/starter/")
                    else "[1-9][0-9]{0,18}", path,
                )
                actual[method.upper(), "/api" + pattern] = operation["x-jausi-pat-scope"]
        policy = (ROOT / "backend/src/main/java/at/jausi/account/PersonalAccessTokenPolicy.java").read_text()
        expected = {(method, path): scope for method, path, scope in re.findall(
            r'new Rule\(\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)"\s*\)', policy
        )}
        self.assertEqual(actual, expected)
        self.assertTrue(expected)
        self.assertTrue(all(not path.startswith("/api/admin/") for _, path in expected))
        self.assertEqual(set(actual.values()), set(contract["components"]["schemas"]["PersonalAccessTokenScope"]["enum"]))

    def test_basic_proxy_does_not_consume_personal_token_header(self):
        caddy = (ROOT / "infra/netcup/staging.caddy").read_text()
        self.assertIn("basic_auth @protected", caddy)
        self.assertIn("reverse_proxy staging-app:8080", caddy)
        self.assertIn("header_up -Authorization", caddy)
        self.assertNotRegex(caddy, r"(?i)header_up\s+[-+]?X-Jausi-PAT")
        contract = yaml.safe_load((ROOT / "api/openapi.yaml").read_text())
        self.assertEqual(contract["components"]["securitySchemes"]["stagingPersonalAccessToken"]["name"],
                         "X-Jausi-PAT")


if __name__ == "__main__":
    unittest.main()
