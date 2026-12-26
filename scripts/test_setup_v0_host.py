"""Verify installer scope and failure atomicity with only synthetic local files."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest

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


if __name__ == "__main__":
    unittest.main()
