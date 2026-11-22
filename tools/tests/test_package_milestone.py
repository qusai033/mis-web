import hashlib
import importlib.util
import io
import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path


spec = importlib.util.spec_from_file_location("package_milestone", Path(__file__).parents[1] / "package_milestone.py")
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class MilestonePackage(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.repo = Path(temp.name)
        self.git("init", "-qb", "main")
        self.git("config", "user.name", "Milestone fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "commit.gpgsign", "false")
        for path in package.REQUIRED:
            self.write(path, f"fixture for {path}\n")

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.repo, check=True,
                              capture_output=True, text=True).stdout.strip()

    def write(self, path, text):
        file = self.repo / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "Fixture")
        return self.git("rev-parse", "HEAD")

    def test_reproducible_zip_uses_commit_and_excludes_sensitive_paths(self):
        self.write("firmware/include/secrets.example.h", "// example only\n")
        for bad in ("firmware/include/secrets.h", "firmware/include/ble_secrets.h", "tools/test-accounts.json", "docs/.env",
                    "backend/.venv/example.py", "src/node_modules/build.js", "src/dist/build.js",
                    "aws/gateway.pem", "docs/cloud-access-report-local.json"):
            self.write(bad, "synthetic private fixture")
        commit = self.commit()
        self.write("src/main.js", "uncommitted edit")
        self.write("src/untracked.js", "untracked edit")
        first, manifest = package.archive(self.repo, "main")
        again, _ = package.archive(self.repo, commit)
        self.assertEqual(first, again)
        self.assertEqual(manifest["commit"], commit)
        self.assertEqual(manifest["tree"], self.git("rev-parse", f"{commit}^{{tree}}"))
        prefix = package.ROOT + "/"
        with zipfile.ZipFile(io.BytesIO(first)) as z:
            self.assertIsNone(z.testzip())
            self.assertEqual(json.loads(z.read(prefix + "SOURCE_MANIFEST.json")), manifest)
            self.assertEqual(set(z.namelist()), {prefix + p for p in manifest["files"]} |
                             {prefix + "SOURCE_MANIFEST.json"})
            for p, digest in manifest["files"].items():
                self.assertEqual(hashlib.sha256(z.read(prefix + p)).hexdigest(), digest)
            self.assertEqual(z.read(prefix + "source/src/main.js"), b"fixture for src/main.js\n")
            self.assertEqual(set(manifest["files"]), {"README.md", "source/firmware/include/secrets.example.h"} |
                             {"source/" + path for path in package.REQUIRED})

    def test_final_review_covers_source_and_leaves_private_readme_editable(self):
        for path in package.FINAL_REQUIRED:
            self.write(path, "Reviewed documentation fixture")
        commit = self.commit()
        payload, manifest = package.archive(self.repo, commit, final_review=True)
        self.assertEqual(payload, package.archive(self.repo, commit, final_review=True)[0])
        prefix = package.FINAL_ROOT + "/"
        with zipfile.ZipFile(io.BytesIO(payload)) as z:
            self.assertIsNone(z.testzip())
            self.assertIn(b"Implementation demo (15", z.read(prefix + "README.md"))
            self.assertNotIn("README.md", manifest["files"])
            self.assertIn("source/README.md", manifest["files"])
            for path, digest in manifest["files"].items():
                self.assertEqual(hashlib.sha256(z.read(prefix + path)).hexdigest(), digest)
            self.assertEqual(set(z.namelist()), {prefix + p for p in manifest["files"]} |
                             {prefix + "SOURCE_MANIFEST.json", prefix + "README.md"})

    def test_final_review_fails_when_report_is_missing(self):
        with self.assertRaisesRegex(ValueError, "Missing final documentation"):
            package.archive(self.repo, self.commit(), final_review=True)

    def test_disguised_certificate_fails_closed(self):
        self.write("src/other.js", "-----BEGIN CERTIFICATE-----\n" + "a" * 64)
        commit = self.commit()
        with self.assertRaisesRegex(ValueError, "Possible credential or certificate"):
            package.archive(self.repo, commit)

    def test_ble_key_in_an_included_file_fails_closed(self):
        self.write("src/other.js", '#define MIS_NODE_01_BLE_KEY "' + 'a' * 64 + '"')
        with self.assertRaisesRegex(ValueError, "Possible credential or certificate"):
            package.archive(self.repo, self.commit())

    def test_missing_required_source_is_reported(self):
        (self.repo / "firmware/src/nano.cpp").unlink()
        with self.assertRaisesRegex(ValueError, "firmware/src/nano.cpp"):
            package.archive(self.repo, self.commit())
