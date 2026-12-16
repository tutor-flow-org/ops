"""Regression tests for the generated requirement inventory."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from rule_inventory import PytestInventory, playwright_inventory, validate


class RuleInventoryTests(unittest.TestCase):
    def test_pytest_deduplicates_parameterizations_and_uses_inherited_marks(self):
        import json

        def item(nodeid, *names):
            marks = [SimpleNamespace(name=name) for name in names]
            return SimpleNamespace(
                nodeid=nodeid,
                iter_markers=lambda name=None: iter(m for m in marks if name is None or m.name == name),
            )

        with TemporaryDirectory() as directory:
            path = Path(directory) / "inventory.json"
            PytestInventory(path).pytest_collection_finish(SimpleNamespace(items=[
                item("test_x.py::test_case[1]", "br_001"),
                item("test_x.py::test_case[2]", "br_001", "br_002"),
                item("test_x.py::test_unrelated", "asyncio"),
                item("test_x.py::test_disabled", "br_003", "skip"),
            ]))
            self.assertEqual(json.loads(path.read_text()), {
                "BR-001": ["test_x.py::test_case"], "BR-002": ["test_x.py::test_case"],
            })

    def test_playwright_collects_nested_tags_but_not_disabled_tests(self):
        report = {"suites": [{"suites": [{"specs": [
            {"file": "active.spec.ts", "title": "первый сценарий", "tags": ["BR-001", "@BR-002", "other"],
             "tests": [{"expectedStatus": "passed"}]},
            {"file": "active.spec.ts", "title": "второй сценарий", "tags": ["BR-001"],
             "tests": [{"expectedStatus": "passed"}]},
            {"file": "disabled.spec.ts", "title": "отключённый сценарий", "tags": ["BR-003"],
             "tests": [{"expectedStatus": "skipped"}]},
        ]}]}]}
        self.assertEqual(playwright_inventory(report), {
            "BR-001": ["active.spec.ts::второй сценарий", "active.spec.ts::первый сценарий"],
            "BR-002": ["active.spec.ts::первый сценарий"],
        })
        self.assertEqual(playwright_inventory(report, Path("frontend")), {
            "BR-001": [
                "frontend/active.spec.ts::второй сценарий",
                "frontend/active.spec.ts::первый сценарий",
            ],
            "BR-002": ["frontend/active.spec.ts::первый сценарий"],
        })

    def test_missing_required_runner_or_unknown_rule_fails(self):
        known = {"BR-001", "BR-002"}
        mapping = {"BR-001": {"pytest": ["test.py::test_case"]}}
        validate(mapping, {"BR-001": {"pytest": 1}}, known)
        with self.assertRaisesRegex(ValueError, "BR-001/playwright"):
            validate(mapping, {"BR-001": {"playwright": 1}}, known)
        with self.assertRaisesRegex(ValueError, "BR-001/pytest"):
            validate(mapping, {"BR-001": {"pytest": 2}}, known)
        with self.assertRaisesRegex(ValueError, "BR-003"):
            validate({"BR-003": {"pytest": ["test.py::test_case"]}}, {}, known)


if __name__ == "__main__":
    unittest.main()
