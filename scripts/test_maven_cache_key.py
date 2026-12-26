from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("maven_cache_key.py").resolve()
POM = """<project xmlns="http://maven.apache.org/POM/4.0.0">
    <modelVersion>4.0.0</modelVersion>
    <parent><groupId>example</groupId><artifactId>parent</artifactId>
        <version>4.2.1</version></parent>
    <artifactId>jausi</artifactId>
    <version>0.3.0</version>
    <dependencies>
        <dependency><groupId>example</groupId><artifactId>library</artifactId>
            <version>2.0</version></dependency>
    </dependencies>
    <build><plugins><plugin><artifactId>compiler</artifactId>
        <version>1.0</version></plugin></plugins></build>
</project>"""
WRAPPER = "distributionUrl=https://repo.maven.apache.org/example/maven-3.10.3.zip\n"


class MavenCacheKeyTests(unittest.TestCase):
    def run_key(self, pom=POM, wrapper=WRAPPER):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            (root / "pom.xml").write_text(pom)
            (root / "maven-wrapper.properties").write_text(wrapper)
            return subprocess.run(
                ["python3", SCRIPT, root / "pom.xml", root / "maven-wrapper.properties"],
                text=True, capture_output=True, check=True,
            ).stdout.strip()

    def test_own_app_version_does_not_invalidate_dependency_cache(self):
        self.assertEqual(
            self.run_key(), self.run_key(POM.replace("0.3.0", "0.3.1"))
        )

    def test_resolution_inputs_invalidate_dependency_cache(self):
        for old, new in (("4.2.1", "4.2.2"), ("2.0", "2.1"), ("1.0", "1.1")):
            with self.subTest(old=old):
                self.assertNotEqual(self.run_key(), self.run_key(POM.replace(old, new)))

    def test_wrapper_change_invalidates_dependency_cache(self):
        self.assertNotEqual(
            self.run_key(), self.run_key(wrapper=WRAPPER.replace("3.10.3", "3.10.4"))
        )

    def test_dependencies_referencing_project_version_use_distinct_keys(self):
        pom = POM.replace("<version>2.0</version>", "<version>${project.version}</version>")
        self.assertNotEqual(self.run_key(pom), self.run_key(pom.replace("0.3.0", "0.3.1")))
