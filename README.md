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

Полная проверка: конфигурация Compose, Prometheus rules, документы и владельцы модулей, рабочая и demo-сборки frontend. Playwright проверяет настоящий backend/PostgreSQL с тестовым Inbox (включая регистрацию и отзыв приглашений), рабочий интерфейс с изолированными HTTP-ответами, demo и DEV preview. Все эти наборы обязательны в integration CI; результаты в отдельных каталогах. Изолированные E2E-порты выбираются из манифеста workspace либо выделяются локально. `tests/rule-map.json` связывает BR с pytest и Playwright; адресная проверка не заменяет полный интеграционный тест.

Для управляемого DEV используй `python3 ../agents/scripts/workspace.py up <задача>` из основного agents. `deploy/compose.yaml` — PostgreSQL/Mailpit, `deploy/compose.dev.yaml` добавляет API и frontend с отдельными образами, тестовыми ключами и миграцией перед стартом. Пароли в .dev.env workspace, не в Git.

Карта BR проверяется командой `python3 scripts/check.py rule-map` по собранным pytest ID. `tests/backend-test-paths.json` содержит явные соответствия старых и новых путей на время совместного перехода backend/ops.

Адресные браузерные команды после сборки: `npm --prefix tests/e2e run test:e2e`, `test:frontend` (нужна также сборка `VITE_DEMO=1 npm run build -- --outDir .artifacts/demo-dist` из frontend), `test:preview`. Настоящая SMTP-доставка отдельно проверяется на запущенном локальном DEV: `TUTORFLOW_TEST_WEB_URL=http://127.0.0.1:5173 TUTORFLOW_TEST_MAILPIT=http://127.0.0.1:8025 npm --prefix tests/e2e run test:mailpit`. Используйте фактические порты окружения. Этот отдельный тест не подменяет обязательный Inbox E2E и не запускается в обычном CI.
