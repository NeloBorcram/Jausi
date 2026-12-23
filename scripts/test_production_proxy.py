"""Independent tests for the opt-in Compose file transformation; no VPS effects."""

import importlib.util
import pathlib
import unittest

MODULE = pathlib.Path(__file__).resolve().parents[1] / "infra/identity/production_proxy_plan.py"
spec = importlib.util.spec_from_file_location("production_proxy_plan", MODULE)
plan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plan)

OLD = "COMPOSE_FILE=compose.yml:compose.staging-proxy.yml"
NEW = OLD + ":/opt/jausi-production-identity/compose.production-proxy.yml"


class ComposePlanTest(unittest.TestCase):
    def test_enable_preserves_unrelated_lines_bytes_and_order(self):
        previous = "# sample\nPASSWORD=example-not-a-secret\n\n" + OLD + "\n# end\n"
        self.assertEqual(plan.update_compose_file(previous, True), previous.replace(OLD, NEW))

    def test_disable_restores_exact_original(self):
        previous = "# sample\n" + OLD + "\nPASSWORD=opaque-value\n"
        self.assertEqual(plan.update_compose_file(plan.update_compose_file(previous, True), False), previous)

    def test_line_endings_and_missing_final_newline_preserved(self):
        for original in ("# note\r\n" + OLD + "\r\n", "# note\n" + OLD, OLD):
            with self.subTest(original=original):
                updated = plan.update_compose_file(original, True)
                self.assertEqual(updated, original.replace(OLD, NEW))
                self.assertEqual(plan.update_compose_file(updated, False), original)

    def test_unexpected_or_ambiguous_values_fail_closed(self):
        for content in (
            "PASSWORD=example\n",
            "# " + OLD + "\n",
            OLD + "\n" + OLD + "\n",
            OLD + "\n" + NEW + "\n",
            OLD + "\n COMPOSE_FILE=other\n",
            OLD + "\nexport COMPOSE_FILE=other\n",
            "COMPOSE_FILE=\"compose.yml:compose.staging-proxy.yml\"\n",
            "COMPOSE_FILE=compose.yml\n",
            "COMPOSE_FILE=compose.yml:compose.staging-proxy.yml:other.yml\n",
            OLD + " # inline comment\n",
            "COMPOSE_FILE =compose.yml:compose.staging-proxy.yml\n",
        ):
            with self.subTest(content=content), self.assertRaises(ValueError):
                plan.update_compose_file(content, True)

    def test_wrong_direction_does_not_silently_change_state(self):
        for content, enable in ((NEW, True), (OLD, False)):
            with self.subTest(content=content, enable=enable), self.assertRaises(ValueError):
                plan.update_compose_file(content, enable)

    def test_other_keys_and_comments_are_not_compose_assignments(self):
        previous = "# " + OLD + "\nOTHER_COMPOSE_FILE=x\n" + OLD + "\n"
        self.assertEqual(plan.update_compose_file(previous, True), "# " + OLD + "\nOTHER_COMPOSE_FILE=x\n" + NEW + "\n")


class OverlayPlanTest(unittest.TestCase):
    def setUp(self):
        import copy

        self.before = {
            "name": "jausi-netcup",
            "services": {
                "app": {"image": "app:example", "networks": {"frontend": None}},
                "postgres": {"image": "postgres:example", "networks": {"database": None}},
                "caddy": {
                    "image": "caddy:example",
                    "networks": {"frontend": None, "staging-edge": None},
                    "volumes": [{"type": "bind", "source": "/opt/jausi-netcup/Caddyfile", "target": "/etc/caddy/Caddyfile", "read_only": True}],
                    "ports": [{"target": 443, "published": "443"}],
                },
            },
            "networks": {"frontend": {"name": "jausi-netcup_frontend"}, "staging-edge": {"name": "jausi-staging-edge", "external": True}, "database": {"internal": True}},
            "volumes": {"caddy-data": {"name": "jausi-netcup_caddy-data"}},
        }
        self.after = copy.deepcopy(self.before)
        self.after["services"]["caddy"]["networks"]["production-identity-edge"] = None
        self.after["services"]["caddy"]["volumes"].append({"type": "bind", "source": "/opt/jausi-production-identity/auth-production.caddy", "target": "/etc/caddy/staging/auth-production.caddy", "read_only": True, "bind": {"create_host_path": True}})
        self.after["networks"]["production-identity-edge"] = {"name": "jausi-production-edge", "external": True}

    def test_only_exact_intended_overlay_passes(self):
        plan.validate_overlay(self.before, self.after)

    def test_changes_to_other_services_are_rejected(self):
        self.after["services"]["app"]["image"] = "app:changed"
        with self.assertRaises(ValueError):
            plan.validate_overlay(self.before, self.after)

    def test_writable_proxy_mount_is_rejected(self):
        self.after["services"]["caddy"]["volumes"][-1]["read_only"] = False
        with self.assertRaises(ValueError):
            plan.validate_overlay(self.before, self.after)

    def test_wrong_external_network_is_rejected(self):
        self.after["networks"]["production-identity-edge"]["name"] = "wrong-network"
        with self.assertRaises(ValueError):
            plan.validate_overlay(self.before, self.after)

    def test_empty_compose_ipam_default_is_allowed(self):
        self.after["networks"]["production-identity-edge"]["ipam"] = {}
        plan.validate_overlay(self.before, self.after)

    def test_explicit_ipam_config_is_rejected(self):
        self.after["networks"]["production-identity-edge"]["ipam"] = {
            "config": [{"subnet": "192.0.2.0/24"}]
        }
        with self.assertRaises(ValueError):
            plan.validate_overlay(self.before, self.after)

    def test_caddy_ports_changed_is_rejected(self):
        self.after["services"]["caddy"]["ports"].append({"target": 8080, "published": "8080"})
        with self.assertRaises(ValueError):
            plan.validate_overlay(self.before, self.after)


if __name__ == "__main__":
    unittest.main()
