"""Проверки общего DEV, документов и сквозных сценариев."""

import argparse
import json
import os
import re
import socket
import subprocess
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]
WORKSPACE = ROOT.parent
BACKEND = WORKSPACE / "backend"
FRONTEND = WORKSPACE / "frontend"
DOCS = WORKSPACE / "docs"
LOGS = ROOT / ".artifacts/logs"


def run(command, label, cwd=ROOT, env=None):
    LOGS.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(prefix=f"{label}-", suffix=".log", dir=LOGS, delete=False) as log:
        print(f"RUN {label}", flush=True)
        result = subprocess.run(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT)
        path = Path(log.name)
    print(f"{'PASS' if result.returncode == 0 else 'FAIL'} {label}: {path.relative_to(ROOT)}", flush=True)
    if result.returncode:
        print("\n".join(path.read_text(errors="replace").splitlines()[-25:]))
    return result.returncode == 0


def e2e_environment():
    manifest = WORKSPACE / ".workspace.json"
    values = {}
    if manifest.is_file():
        ports = json.loads(manifest.read_text()).get("ports", {})
        values = {key: ports.get(key) for key in ("E2E_API", "E2E_WEB", "E2E_PREVIEW", "E2E_DEMO")}
    sockets = []
    try:
        for key in ("E2E_API", "E2E_WEB", "E2E_PREVIEW", "E2E_DEMO"):
            if not values.get(key):
                sock = socket.socket()
                sockets.append(sock)
                sock.bind(("127.0.0.1", 0))
                values[key] = sock.getsockname()[1]
        if len(set(values.values())) != 4 or not all(type(port) is int and 1024 <= port <= 65535 for port in values.values()):
            raise ValueError("Недопустимые порты E2E")
        return {**os.environ, **{f"TUTORFLOW_{key}_PORT": str(port) for key, port in values.items()}}
    finally:
        for sock in sockets:
            sock.close()


def compose_check():
    env = {**os.environ, "POSTGRES_PASSWORD": "synthetic-dev-test",
           "IDENTITY_SECRET": "synthetic-dev-test-secret-000000000000000000000",
           "TUTORFLOW_DEV_PROJECT": "tutorflow-config-check",
           "BACKEND_PORT": "18000", "FRONTEND_PORT": "14173",
           "POSTGRES_PORT": "15432", "IDENTITY_MAILPIT_PORT": "11025",
           "IDENTITY_MAILPIT_UI_PORT": "18025"}
    return run(["docker", "compose", "--profile", "identity", "-f", "deploy/compose.yaml",
                "-f", "deploy/compose.dev.yaml", "config", "--quiet"], "dev-config", env=env)


def browser(args=(), script="test:e2e"):
    return run(["npm", "--prefix", "tests/e2e", "run", script, "--", *args],
               script.replace(":", "-"), env={**e2e_environment(), "TUTORFLOW_TEST_MAILPIT": ""})


def resolve_pytest_selector(selector):
    """Явная совместимость путей тестов на время межрепозиторного перехода."""
    path, separator, name = selector.partition("::")
    if not separator or not name:
        raise ValueError(f"Некорректный селектор: {selector}")
    aliases = json.loads((ROOT / "tests/backend-test-paths.json").read_text())
    inverse = {new: old for old, new in aliases.items()}
    for candidate in (path, aliases.get(path), inverse.get(path)):
        if candidate and (BACKEND / candidate).is_file():
            return candidate + "::" + name
    raise ValueError(f"Не найден тест: {selector}")


def check_rule_map():
    """Проверяет существование всех адресных pytest-селекторов."""
    mapping = json.loads((ROOT / "tests/rule-map.json").read_text())["rules"]
    selectors = {
        resolve_pytest_selector(selector)
        for runners in mapping.values()
        for selector in runners.get("pytest", [])
    }
    result = subprocess.run(
        ["uv", "run", "--locked", "pytest", "--collect-only", "-q"],
        cwd=BACKEND, capture_output=True, text=True,
    )
    if result.returncode:
        print(result.stdout[-2000:], result.stderr[-2000:], file=sys.stderr)
        return False
    collected = {line.split("[", 1)[0] for line in result.stdout.splitlines() if "::" in line}
    missing = selectors - collected
    if missing:
        print("Отсутствуют тесты:", *sorted(missing), sep="\n", file=sys.stderr)
    print(f"Карта BR: {len(selectors)} pytest-селекторов; отсутствуют {len(missing)}")
    return not missing


def rule(ids):
    sys.path.insert(0, str(DOCS / "scripts"))
    from specification import business_rule_ids

    known = business_rule_ids(DOCS)
    mapping = json.loads((ROOT / "tests/rule-map.json").read_text())["rules"]
    commands = []
    build = False
    for identifier in ids:
        if identifier not in known or identifier not in mapping:
            raise ValueError(f"{identifier}: нет требования или карты тестов")
        for runner, selectors in mapping[identifier].items():
            if not isinstance(selectors, list) or not selectors:
                raise ValueError(f"{identifier}: пустая карта тестов")
            for selector in selectors:
                if runner == "pytest" and re.fullmatch(r"tests/[^\s:]+\.py::.+", selector):
                    commands.append(("pytest", identifier, resolve_pytest_selector(selector)))
                elif runner == "playwright" and re.fullmatch(r"[a-zA-Z0-9/_-]+\.spec\.ts", selector):
                    commands.append(("playwright", identifier, selector))
                    build = True
                else:
                    raise ValueError(f"{identifier}: неизвестный селектор")
    if build and not run(["npm", "run", "build"], "frontend-build", FRONTEND):
        return False
    results = []
    for runner, identifier, selector in commands:
        if runner == "pytest":
            results.append(run(["uv", "run", "--locked", "pytest", "-q", "-m",
                                identifier.lower().replace("-", "_"), selector], identifier, BACKEND))
        else:
            results.append(browser((selector, "--grep", rf"@{identifier}(?:\s|$)")))
    return all(results)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    for name in ("all", "quick"):
        modes.add_parser(name)
    modes.add_parser("rule-map")
    modes.add_parser("rule").add_argument("ids", nargs="+")
    args = parser.parse_args()
    if args.mode == "rule-map":
        return check_rule_map()
    if args.mode == "rule":
        return rule(args.ids)
    results = [run(["sh", "deploy/scripts/check.sh"], "compose-monitoring"), compose_check()]
    if args.mode == "quick":
        return all(results)
    results.append(run([sys.executable, "scripts/check.py", "--backend-root", str(BACKEND)], "docs", DOCS))
    results.append(check_rule_map())
    if run(["npm", "run", "build"], "frontend-build", FRONTEND, env={**os.environ, "VITE_DEMO": "0"}):
        results.append(browser())
        demo_built = run(["npm", "run", "build", "--", "--outDir", ".artifacts/demo-dist", "--emptyOutDir"],
                         "frontend-demo-build", FRONTEND, env={**os.environ, "VITE_DEMO": "1"})
        results.append(demo_built)
        if demo_built:
            results.append(browser(script="test:frontend"))
    else:
        results.append(False)
    results.append(browser(script="test:preview"))
    return all(results)


if __name__ == "__main__":
    try:
        raise SystemExit(0 if main() else 1)
    except (OSError, ValueError, KeyError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(2)
