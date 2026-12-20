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

Полная проверка: конфигурация Compose, Prometheus rules, документы и владельцы модулей, рабочая и demo-сборки frontend. Playwright проверяет настоящий backend/PostgreSQL с тестовым Inbox (включая регистрацию и отзыв приглашений), рабочий интерфейс с изолированными HTTP-ответами, demo и DEV preview. Все эти наборы обязательны в integration CI; результаты в отдельных каталогах. Изолированные E2E-порты выбираются из манифеста workspace либо выделяются локально. Маркеры pytest и теги Playwright связывают тесты с BR; адресная проверка не заменяет полный интеграционный тест.

По умолчанию тесты проверяют ручное назначение, перенос, отмену и восстановление уроков без публикации свободных часов. Проверки кабинетов требуют актуальные версии frontend и backend с миграцией `0029`. Выдача материалов, прохождение задания ЕГЭ и просмотр результата проверяются без пропуска по версии исходных файлов. Для проверки самозаписи задай `VITE_SELF_BOOKING=1` при сборке frontend и запуске Playwright, а также `TUTORFLOW_HTTP_SELF_BOOKING_ENABLED=true` для backend.

Для управляемого DEV используй `python3 ../agents/scripts/workspace.py up <задача>` из основного agents. `deploy/compose.yaml` — PostgreSQL/Mailpit, `deploy/compose.dev.yaml` добавляет API и frontend с отдельными образами, тестовыми ключами и миграцией перед стартом. Пароли в .dev.env workspace, не в Git.

Карта BR строится командой `python3 scripts/check.py rule-map` из фактической коллекции pytest и Playwright и сохраняется в `.artifacts/rule-map.json`. `tests/rule-runners.json` хранит минимальное число собранных связей по каждому обязательному раннеру для уже проверяемых требований, без дублирования путей. Новый BR добавляй через маркеры и теги, обязательный раннер закрепляй в этом списке. Команда `rule` запускает все тесты с выбранным BR.

Адресные браузерные команды после сборки: `npm --prefix tests/e2e run test:e2e`, `test:frontend` (нужна также сборка `VITE_DEMO=1 npm run build -- --outDir .artifacts/demo-dist` из frontend), `test:preview`. Настоящая SMTP-доставка отдельно проверяется на запущенном локальном DEV: `TUTORFLOW_TEST_WEB_URL=http://127.0.0.1:5173 TUTORFLOW_TEST_MAILPIT=http://127.0.0.1:8025 npm --prefix tests/e2e run test:mailpit`. Используйте фактические порты окружения. Этот отдельный тест не подменяет обязательный Inbox E2E и не запускается в обычном CI.
