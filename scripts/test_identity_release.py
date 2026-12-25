"""Verify identity assets are reproducible, version-bound and fail closed on tampering."""
import importlib.util
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("identity_release", Path(__file__).with_name("identity_release.py"))
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)
REVISION = "a" * 40

class IdentityReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "source"
        target = self.source / "infra/identity/themes/jausi/login/theme.properties"
        target.parent.mkdir(parents=True)
        target.write_text("parent=keycloak\n")
        (self.source / "infra/identity/.env").write_text("SECRET=not-for-release")
        self.paths = ["infra/identity/themes/jausi/login/theme.properties"]

    def test_reproducible_archive_binds_revision_and_excludes_secrets(self):
        one = release.build(self.source, self.root / "one", REVISION, self.paths)
        two = release.build(self.source, self.root / "two", REVISION, self.paths)
        self.assertEqual(one, two)
        first = self.root / "one/identity-assets.tar.gz"
        self.assertEqual(first.read_bytes(), (self.root / "two/identity-assets.tar.gz").read_bytes())
        release.verify(first, one, REVISION)
        with tarfile.open(first) as archive:
            self.assertEqual(archive.getnames(), self.paths)
        first.write_bytes(first.read_bytes() + b"tampered")
        with self.assertRaises(ValueError):
            release.verify(first, one, REVISION)

    def test_wrong_revision_and_symlink_and_env_paths_are_rejected(self):
        result = release.build(self.source, self.root / "out", REVISION, self.paths)
        with self.assertRaises(ValueError):
            release.verify(self.root / "out/identity-assets.tar.gz", result, "b" * 40)
        for path in ["infra/identity/.env", "../outside", "/etc/passwd"]:
            with self.assertRaises(ValueError):
                release.build(self.source, self.root / "bad", REVISION, [path])
        target = self.source / self.paths[0]
        target.unlink()
        target.symlink_to(self.source / "infra/identity/.env")
        with self.assertRaises(ValueError):
            release.build(self.source, self.root / "bad", REVISION, self.paths)

    def test_manifest_cannot_omit_or_duplicate_archive_members(self):
        result = release.build(self.source, self.root / "out", REVISION, self.paths)
        result["files"] = []
        with self.assertRaises(ValueError):
            release.verify(self.root / "out/identity-assets.tar.gz", result, REVISION)

if __name__ == "__main__": unittest.main()
