"""Protect the reviewed staging-only image transition and rollback."""
import sys
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

IDENTITY = Path(__file__).resolve().parents[1] / "infra/identity"
sys.path.insert(0, str(IDENTITY))
import staging_fgap_backport as backport


class FgapBackportTest(unittest.TestCase):
    def test_only_exact_single_staging_image_replaced(self):
        old = ("services:\n  staging-keycloak:\n    image: " + backport.BASE +
               "\n  identity-db:\n    image: postgres:17.7-alpine\n").encode()
        patched = backport.patch_compose(old)
        self.assertEqual(patched, old.replace(backport.BASE.encode(), backport.PATCHED.encode(), 1))
        for bad in (b"nothing", old + old, patched):
            with self.assertRaises(ValueError):
                backport.patch_compose(bad)

    def test_production_cannot_enter_staging_patch(self):
        backport.ops.select("production")
        with self.assertRaises(ValueError):
            with backport.activated():
                self.fail("production entered staging patch")

    def test_failed_acceptance_restores_exact_compose_and_image(self):
        backport.ops.select("staging")
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            compose = path / "compose.yml"
            raw = ("services:\n  staging-keycloak:\n    image: " + backport.BASE + "\n").encode()
            compose.write_bytes(raw)
            compose.chmod(0o600)
            # Fake only privileged Docker/file ownership operations. Actual file transitions run.
            before = {"image": backport.BASE, "environment": {"KC_HOSTNAME": "fixture"}}
            after = {**before, "image": backport.PATCHED}
            with patch.object(backport, "DIRECTORY", path), \
                 patch.object(backport.backup, "require_private_directory"), \
                 patch.object(backport, "config", side_effect=[before, after]), \
                 patch.object(backport, "image_id", side_effect=["stock", "patched"]), \
                 patch.object(backport, "healthy") as health, \
                 patch.object(backport, "stack") as stack, \
                 patch.object(backport.ops, "run"):
                # CI runs as a normal user. Override stat ownership check without changing file data.
                stat_result = compose.lstat()
                import os
                replacement = os.stat_result((*stat_result[:4], 0, *stat_result[5:]))
                original_lstat = Path.lstat
                def owned(self):
                    return replacement if self == compose else original_lstat(self)
                with patch.object(Path, "lstat", owned):
                    with self.assertRaisesRegex(RuntimeError, "probe denied"):
                        with backport.activated():
                            self.assertIn(backport.PATCHED.encode(), compose.read_bytes())
                            raise RuntimeError("probe denied")
            self.assertEqual(compose.read_bytes(), raw)
            self.assertEqual(stack.call_count, 2)
            self.assertEqual([call.args for call in health.call_args_list],
                             [("stock",), ("patched",), ("stock",)])
            self.assertEqual(len(list(path.glob("compose.yml.before-fgap-*"))), 1)


if __name__ == "__main__":
    unittest.main()
