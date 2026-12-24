import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("mvn-ci.sh").resolve()


class MavenRetryTests(unittest.TestCase):
    def run_maven(self, message, second_status):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work)
            stub = path / "mvnw"
            stub.write_text(
                '#!/bin/sh\n'
                'echo invoked >> invocations\n'
                'if [ "$(wc -l < invocations)" = 1 ]; then\n'
                '  echo "$MAVEN_STUB_MESSAGE"\n'
                '  exit 7\n'
                'fi\n'
                'exit "$MAVEN_STUB_SECOND_STATUS"\n'
            )
            stub.chmod(0o700)
            result = subprocess.run(
                ["bash", SCRIPT, "verify"], cwd=path, text=True, capture_output=True,
                env={**os.environ, "MAVEN_RETRY_DELAY_SECONDS": "0",
                     "MAVEN_STUB_MESSAGE": message, "MAVEN_STUB_SECOND_STATUS": str(second_status)},
            )
            return result.returncode, len((path / "invocations").read_text().splitlines())

    def test_artifact_rate_limit_retries_once(self):
        self.assertEqual(self.run_maven("[ERROR] Could not transfer artifact: HTTP Status: 429", 0), (0, 2))

    def test_failed_retry_stays_failed(self):
        self.assertEqual(self.run_maven("[ERROR] Failed to collect dependencies: HTTP Status: 429", 8), (8, 2))

    def test_test_failure_never_retries(self):
        self.assertEqual(self.run_maven("[ERROR] Tests run: 429, Failures: 1", 0), (7, 1))

    def test_warning_alone_never_retries(self):
        self.assertEqual(self.run_maven("[WARNING] Could not transfer artifact: HTTP Status: 429", 0), (7, 1))
