"""Small offline regression tests for the map's bounded, path-only behavior."""
import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("repo-map.py")
SPEC = importlib.util.spec_from_file_location("repo_map", SCRIPT)
repo_map = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(repo_map)


class RepositoryMapTest(unittest.TestCase):
    def test_group_and_casefold(self):
        paths = ["frontend/src/pantry/usePantry.ts", "frontend/e2e/pantry.spec.ts",
                 "backend/src/main/java/at/jausi/pantry/PantryController.java", "secret.txt"]
        groups = repo_map.group(repo_map.matches(paths, "PANTRY"))
        self.assertEqual(len(groups["Frontend"]), 1)
        self.assertEqual(len(groups["Backend"]), 1)
        self.assertEqual(len(groups["Browser tests"]), 1)
        self.assertEqual(repo_map.summarize(groups["Frontend"], "frontend/src/"), ["pantry"])
        self.assertNotIn("secret.txt", sum(groups.values(), []))

    def test_only_tracked_paths_and_no_file_content(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q", tmp], check=True)
            (root / "tracked.txt").write_text("never display my content")
            (root / "untracked.txt").write_text("secret")
            subprocess.run(["git", "-C", tmp, "add", "tracked.txt"], check=True)
            self.assertEqual(repo_map.tracked_paths(root), ["tracked.txt"])

    def test_cli_limit_and_check(self):
        result = subprocess.run([sys.executable, str(SCRIPT), "--check"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        result = subprocess.run([sys.executable, str(SCRIPT), "pantry", "--limit", "1"],
                                capture_output=True, text=True, check=True)
        self.assertIn("pantry", result.stdout.lower())
        self.assertIn("more", result.stdout)
        self.assertNotIn("secret.txt", result.stdout)


if __name__ == "__main__":
    unittest.main()
