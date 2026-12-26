"""Operator tests. No network, secrets or Docker needed."""
import sys
import unittest
from unittest.mock import patch, Mock
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "infra" / "identity"))
if sys.platform == "win32":
    with patch.dict(sys.modules, {"fcntl": Mock()}):
        import owner_console as ops
else:
    import owner_console as ops

APP = "10000000-0000-0000-0000-000000000001"
USER = "20000000-0000-0000-0000-000000000002"
ROLE = "30000000-0000-0000-0000-000000000003"


class OwnerConsoleTest(unittest.TestCase):
    def test_isolation(self):
        for target in ("staging", "production"):
            ops.select(target)
            self.assertIn(target, ops.KC)
            self.assertIn(target, ops.EDGE)
            self.assertEqual("staging" in ops.APP, target == "staging")
            settings = ops.settings_for(APP, USER, "private")
            self.assertEqual(settings["JAUSI_ADMIN_OWNER_EXEMPT_SUBJECT"], USER)
            self.assertEqual(settings["JAUSI_ADMIN_OPERATIONS_ENABLED"], "true")
            self.assertFalse(any("APPROVED" in key for key in settings))
            old = b"OTHER=unchanged\nJAUSI_ADMIN_CONSOLE_ENABLED=false\n"
            updated = ops.patch(old, settings)
            self.assertEqual(ops.patch(updated, settings), updated)
            self.assertIn(b"OTHER=unchanged", updated)
            with self.assertRaises(ValueError):
                ops.patch(updated, ops.settings_for(APP, APP, "private"))
        with self.assertRaises(ValueError):
            ops.select("prod")

    def test_reject_writer(self):
        with self.assertRaises(ValueError):
            ops.allowed({"view-users", "view-clients", "manage-users"})

    @patch.object(ops, "create")
    @patch.object(ops, "get")
    def test_existing_owner_and_new_owner(self, read, create):
        user = dict(id=USER, email="owner@example.org", enabled=True, emailVerified=True)
        role = dict(id=ROLE, name="OWNER", containerId=APP, clientRole=True, composite=False)
        common = [[user], user, [dict(identityProvider="google", userId="abc")], role]
        read.side_effect = common + [[role], [role]]
        self.assertEqual(ops.owner(user["email"], APP), USER)
        create.assert_not_called()
        read.side_effect = common + [[], [role]]
        self.assertEqual(ops.owner(user["email"], APP), USER)
        create.assert_called_once_with(f"users/{USER}/role-mappings/clients/{APP}", [role])

    @patch.object(ops, "create")
    @patch.object(ops, "get")
    def test_bad_account(self, read, create):
        user = dict(id=USER, email="owner@example.org", enabled=True, emailVerified=True)
        for responses in ([[]], [[user, user]], [[user], dict(user, emailVerified=False)],
                          [[user], user, []], [[user], dict(user, id=APP)]):
            read.side_effect = responses
            with self.assertRaises(ValueError):
                ops.owner(user["email"], APP)
        create.assert_not_called()

    def test_rollback_restores_app_env(self):
        ops.select("staging")
        old = b"OTHER=ok\n"
        model = dict(name=ops.PROJECT, services={ops.SERVICE: dict(
            image="app", networks={"edge": {}}, environment={"OTHER": "ok"})})
        with patch.object(ops, "private", return_value=old), patch.object(
            ops, "run", side_effect=[b'[{"Id":"x"}]', b'[{"Image":"x"}]']
        ), patch.object(ops, "compose", return_value=model), patch.object(
            ops, "store"
        ) as store, patch.object(ops, "restart") as restart:
            with self.assertRaises(ValueError):
                ops.activate({"NEW": "value"}, {"OTHER": "ok"})
            self.assertEqual(store.call_args.args, (ops.ROOT / "app.env", old))
            restart.assert_not_called()


if __name__ == "__main__":
    unittest.main()
