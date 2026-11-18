import importlib.util
import json
import unittest
from pathlib import Path


BACKEND = Path(__file__).resolve().parents[1]


class GeneratedTemplates(unittest.TestCase):
    def test_committed_templates_match_their_builders(self):
        for folder, output in (
            (BACKEND, "read-api.template.json"),
            (BACKEND / "live_state", "template.json"),
            (BACKEND / "monitoring", "template.json"),
        ):
            script = folder / "build_template.py"
            with self.subTest(template=(folder / output).relative_to(BACKEND)):
                spec = importlib.util.spec_from_file_location("template_builder", script)
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                expected = module.template()
                actual = json.loads((folder / output).read_text(encoding="utf-8"))
                self.assertTrue(actual == expected, f"Run python3 {script.relative_to(BACKEND.parent)} "
                                "and commit the regenerated template.")
