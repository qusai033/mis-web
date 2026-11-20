#!/usr/bin/env python3
"""Build a source-only D2L ZIP from a named Git commit, independent of the worktree."""

import argparse
import hashlib
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path, PurePosixPath


ROOT = "Make-It-Smart-Milestone"
FINAL_ROOT = "Make-It-Smart-Final"
FINAL_REQUIRED = {"docs/SUBMISSION_REPORT.md", "docs/FILE_GUIDE.md", "docs/SUBMISSION_CHECKLIST.md"}
ROOT_FILES = {
    ".gitignore", ".oxlintrc.json", ".github/workflows/checks.yml", ".github/workflows/firmware.yml",
    "README.md", "index.html", "package.json", "package-lock.json", "vite.config.js",
}
SOURCE_DIRS = {"aws", "backend", "docs", "firmware", "public", "src", "tests", "tools"}
SOURCE_EXTENSIONS = {".py", ".json", ".md", ".svg", ".js", ".mjs", ".css", ".cpp", ".h", ".ini"}
EXCLUDED_DIRS = {
    ".git", ".pio", "__pycache__", "node_modules", ".venv", "venv",
    "build", "dist", "dist-ssr", "certs", "credentials", "test-accounts",
}
EXCLUDED_FILES = {
    "secrets.h", "ble_secrets.h", "secrets.json", "credentials.json", "test-accounts.json",
    "demo-accounts.json", "demo-account.json",
}
EXCLUDED_PREFIXES = ("aws-audit", "cloud-access-report-", "command-isolation-report-",
                     "test-account", "test_account", ".env")
KEY_MATERIAL = re.compile(
    rb"-----BEGIN (?:[A-Z ]*PRIVATE KEY|CERTIFICATE)-----\s*[A-Za-z0-9+/]{32,}"
    rb'|MIS_NODE_0[12]_BLE_KEY\s+"[0-9a-fA-F]{64}"'
    rb"|(?<![A-Z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])"
)
REQUIRED = {
    "README.md", "docs/DEMO_RUNBOOK.md", "docs/HARDWARE_SETUP.md", "docs/FIRMWARE_BASELINE.md", "firmware/src/nano.cpp",
    "firmware/src/gateway.cpp", "firmware/platformio.ini", "backend/read_api.py",
    "src/main.js", "package-lock.json",
}


def git(repo, *args):
    proc = subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, check=False,
    )
    if proc.returncode:
        raise ValueError(f"Git {args[0]} failed. Check the repository and commit name.")
    return proc.stdout


def keep(path):
    parts = path.split("/")
    name = parts[-1].lower()
    if ({part.lower() for part in parts[:-1]} & EXCLUDED_DIRS
            or name in EXCLUDED_FILES or name.startswith(EXCLUDED_PREFIXES)):
        return False
    return path in ROOT_FILES or (parts[0] in SOURCE_DIRS and
        (name == ".gitignore" or PurePosixPath(name).suffix in SOURCE_EXTENSIONS))


def read_sources(repo, commit):
    files = {}
    for entry in git(repo, "ls-tree", "-r", "-z", "--full-tree", commit).split(b"\0"):
        if not entry:
            continue
        entry_meta, path_bytes = entry.split(b"\t", 1)
        mode, kind, oid = entry_meta.decode("ascii").split(" ")
        path = path_bytes.decode("utf-8")
        if not keep(path):
            continue
        if (kind != "blob" or mode not in {"100644", "100755"}
                or any(part in {"", ".", ".."} for part in path.split("/"))
                or re.search(r'[\\:\x00-\x1f\x7f]', path)):
            raise ValueError(f"Unsafe entry in the submission source: {path!r}")
        data = git(repo, "cat-file", "blob", oid)
        if KEY_MATERIAL.search(data):
            raise ValueError(f"Possible credential or certificate in {path!r}; review before packaging.")
        files[path] = (data, int(mode[-3:], 8))
    missing = REQUIRED - files.keys()
    if missing:
        raise ValueError("Missing milestone source: " + ", ".join(sorted(missing)))
    return files


def submission_readme(commit):
    return f"""# Make It Smart — milestone code

University of Arizona · ECE 413/513

Source commit: `{commit}`. The committed files are under [source/](source/).
See the [project README](source/README.md) for the repository and live website.

## Build

- Website: with Node 24, run `npm ci` then `npm run build` in `source/`.
- nRF52840 node: with PlatformIO, run `pio run -e nano01` in `source/firmware/`.
  Use `nano02` for the second node.
- Gateway: run `pio run -e gateway` from the same folder. Copy `include/secrets.example.h`
  to the ignored `include/secrets.h` and fill in private settings locally. Verify
  the correct physical board and upload port before flashing. For authenticated BLE
  builds, follow the [BLE provisioning guide](source/docs/BLE_SECURITY.md).
- Read the [hardware setup](source/docs/HARDWARE_SETUP.md) and
  [firmware baseline](source/docs/FIRMWARE_BASELINE.md). The repository gateway
  target is ESP-WROOM-32. Confirm the ESP32-S3 requirement or approved substitution.

## Milestone video: at most five minutes

1. **0:00–1:15:** Identify the actual boards. Show signup, sign-in, and registration
   of an eligible physical node. Keep passwords and claim codes off camera.
2. **1:15–2:20:** Show periodic sensor readings and the physical LED changing
   under the node's automatic rule.
3. **2:20–3:10:** Show the gateway receiving the BLE reading and the corresponding
   MQTT message in AWS IoT Core.
4. **3:10–4:00:** In DynamoDB, show the stored item with the same node ID and
   timestamp as the MQTT message.
5. **4:00–4:40:** Show the assigned node's recent values or matching history in
   the dashboard. Verify that the exported video plays and is at most 5:00.

See the [demo runbook](source/docs/DEMO_RUNBOOK.md#pitch-up-to-five-minutes).
Confirm the exact flashed firmware and the D2L requirements before submitting.
This archive does not establish that the physical demo passed or that D2L received it.

`SOURCE_MANIFEST.json` records the Git commit, tree, and SHA-256 of each input file.
"""


