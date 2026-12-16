"""Generate requirement links from the runners' actual collected test metadata."""

import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory


PLAYWRIGHT_RUNNERS = ("test:e2e", "test:frontend", "test:preview")


class PytestInventory:
    def __init__(self, output):
        self.output = output

    def pytest_collection_finish(self, session):
        mapping = {}
        for item in session.items:
            if any(item.iter_markers("skip")):
                continue
            for marker in item.iter_markers():
                match = re.fullmatch(r"br_(\d{3})", marker.name)
                if match:
                    mapping.setdefault("BR-" + match[1], set()).add(item.nodeid.split("[", 1)[0])
        self.output.write_text(json.dumps({key: sorted(ids) for key, ids in mapping.items()}))


def playwright_inventory(report, directory=Path(".")):
    mapping = {}

    def walk(suite):
        for spec in suite.get("specs", []):
            if not any(test["expectedStatus"] != "skipped" for test in spec["tests"]):
                continue
            for tag in spec["tags"]:
                identifier = tag.removeprefix("@")
                if re.fullmatch(r"BR-\d{3}", identifier):
                    path = (directory / spec["file"]).as_posix()
                    mapping.setdefault(identifier, set()).add(f'{path}::{spec["title"]}')
        for child in suite.get("suites", []):
            walk(child)

    walk(report)
    return {key: sorted(ids) for key, ids in mapping.items()}


def checked_output(command, cwd, env=None):
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    if result.returncode:
        raise ValueError(f"Ошибка сбора тестов: {command[0]} ({result.returncode})\n{result.stdout[-3000:]}\n{result.stderr[-3000:]}")
    return result.stdout


def collect(backend, e2e, env):
    with TemporaryDirectory() as directory:
        output = Path(directory) / "pytest.json"
        checked_output(
            ["uv", "run", "--locked", "python", str(Path(__file__).resolve()), str(output)],
            backend,
        )
        pytest = json.loads(output.read_text())
    playwright = {}
    playwright_by_runner = {}
    for runner in PLAYWRIGHT_RUNNERS:
        report = json.loads(checked_output(
            ["npm", "run", "--silent", runner, "--", "--list", "--reporter=json"],
            e2e, env,
        ))
        directory = Path(report["config"]["rootDir"]).relative_to(e2e)
        inventory = playwright_inventory(report, directory)
        playwright_by_runner[runner] = inventory
        for identifier, files in inventory.items():
            playwright.setdefault(identifier, set()).update(files)

    result = {}
    for runner, mapping in (("pytest", pytest), ("playwright", playwright)):
        for identifier, selectors in mapping.items():
            result.setdefault(identifier, {})[runner] = sorted(selectors)
    return dict(sorted(result.items())), playwright_by_runner


def validate(mapping, required, known):
    unknown = set(mapping) | set(required)
    unknown -= known
    if unknown:
        raise ValueError(f"Неизвестные BR: {', '.join(sorted(unknown))}")
    missing = [
        f"{identifier}/{runner}: {len(mapping.get(identifier, {}).get(runner, []))} < {minimum}"
        for identifier, runners in required.items()
        for runner, minimum in runners.items()
        if len(mapping.get(identifier, {}).get(runner, [])) < minimum
    ]
    if missing:
        raise ValueError(f"Не собраны обязательные тесты: {', '.join(missing)}")


if __name__ == "__main__":
    import sys

    import pytest

    raise SystemExit(pytest.main(
        ["--collect-only", "-q"], plugins=[PytestInventory(Path(sys.argv[1]))],
    ))
