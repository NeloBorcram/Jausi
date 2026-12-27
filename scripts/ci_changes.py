"""Conservative path classification for PR and main validation."""

import sys


CHECKS = ("frontend", "backend", "infra", "workflows", "api", "catalog", "azure", "identity")


def classify(paths):
    checks = dict.fromkeys(CHECKS, False)
    for path in paths:
        if (
            path.startswith(("docs/", "website/", ".agents/", ".github/rulesets/"))
            or ("/" not in path and path.endswith(".md"))
            or path == ".github/pull_request_template.md"
        ):
            continue
        if path.startswith("frontend/"):
            checks["frontend"] = True
        elif path.startswith("backend/"):
            checks["backend"] = checks["catalog"] = checks["infra"] = True
        elif path.startswith("api/"):
            checks["frontend"] = checks["backend"] = checks["api"] = True
        elif path.startswith("infra/identity/") or path == "scripts/check_keycloak_writer_integration.py":
            checks["infra"] = checks["identity"] = True
        elif path.startswith("infra/netcup/"):
            checks["infra"] = True
        elif path.startswith("data/"):
            checks["frontend"] = checks["backend"] = checks["catalog"] = True
        else:
            # Unclassified/shared paths may affect both application parts and contracts.
            checks.update(dict.fromkeys(("frontend", "backend", "infra", "api", "catalog"), True))
            if path.startswith((".github/workflows/", ".github/actions/")):
                checks["workflows"] = True
                if path == ".github/workflows/app-ci.yml":
                    checks["identity"] = True
            if path.startswith("infra/app/"):
                checks["azure"] = True
    return checks


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--all":
        selected = dict.fromkeys(CHECKS, True)
    else:
        paths = sys.stdin.buffer.read().decode("utf-8", errors="surrogateescape")
        selected = classify(path for path in paths.split("\0") if path)
    for name, required in selected.items():
        print(f"{name}={str(required).lower()}")
