"""Fingerprint Maven resolution inputs; app-only SemVer bumps can reuse dependencies."""

import argparse
import hashlib
from pathlib import Path
import re
import xml.etree.ElementTree as ET


def fingerprint(pom: Path, wrapper: Path) -> str:
    root = ET.fromstring(pom.read_bytes())
    # Only normalize the project's own literal SemVer, not parent/dependency/plugin
    # versions. Keep the version if another POM expression references it.
    version = root.find("{http://maven.apache.org/POM/4.0.0}version")
    if version is not None and re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version.text or ""):
        source = ET.tostring(root, encoding="utf-8")
        if not any(reference in source for reference in (b"${project.version}", b"${pom.version}", b"${version}")):
            version.text = "PROJECT_VERSION"
    digest = hashlib.sha256()
    digest.update(ET.tostring(root, encoding="utf-8"))
    digest.update(b"\0")
    digest.update(wrapper.read_bytes())
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pom", type=Path)
    parser.add_argument("wrapper", type=Path)
    args = parser.parse_args()
    print(fingerprint(args.pom, args.wrapper))


if __name__ == "__main__":
    main()
