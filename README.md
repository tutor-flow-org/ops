# TutorFlow — ops

Локальные PostgreSQL, Mailpit, DEV-сборка приложения и сквозные проверки. Checkout-ы backend, frontend, docs и agents расположены рядом. Production-процедура отдельно согласуется в [docs/runbooks/release.md](docs/runbooks/release.md).

## Проверки

```sh
npm --prefix tests/e2e ci
npm --prefix tests/e2e exec -- playwright install chromium
scripts/check.sh --quick
scripts/check.sh
python3 scripts/check.py rule BR-001 BR-002
```

Полная проверка: конфигурация Compose, Prometheus rules, документы и владельцы модулей, сборка frontend и Playwright на отдельном тестовом backend и PostgreSQL. Изолированные E2E-порты выбираются из манифеста workspace либо выделяются локально. `tests/rule-map.json` связывает BR с pytest и Playwright; адресная проверка не заменяет полный интеграционный тест.

Для управляемого DEV используй `python3 ../agents/scripts/workspace.py up <задача>` из основного agents. `deploy/compose.yaml` — PostgreSQL/Mailpit, `deploy/compose.dev.yaml` добавляет API и frontend с отдельными образами, тестовыми ключами и миграцией перед стартом. Пароли в .dev.env workspace, не в Git.

Карта BR проверяется командой `python3 scripts/check.py rule-map` по собранным pytest ID. `tests/backend-test-paths.json` содержит явные соответствия старых и новых путей на время совместного перехода backend/ops.