def final_readme(commit):
    return f"""# Make It Smart — Final submission review copy

University of Arizona · ECE 413/513 · Fall 2026

- **Website:** https://main.dc7evz86u1m4w.amplifyapp.com/
- **Repository:** https://github.com/qusai033/mis-web
- **Source in this ZIP:** `{commit}` under [source/](source/)
- **Project report and user manual:** [SUBMISSION_REPORT.md](source/docs/SUBMISSION_REPORT.md)
- **Significant files:** [FILE_GUIDE.md](source/docs/FILE_GUIDE.md)
- **Build and setup:** [project README](source/README.md)
- **Final upload checklist:** [SUBMISSION_CHECKLIST.md](source/docs/SUBMISSION_CHECKLIST.md)

## Complete this page for the private D2L copy

| Item | Final detail |
| --- | --- |
| Pitch (5 minutes maximum) | Add the accessible video link. |
| Implementation demo (15–20 minutes) | Add the accessible video link. |
| Evaluator login | Add the course-only evaluator username and password, or identify the course-approved private delivery channel. Verify recent data and an assigned node. |
| Physical setup | Identify the actual gateway board and flashed firmware revision, and document course approval if using an ESP-WROOM-32 instead of the specified ESP32-S3. |
| Evidence | Link the reviewed wiring photo, two-node readings, targeted control and both nodes' five-minute outage recovery with original timestamps. Include the assistant examples if claiming extra credit. |

Before delivery, make sure the code in the ZIP matches the physical demo and fill
the team's agreed percentages in the report. The BLE update compiles, but its
physical acceptance is separate. Use the [BLE checklist](source/docs/BLE_SECURITY.md)
when showing the authenticated firmware.

`SOURCE_MANIFEST.json` records the immutable Git source and file hashes. Edit this
outer README and attach approved evidence only in the private D2L copy. Keep the
credentials, certificates and BLE/Wi-Fi secrets out of the Git repository. Re-zip
the completed folder and verify the finished archive and both video links.
"""


def archive(repo, ref, *, final_review=False):
    commit = git(repo, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}").decode().strip()
    tree = git(repo, "rev-parse", commit + "^{tree}").decode().strip()
    sources = read_sources(repo, commit)
    if final_review and (missing := FINAL_REQUIRED - sources.keys()):
        raise ValueError("Missing final documentation: " + ", ".join(sorted(missing)))
    root = FINAL_ROOT if final_review else ROOT
    entries = {f"source/{path}": entry for path, entry in sources.items()}
    if not final_review:
        entries["README.md"] = (submission_readme(commit).encode("utf-8"), 0o644)
    manifest = {
        "commit": commit,
        "tree": tree,
        "files": {p: hashlib.sha256(data).hexdigest() for p, (data, _) in sorted(entries.items())},
    }
    if final_review:
        # The private grading handoff is intentionally editable; the manifest covers Git source only.
        entries["README.md"] = (final_readme(commit).encode("utf-8"), 0o644)
        manifest["scope"] = "tracked source under source/"
    entries["SOURCE_MANIFEST.json"] = ((json.dumps(manifest, indent=2) + "\n").encode(), 0o644)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for path, (payload, mode) in sorted(entries.items()):
            info = zipfile.ZipInfo(f"{root}/{path}")
            info.create_system = 3
            info.external_attr = (0o100000 | mode) << 16
            # Fixed ZIP metadata and no compressor variance make the bytes repeatable.
            z.writestr(info, payload)
    with zipfile.ZipFile(out, "r") as z:
        if z.testzip() is not None or any(
            hashlib.sha256(z.read(f"{root}/{path}")).hexdigest() != digest
            for path, digest in manifest["files"].items()
        ):
            raise ValueError("ZIP verification failed.")
    return out.getvalue(), manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("commit", help="reviewed Git commit SHA or local ref (for example, origin/main)")
    parser.add_argument("--repo", type=Path, default=Path.cwd(), help="Git checkout (default: current directory)")
    parser.add_argument("--output", type=Path, help="new ZIP path")
    parser.add_argument("--final-review", action="store_true", help="package the final handoff instead of the milestone")
    args = parser.parse_args()
    output = args.output or Path(f"{FINAL_ROOT}-Review.zip" if args.final_review else f"{ROOT}.zip")
    try:
        data, manifest = archive(args.repo, args.commit, final_review=args.final_review)
        with output.open("xb") as target:
            target.write(data)
    except (OSError, ValueError) as error:
        print(f"Could not package submission: {error}", file=sys.stderr)
        return 1
    source_count = sum(p.startswith("source/") for p in manifest["files"])
    print(f"{output}: {source_count} source files from {manifest['commit']}")
    print("SHA-256:", hashlib.sha256(data).hexdigest())
    return 0


if __name__ == "__main__":
    sys.exit(main())
