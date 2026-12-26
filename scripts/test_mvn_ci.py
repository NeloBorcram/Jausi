import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("mvn-ci.sh").resolve()
RATE_LIMIT = (
    "[ERROR] Non-resolvable parent POM for at.jausi:jausi:0.3.0: "
    "The following artifacts could not be resolved: "
    "org.springframework.boot:spring-boot-starter-parent:pom:4.2.1 (absent): "
    "Could not transfer artifact from/to central: HTTP Status: 429"
)
UNAVAILABLE = "[ERROR] Failed to collect dependencies: HTTP Status: 503"
TIMEOUT = "[ERROR] Could not transfer artifact from/to central: Read timed out"


class MavenRetryTests(unittest.TestCase):
    def run_maven(self, attempts, *, base_delay="0", jitter="0"):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work)
            stub = path / "mvnw"
            stub.write_text(
                "#!/bin/sh\n"
                "printf '%s\\n' \"$*\" >> invocations\n"
                'attempt=$(wc -l < invocations)\n'
                'if [ ! -f "attempt-$attempt.status" ]; then exit 99; fi\n'
                'cat "attempt-$attempt.log"\n'
                'exit "$(cat "attempt-$attempt.status")"\n'
            )
            stub.chmod(0o700)
            for attempt, (status, message) in enumerate(attempts, start=1):
                (path / f"attempt-{attempt}.status").write_text(str(status))
                (path / f"attempt-{attempt}.log").write_text(message + "\n")

            sleeps = path / "sleep"
            sleeps.write_text('#!/bin/sh\nprintf "%s\\n" "$1" >> sleeps\n')
            sleeps.chmod(0o700)
            result = subprocess.run(
                ["bash", SCRIPT, "verify", "-DforkCount=3"],
                cwd=path, text=True, capture_output=True, timeout=5,
                env={
                    **os.environ,
                    "PATH": f"{path}{os.pathsep}{os.environ['PATH']}",
                    "MAVEN_RETRY_DELAY_SECONDS": base_delay,
                    "MAVEN_RETRY_JITTER_SECONDS": jitter,
                },
            )
            calls = (
                (path / "invocations").read_text().splitlines()
                if (path / "invocations").exists()
                else []
            )
            delays = (
                [int(delay) for delay in (path / "sleeps").read_text().splitlines()]
                if (path / "sleeps").exists()
                else []
            )
            return result, calls, delays

    def assert_attempts(self, attempts, expected_status, expected_calls):
        result, calls, _ = self.run_maven(attempts)
        self.assertEqual(result.returncode, expected_status)
        self.assertEqual(len(calls), expected_calls)
        for call in calls:
            self.assertIn("verify -DforkCount=3", call)
        return result

    def test_artifact_rate_limit_retries(self):
        self.assert_attempts([(7, RATE_LIMIT), (0, "BUILD SUCCESS")], 0, 2)

    def test_second_transient_failure_retries_with_bounded_exponential_backoff(self):
        result, calls, delays = self.run_maven(
            [(7, RATE_LIMIT), (8, UNAVAILABLE), (0, "BUILD SUCCESS")],
            base_delay="45",
        )
        self.assertEqual((result.returncode, len(calls), delays), (0, 3, [45, 90]))

    def test_jitter_remains_bounded(self):
        result, calls, delays = self.run_maven(
            [(7, RATE_LIMIT), (8, UNAVAILABLE), (0, "BUILD SUCCESS")],
            base_delay="45", jitter="15",
        )
        self.assertEqual((result.returncode, len(calls)), (0, 3))
        self.assertTrue(45 <= delays[0] <= 60)
        self.assertTrue(90 <= delays[1] <= 105)

    def test_exhaustion_preserves_final_status(self):
        self.assert_attempts(
            [(7, RATE_LIMIT), (8, UNAVAILABLE), (9, TIMEOUT)], 9, 3
        )

    def test_transient_timeout_retries(self):
        self.assert_attempts([(7, TIMEOUT), (0, "BUILD SUCCESS")], 0, 2)

    def test_failed_retry_stays_failed_and_does_not_retry_test_assertion(self):
        self.assert_attempts(
            [(7, RATE_LIMIT), (8, "[ERROR] There are test failures.")], 8, 2
        )

    def test_definitive_failure_is_not_retried(self):
        for message in (
            "[ERROR] Tests run: 429, Failures: 1",
            "[ERROR] Could not transfer artifact: HTTP Status: 401",
            "[ERROR] Could not transfer artifact: HTTP Status: 403",
            "[ERROR] Could not transfer artifact: HTTP Status: 404",
            "[WARNING] Could not transfer artifact: HTTP Status: 429",
            "[ERROR] Could not resolve artifact release-429",
            "[ERROR] Compilation failure",
            "[ERROR] Could not transfer artifact: checksum validation failed",
        ):
            with self.subTest(message=message):
                self.assert_attempts([(7, message)], 7, 1)

    def test_test_failure_wins_over_transient_resolution_error(self):
        self.assert_attempts(
            [(7, RATE_LIMIT + "\n[ERROR] Tests run: 5, Failures: 1, Errors: 0")],
            7, 1,
        )

    def test_integrity_failure_wins_over_transient_resolution_error(self):
        self.assert_attempts(
            [(7, RATE_LIMIT + "\n[WARNING] Checksum validation failed")],
            7, 1,
        )

    def test_success_never_retries(self):
        self.assert_attempts([(0, "BUILD SUCCESS")], 0, 1)
