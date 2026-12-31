#!/usr/bin/env python3
"""Verify canonical release metadata and discover the packaged executable app."""
import argparse
import json
from pathlib import Path
import re
import sys
import subprocess
import xml.etree.ElementTree as ET
import zipfile


ROOT = Path(__file__).resolve().parents[1]
SEMVER = r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)"
JAR_NAME = re.compile(rf"jausi-{SEMVER}(?:-SNAPSHOT)?\.jar")


def check_version(root=ROOT):
    root = Path(root)
    version = (root / "VERSION").read_text().strip()
    if not re.fullmatch(SEMVER, version):
        raise ValueError(f"VERSION must contain MAJOR.MINOR.PATCH: {version!r}")
    package = json.loads((root / "frontend/package.json").read_text())
    lock = json.loads((root / "frontend/package-lock.json").read_text())
    pom = ET.parse(root / "backend/pom.xml")
    versions = {
        "frontend/package.json": package["version"],
        "frontend/package-lock.json": lock["version"],
        "frontend/package-lock.json (root package)": lock["packages"][""]["version"],
        "backend/pom.xml": pom.findtext("{http://maven.apache.org/POM/4.0.0}version"),
    }
    for source, value in versions.items():
        if value != version:
            raise ValueError(f"{source}: {value!r} does not match VERSION={version}")
    return version


def build_revision(revision, root=ROOT):
    """Count first-parent commits after the last VERSION change at an exact SHA."""
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("An exact commit SHA is required")
    def git(*args):
        try:
            return subprocess.check_output(
                ["git", "-C", str(root), *args], text=True, stderr=subprocess.PIPE
            ).strip()
        except subprocess.CalledProcessError as error:
            raise ValueError("Release Git history unavailable") from error
    if git("rev-parse", "--is-shallow-repository") != "false":
        raise ValueError("Complete Git history is required for build revisions")
    if git("rev-parse", revision + "^{commit}") != revision:
        raise ValueError("Invalid commit")
    base = git("log", "--first-parent", "-1", "--format=%H", revision, "--", "VERSION")
    if not re.fullmatch(r"[a-f0-9]{40}", base):
        raise ValueError("VERSION history unavailable")
    return int(git("rev-list", "--first-parent", "--count", base + ".." + revision))


def find_app_jar(target_dir):
    """Reject missing, stale/ambiguous, or non-executable Spring Boot archives."""
    target_dir = Path(target_dir)
    candidates = sorted(
        path for path in target_dir.glob("jausi-*.jar")
        if path.is_file() and JAR_NAME.fullmatch(path.name)
    )
    if not candidates:
        raise FileNotFoundError(f"No packaged Jausi JAR in {target_dir}")
    if len(candidates) != 1:
        raise ValueError(f"Multiple packaged Jausi JARs in {target_dir}; clean the build first")
    jar = candidates[0]
    try:
        with zipfile.ZipFile(jar) as archive:
            manifest = archive.read("META-INF/MANIFEST.MF").decode("utf-8")
            if not any(
                line in (
                    "Main-Class: org.springframework.boot.loader.launch.JarLauncher",
                    "Main-Class: org.springframework.boot.loader.JarLauncher",
                )
                for line in manifest.splitlines()
            ) or not any(name.startswith("BOOT-INF/classes/") for name in archive.namelist()):
                raise ValueError(f"Not an executable Spring Boot JAR: {jar}")
    except (zipfile.BadZipFile, KeyError) as error:
        raise ValueError(f"Not an executable Spring Boot JAR: {jar}") from error
    return jar


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check-version")
    counter = commands.add_parser("build-revision")
    counter.add_argument("revision")
    finder = commands.add_parser("find-jar")
    finder.add_argument("target_dir", type=Path)
    finder.add_argument("--expected-version")
    args = parser.parse_args()
    try:
        if args.command == "check-version":
            print(check_version())
        elif args.command == "build-revision":
            print(build_revision(args.revision))
        else:
            jar = find_app_jar(args.target_dir)
            if args.expected_version is not None and jar.name != f"jausi-{args.expected_version}.jar":
                raise ValueError(f"{jar.name} does not match expected version {args.expected_version}")
            print(jar)
    except (ValueError, OSError, KeyError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
