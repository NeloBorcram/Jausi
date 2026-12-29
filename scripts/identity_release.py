#!/usr/bin/env python3
"""Package and verify versioned identity assets; never install, activate, or extract them."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile

LIMIT = 32 * 1024 * 1024
REVISION = re.compile(r"[0-9a-f]{40}")
HASH = re.compile(r"[0-9a-f]{64}")
BACKPORT_ASSETS = {"infra/identity/fgap-backport/Dockerfile",
                   "infra/identity/fgap-backport/FGAPEvaluation.java"}
EXTRA_ASSETS = {"infra/netcup/staging.caddy", "infra/netcup/Caddyfile", "infra/netcup/compose.staging-proxy.yml"}
EXTENSIONS = {".py", ".sh", ".yml", ".json", ".caddy", ".css", ".ftl", ".properties", ".png"}


def allowed(name):
    path = PurePosixPath(name)
    return (not path.is_absolute() and path.as_posix() == name
            and all(part not in {".", ".."} and not part.startswith(".") for part in path.parts)
            and (name in EXTRA_ASSETS or name in BACKPORT_ASSETS or (name.startswith("infra/identity/")
                 and (path.suffix in EXTENSIONS or path.name == "Caddyfile"))))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(root, destination, revision, paths):
    if not REVISION.fullmatch(revision) or not paths or len(paths) != len(set(paths)):
        raise ValueError("Invalid revision or asset list")
    root = Path(root).resolve()
    payload = io.BytesIO()
    files = []
    total = 0
    with tarfile.open(fileobj=payload, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for name in sorted(paths):
            if not allowed(name):
                raise ValueError("Unexpected asset path")
            source = root / name
            if source.is_symlink() or source.resolve() != source or not source.is_file():
                raise ValueError("Assets must be regular files without symlink parents")
            data = source.read_bytes()
            total += len(data)
            if total > LIMIT:
                raise ValueError("Asset size limit exceeded")
            mode = 0o755 if source.stat().st_mode & 0o111 else 0o644
            entry = tarfile.TarInfo(name)
            entry.size, entry.mode, entry.mtime = len(data), mode, 0
            archive.addfile(entry, io.BytesIO(data))
            files.append({"path": name, "sha256": digest(data), "size": len(data), "mode": mode})
    zipped = io.BytesIO()
    with gzip.GzipFile(fileobj=zipped, mode="wb", filename="", mtime=0) as compressed:
        compressed.write(payload.getvalue())
    data = zipped.getvalue()
    manifest = {"schema_version": 1, "revision": revision, "sha256": digest(data), "files": files}
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "identity-assets.tar.gz").write_bytes(data)
    (destination / "identity-assets-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (destination / "identity-assets.tar.gz.sha256").write_text(digest(data) + "  identity-assets.tar.gz\n")
    return manifest


def verify(path, manifest, revision):
    if (type(manifest) is not dict or type(manifest.get("schema_version")) is not int
            or manifest["schema_version"] != 1 or manifest.get("revision") != revision
            or not REVISION.fullmatch(revision)
            or not HASH.fullmatch(str(manifest.get("sha256", "")))
            or not isinstance(manifest.get("files"), list) or not manifest["files"]):
        raise ValueError("Invalid asset manifest")
    path = Path(path)
    if path.stat().st_size > LIMIT:
        raise ValueError("Archive size limit exceeded")
    if digest(path.read_bytes()) != manifest["sha256"]:
        raise ValueError("Archive checksum mismatch")
    expected = {}
    for row in manifest["files"]:
        if (type(row) is not dict or not allowed(row.get("path", ""))
                or row["path"] in expected or not HASH.fullmatch(str(row.get("sha256", "")))
                or type(row.get("size")) is not int or not 0 <= row["size"] <= LIMIT
                or type(row.get("mode")) is not int or row["mode"] not in {0o644, 0o755}):
            raise ValueError("Invalid manifest member")
        expected[row["path"]] = row
    seen = set()
    total = 0
    try:
        with tarfile.open(path, "r:gz") as archive:
            for member in archive:
                row = expected.get(member.name)
                total += member.size
                if (row is None or member.name in seen or not member.isfile()
                        or member.size != row["size"] or member.mode != row["mode"]
                        or total > LIMIT):
                    raise ValueError("Unexpected archive member")
                with archive.extractfile(member) as content:
                    if digest(content.read(LIMIT + 1)) != row["sha256"]:
                        raise ValueError("Member checksum mismatch")
                seen.add(member.name)
    except (tarfile.TarError, OSError) as error:
        raise ValueError("Invalid archive") from error
    if seen != set(expected):
        raise ValueError("Missing archive member")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--output", type=Path, default=Path("identity-release"))
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    try:
        if args.verify:
            manifest = json.loads((args.output / "identity-assets-manifest.json").read_text())
        else:
            root = Path(__file__).resolve().parents[1]
            head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
            if head != args.revision:
                raise ValueError("Revision does not match checkout")
            sources = ["infra/identity", *sorted(EXTRA_ASSETS)]
            dirty = subprocess.run(["git", "diff", "--quiet", "HEAD", "--", *sources], cwd=root)
            if dirty.returncode != 0:
                raise ValueError("Asset checkout differs from the release revision")
            names = subprocess.check_output(["git", "ls-files", *sources], cwd=root, text=True).splitlines()
            manifest = build(root, args.output, args.revision, [name for name in names if allowed(name)])
        verify(args.output / "identity-assets.tar.gz", manifest, args.revision)
    except (ValueError, KeyError, TypeError, OSError):
        raise SystemExit("Identity assets rejected; no installation performed")
    print("Identity assets verified; activation requires separate review")


if __name__ == "__main__":
    main()
