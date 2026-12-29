import unittest

from ci_changes import classify


class ChangeClassificationTests(unittest.TestCase):
    def enabled(self, *paths):
        return {name for name, required in classify(paths).items() if required}

    def test_documentation_needs_no_application_or_infrastructure_checks(self):
        self.assertEqual(self.enabled("docs/testing.md", "README.md", ".github/rulesets/main.json"), set())

    def test_frontend_changes_do_not_start_java_or_release_jobs(self):
        self.assertEqual(self.enabled("frontend/e2e/example.spec.ts"), {"frontend"})

    def test_backend_changes_include_configuration_and_catalog_checks(self):
        self.assertEqual(self.enabled("backend/pom.xml"), {"backend", "infra", "catalog"})

    def test_api_change_validates_contract_and_both_app_parts(self):
        self.assertEqual(self.enabled("api/openapi.yaml"), {"frontend", "backend", "api"})

    def test_data_change_runs_catalog_and_both_app_parts(self):
        self.assertEqual(self.enabled("data/seed/ingredients.csv"), {"frontend", "backend", "catalog"})

    def test_server_setup_only_runs_infrastructure_checks(self):
        self.assertEqual(self.enabled("infra/netcup/release.sh"), {"infra"})

    def test_identity_change_selects_real_keycloak_without_browser_checks(self):
        for path in ("infra/identity/admin_write_setup.py", "infra/identity/fgap-backport/Dockerfile",
                     "scripts/check_keycloak_writer_integration.py"):
            self.assertEqual(self.enabled(path), {"infra", "identity"})

    def test_unclassified_shared_paths_fail_conservatively(self):
        self.assertEqual(self.enabled(".github/workflows/app-ci.yml"), {"frontend", "backend", "infra", "api", "catalog", "workflows", "identity"})
        self.assertEqual(self.enabled("new-folder/unknown.txt"), {"frontend", "backend", "infra", "api", "catalog"})

    def test_combined_changes_union_the_required_checks(self):
        self.assertEqual(self.enabled("frontend/src/main.ts", "infra/netcup/compose.yml"), {"frontend", "infra"})
