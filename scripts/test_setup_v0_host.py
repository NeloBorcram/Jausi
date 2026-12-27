"""Verify installer scope and failure atomicity with only synthetic local files."""
import importlib.util
from contextlib import redirect_stdout, redirect_stderr
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

PATH = Path(__file__).resolve().parents[1] / "infra/netcup/setup-v0-host.py"
spec = importlib.util.spec_from_file_location("setup_v0_host", PATH)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class SetupV0HostTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "source"
        self.target = self.root / "target"
        self.source.mkdir()
        self.target.mkdir()
        (self.source / "release.sh").write_text("#!/bin/bash\nexit 0\n")
        (self.source / "release-migrations.py").write_text("#!/usr/bin/env python3\nprint('test')\n")
        for name in ("jausi-release", "jausi-release-migrations", "jausi-backup"):
            path = self.target / name
            path.write_text("original\n")
            path.chmod(0o755)

    def install(self):
        return setup.install_helpers(
            self.source, self.target, self.root / "release.lock",
            self.root / "legacy.lock", owner_uid=os.getuid(),
        )

    def assert_original(self):
        for name in ("jausi-release", "jausi-release-migrations", "jausi-backup"):
            self.assertEqual((self.target / name).read_text(), "original\n")

    def test_only_reviewed_helpers_replaced_and_repeat_is_noop(self):
        self.assertCountEqual(self.install(), ["jausi-release", "jausi-release-migrations"])
        for src, dst in (("release.sh", "jausi-release"),
                         ("release-migrations.py", "jausi-release-migrations")):
            self.assertEqual((self.source / src).read_bytes(), (self.target / dst).read_bytes())
            self.assertEqual((self.target / dst).stat().st_mode & 0o777, 0o755)
        self.assertEqual((self.target / "jausi-backup").read_text(), "original\n")
        self.assertEqual(self.install(), [])

    def test_windows_archive_line_endings_do_not_install_unexecutable_helpers(self):
        (self.source / "release-migrations.py").write_bytes(b"#!/usr/bin/env python3\r\nprint('test')\r\n")
        with self.assertRaisesRegex(ValueError, "LF line endings"):
            self.install()
        self.assert_original()

    def test_invalid_second_helper_does_not_change_first(self):
        (self.source / "release-migrations.py").write_text("def invalid(\n")
        with self.assertRaises((ValueError, RuntimeError, OSError, SyntaxError, SystemExit)):
            self.install()
        self.assert_original()

    def test_symlink_source_rejected_without_writing(self):
        (self.source / "release.sh").unlink()
        (self.source / "release.sh").symlink_to(self.target / "jausi-backup")
        with self.assertRaises((ValueError, RuntimeError, OSError, SyntaxError, SystemExit)):
            self.install()
        self.assert_original()

    def test_writable_destination_rejected_without_writing(self):
        self.target.chmod(0o777)
        with self.assertRaises((ValueError, RuntimeError, OSError, SyntaxError, SystemExit)):
            self.install()
        self.assert_original()


class ConfigureRolesTest(unittest.TestCase):
    staging = "a" * 40
    production = "b" * 40

    def status(self, staging=None, production=None):
        return {
            "staging_revision": staging or self.staging,
            "production_revision": production or self.production,
        }

    @patch.object(setup.subprocess, "run")
    def test_split_revisions_are_verified_before_each_environment(self, run):
        with patch.object(setup, "read_status", return_value=self.status()), redirect_stdout(io.StringIO()):
            setup.configure_roles(self.staging, self.production)
        self.assertEqual([call.args[0][-3:] for call in run.call_args_list], [
            ["staging", "--revision", self.staging],
            ["production", "--revision", self.production],
        ])
        self.assertTrue(all(call.kwargs["check"] for call in run.call_args_list))

    @patch.object(setup.subprocess, "run")
    def test_staging_only_never_touches_production(self, run):
        with patch.object(setup, "read_status", return_value=self.status()), redirect_stdout(io.StringIO()):
            setup.configure_roles(self.staging, self.production, staging_only=True)
        run.assert_called_once()
        self.assertEqual(run.call_args.args[0][-3:], ["staging", "--revision", self.staging])

    @patch.object(setup.subprocess, "run")
    def test_single_revision_retains_existing_behavior(self, run):
        with patch.object(setup, "read_status", return_value=self.status(production=self.staging)), redirect_stdout(io.StringIO()):
            setup.configure_roles(self.staging)
        self.assertEqual([call.args[0][-3:] for call in run.call_args_list], [
            ["staging", "--revision", self.staging],
            ["production", "--revision", self.staging],
        ])

    @patch.object(setup.subprocess, "run")
    def test_both_targets_must_match_before_any_installation(self, run):
        for status in (self.status(staging="c" * 40), self.status(production="c" * 40)):
            with self.subTest(status=status), patch.object(setup, "read_status", return_value=status):
                with self.assertRaisesRegex(ValueError, "approved revision"):
                    setup.configure_roles(self.staging, self.production)
        run.assert_not_called()

    @patch.object(setup.subprocess, "run")
    def test_revision_change_between_targets_stops_before_production(self, run):
        with patch.object(setup, "read_status", side_effect=[self.status(), self.status(staging="c" * 40)]):
            with self.assertRaisesRegex(ValueError, "revision changed"):
                setup.configure_roles(self.staging, self.production)
        run.assert_called_once()
        self.assertEqual(run.call_args.args[0][-3:], ["staging", "--revision", self.staging])

    @patch.object(setup, "configure_roles")
    @patch.object(setup.os, "geteuid", return_value=0)
    @patch.object(setup.os, "umask")
    def test_cli_rejects_mixed_partial_and_malformed_targets(self, _umask, _uid, configure):
        for args in (["configure-roles", "--staging-revision", self.staging],
                     ["configure-roles", "--revision", self.staging, "--production-revision", self.production],
                     ["configure-roles", "--staging-revision", "invalid", "--production-revision", self.production],
                     ["status", "--staging-revision", self.staging, "--production-revision", self.production]):
            with self.subTest(args=args), patch.object(setup.sys, "argv", ["setup"] + args), redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as result:
                    setup.main()
                self.assertEqual(result.exception.code, 2)
        configure.assert_not_called()

    @patch.object(setup, "configure_roles")
    @patch.object(setup.os, "geteuid", return_value=0)
    @patch.object(setup.os, "umask")
    def test_cli_accepts_explicit_split_revisions(self, _umask, _uid, configure):
        args = ["setup", "configure-roles", "--staging-revision", self.staging,
                "--production-revision", self.production]
        with patch.object(setup.sys, "argv", args), redirect_stdout(io.StringIO()):
            self.assertEqual(setup.main(), 0)
        configure.assert_called_once_with(self.staging, self.production)


if __name__ == "__main__":
    unittest.main()
