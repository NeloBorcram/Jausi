#!/usr/bin/env python3
"""Read-only, bounded navigation of Git-tracked Jausi paths; no external dependencies."""
import argparse
import subprocess
from collections import defaultdict
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
AREAS = {
    "Frontend": "frontend/src/",
    "Backend": "backend/src/main/java/at/jausi/",
    "Backend tests": "backend/src/test/java/",
    "Browser tests": "frontend/e2e/",
    "Migrations": "backend/src/main/resources/db/migration/",
    "API": "api/",
    "Workflows": ".github/workflows/",
    "Infrastructure": "infra/",
    "Tools": "scripts/",
    "Documentation": "docs/",
    "Skills": ".agents/skills/",
}


def tracked_paths(root=ROOT):
    result = subprocess.run(
        ["git", "-C", str(root), "ls-files", "-z"],
        check=True, stdout=subprocess.PIPE,
    )
    return sorted(set(result.stdout.decode("utf-8").split("\0")) - {""})


def group(paths):
    groups = defaultdict(list)
    for path in paths:
        for name, prefix in AREAS.items():
            if path.startswith(prefix):
                groups[name].append(path)
                break
    return groups


def summarize(paths, prefix):
    return sorted({PurePosixPath(path[len(prefix):]).parts[0] for path in paths})


def matches(paths, query):
    needle = query.casefold()
    return [path for path in paths if needle in path.casefold()]


def limit_value(raw):
    value = int(raw)
    if not 1 <= value <= 50:
        raise argparse.ArgumentTypeError("limit must be between 1 and 50")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query", nargs="?", help="case-insensitive substring in a tracked path")
    parser.add_argument("--limit", type=limit_value, default=8, help="maximum entries per area (default 8)")
    parser.add_argument("--check", action="store_true", help="verify all configured areas contain tracked paths")
    args = parser.parse_args()
    paths = tracked_paths()
    groups = group(paths)
    if args.check:
        missing = [prefix for name, prefix in AREAS.items() if not groups[name]]
        if missing:
            parser.exit(1, "Missing mapped areas: " + ", ".join(missing) + "\n")
        print("All mapped areas exist.")
        return
    if args.query:
        groups = group(matches(paths, args.query))
    print("Jausi repository path map (not a dependency analysis)")
    for name, prefix in AREAS.items():
        paths = groups[name]
        if not paths:
            continue
        entries = paths if args.query else summarize(paths, prefix)
        print(f"\n{name}: {prefix} ({len(paths)} files)")
        for entry in entries[:args.limit]:
            print(f"  {entry}")
        if len(entries) > args.limit:
            print(f"  … {len(entries) - args.limit} more; narrow the query or increase --limit")
    if args.query and not any(groups.values()):
        print("No matching mapped paths; use git grep for content or git ls-files for other paths.")


if __name__ == "__main__":
    main()
