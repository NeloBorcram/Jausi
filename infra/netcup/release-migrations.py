#!/usr/bin/env python3
"""Compare the exact Flyway migration resources in two Spring Boot release JARs."""
import hashlib
import sys
import zipfile


def migrations(path):
    prefix = "BOOT-INF/classes/db/migration/"
    with zipfile.ZipFile(path) as jar:
        names = [name for name in jar.namelist() if name.startswith(prefix)
                 and not name.endswith("/")]
        if not names or len(names) != len(set(names)):
            raise ValueError("Missing or duplicate migration resources")
        return {
            name: hashlib.sha256(jar.read(name)).hexdigest()
            for name in names
        }


def main():
    args = sys.argv[1:]
    append_only = len(args) == 3 and args[0] == "--append-only"
    if append_only:
        args = args[1:]
    if len(args) != 2:
        return 2
    try:
        current, candidate = map(migrations, args)
        if append_only:
            if current.items() < candidate.items():
                return 0
            print("Migration change is not append-only.", file=sys.stderr)
            return 1
        if current == candidate:
            return 0
        print("Flyway migrations differ; automatic rollback refused.", file=sys.stderr)
        return 1
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        print(f"Cannot verify migrations: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
