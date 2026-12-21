import { selfBookingEnabled } from "../navigation";
import { expect, test, type Page } from "@playwright/test";

const fixedNow = new Date("2026-12-14T12:30:00Z");
const cards = [
  { id: "card-a", name: "Мария Соколова", notes: null, archived: false, account_id: "student-a" },
  { id: "card-b", name: "Иван Петров", notes: null, archived: false, account_id: null },
  { id: "card-old", name: "Архивный ученик", notes: null, archived: true, account_id: null },
];
const lesson = (id: string, starts_at: string, outcome = "unrecorded") => ({
  id,
  starts_at,
  duration_minutes: 60,
  title: "Квадратные уравнения",
  subject: "Математика",
  cancelled: false,
  cancellation_reason: null,
  private_notes: null,
  completion_notes: null,
  outcome,
  series_id: null as string | null,
  group: null,
  version: 1,
  participants: [
    {
      card_id: "card-a",
      name: cards[0]!.name,
      attendance: "unmarked",
      cancelled: false,
      price: { amount: "1900.00", currency: "RUB" },
      profile_id: null,
      profile_subject: null,
      confirmation: { state: "accepted", deadline: null },
    },
  ],
});
async function fixture(page: Page, backlog: ReturnType<typeof lesson>[] = []) {
  await page.clock.install({ time: fixedNow });
  const calls: { path: string; method: string; body: Record<string, unknown> }[] = [];
  const unexpected: string[] = [];
  const lessons = [
    lesson("old", "2026-12-13T10:00:00Z"),
    ...backlog,
    lesson("held", "2026-12-14T09:00:00Z", "held"),
    lesson("not-held", "2026-12-14T10:00:00Z", "not_held"),
    lesson("live", "2026-12-14T12:00:00Z"),
    lesson("future", "2026-12-14T15:00:00Z"),
  ];
  const material = {
    id: "material-a",
    title: "Теория",
    description: null,
    text: "Условия учебной работы",
    links: [],
    files: [],
    tags: [],
    collection_ids: [],
  };
  const recipients = [
    { card_id: "card-a", name: cards[0]!.name, eligible: true },
    { card_id: "card-b", name: cards[1]!.name, eligible: true },
    { card_id: "card-old", name: cards[2]!.name, eligible: false },
  ];
  lessons.find((item) => item.id === "future")!.series_id = "series-a";
  const group = {
    id: "group-a",
    name: "Группа математики",
    notes: null,
    archived: false,
    total_price: { amount: "1900.00", currency: "RUB" },
  };
  const series = {
    id: "series-a",
    version: 1,
    deleted: false,
    segments: [],
    pauses: [],
    conflicts: [],
    impact: { affected: [], confirmed: [], exceptions: [], confirmed_schedule: false },
    teacher_id: "teacher-a",
    created_at: fixedNow.toISOString(),
  };
  let responsible = "student-a";
  const works: Record<string, unknown>[] = [];
  const questions: Record<string, unknown>[] = [];
  let failCreate = true;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace("/api/v1", ""),
      method = request.method();
    const body = (
      request.postData() && request.headers()["content-type"]?.includes("application/json")
        ? request.postDataJSON()
        : {}
    ) as Record<string, unknown>;
    calls.push({ path, method, body });
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
    const pageOf = (items: unknown[]) => ({ items, next_after: null });
    if (method === "GET") {
      if (path === "/me") return reply({ id: "teacher-a", roles: ["teacher"] });
      if (path === "/me/profile") return reply({ display_name: "Анна", timezone: "UTC" });
      if (path === "/auth/csrf") return reply({ csrf_token: "synthetic" });
      if (path === "/students/cards") return reply(pageOf(cards));
      if (path === "/me/teaching-settings")
        return reply({
          default_price: { amount: "1900.00", currency: "RUB" },
          duration_minutes: 60,
        });
      if (path === "/me/calendar-blocks") return reply([]);
      if (path === "/lesson-receivables") return reply(pageOf([]));
      if (path === "/lesson-receivables/count") return reply({ count: 0 });
      if (path === "/work-reviews") return reply(pageOf([]));
      if (path === "/lessons") return reply(pageOf(lessons));
      if (path === "/lessons/needs-completion")
        return reply(
          pageOf(
            lessons.filter(
              (item) =>
                item.outcome === "unrecorded" &&
                Date.parse(item.starts_at) >= Date.parse(url.searchParams.get("from")!) &&
                Date.parse(item.starts_at) + 3600000 <= fixedNow.getTime(),
            ),
          ),
        );
      if (/^\/lessons\/[^/]+\/assignment-recipients$/.test(path)) return reply(recipients);
      if (
        /^\/lessons\/[^/]+\/change-requests$/.test(path) ||
        /^\/lessons\/[^/]+\/history$/.test(path)
      )
        return reply(pageOf([]));
      if (path === "/assignments") return reply(pageOf([material]));
      if (path === "/assignment-tests") return reply(pageOf([]));
      if (path === "/groups") return reply(pageOf([group]));
      if (path === "/groups/group-a") return reply(group);
      if (path === "/groups/group-a/members") return reply(pageOf([]));
      if (path === "/groups/group-a/lessons")
        return reply(
          pageOf(lessons.map((item) => ({ ...item, group: { id: group.id, name: group.name } }))),
        );
      if (path === "/students/cards/card-a") return reply(cards[0]);
      if (path === "/students/cards/card-a/profiles") return reply(pageOf([]));
      if (path === "/students/cards/card-a/adults")
        return reply([{ account_id: "adult-b", display_name: "Ольга Соколова" }]);
      if (path === "/students/cards/card-a/adult-invitations") return reply([]);
      if (path === "/students/cards/card-a/account")
        return reply({ account_id: "student-a", display_name: cards[0]!.name, timezone: "UTC" });
      if (path === "/students/cards/card-a/responsibilities/scheduling")
        return reply({
          card_id: "card-a",
          account_id: responsible,
          role: responsible === "student-a" ? "student" : "adult",
          category: "scheduling",
        });
      if (path === "/students/cards/card-a/availability")
        return reply([{ starts_at: "2026-12-14T16:00:00Z", ends_at: "2026-12-14T18:00:00Z" }]);
      if (path === "/students/cards/card-a/availability/matches")
        return reply([
          {
            publication_id: "publication-a",
            version: 1,
            starts_at: "2026-12-14T16:00:00Z",
            ends_at: "2026-12-14T17:00:00Z",
            price: { amount: "1900.00", currency: "RUB" },
          },
        ]);
      if (path === "/lesson-series/series-a") return reply(series);
      if (path === "/lesson-series/series-a/history")
        return reply(
          pageOf([
            {
              id: "revision-a",
              actor_id: "teacher-a",
              kind: "created",
              happened_at: fixedNow.toISOString(),
              series,
            },
          ]),
        );
      if (path === "/assignment-collections")
        return reply(pageOf([{ id: "collection-a", title: "Алгебра" }]));
      if (path === "/assignment-questions") return reply(pageOf(questions));
      if (path === "/works") return reply(pageOf(works));
      if (path === "/works/work-a")
        return reply({
          ...works[0],
          archived: false,
          items: [
            { id: "item-a", started_at: null, material: { ...material, file_ids: [] }, test: null },
          ],
          files: [],
        });
    }
    if (method === "PUT" && path === "/students/cards/card-a/responsibilities/scheduling") {
      responsible = String(body.account_id);
      return reply({
        card_id: "card-a",
        account_id: responsible,
        role: "adult",
        category: "scheduling",
      });
    }
    if (method === "POST" && path === "/lesson-series/series-a/prepare") return reply(series);
    if (method === "POST" && path === "/lessons/future/time-options")
      return reply({ id: "alternatives-a", version: 1 });
    if (method === "POST" && /^\/lessons\/[^/]+\/completion$/.test(path)) {
      const current = lessons.find((item) => path.includes(`/${item.id}/`))!;
      current.outcome = String(body.outcome);
      current.version++;
      return reply({ ...current, completion_notes: body.notes ?? null });
    }
    if (method === "POST" && path === "/works") {
      if (failCreate) {
        failCreate = false;
        return reply({ type: "temporary", title: "Временная ошибка", status: 503 }, 503);
      }
      const work = {
        id: "work-a",
        batch_id: "batch-a",
        card_id: "card-a",
        lesson_id: body.lesson_id,
        title: body.title || "Учебная работа",
        created_at: fixedNow.toISOString(),
        opens_at: fixedNow.toISOString(),
        due_at: null,
        allow_late: true,
        cancelled_at: null,
      };
      works.push(work);
      return reply({ batch_id: "batch-a", works: [work], item_ids: ["item-a"] }, 201);
    }
    if (method === "POST" && path === "/works/work-a/items/item-a/save-to-bank")
      return reply({ kind: "assignment", id: "saved-material" }, 201);
    if (method === "POST" && path === "/assignment-questions") {
      const item = { ...body, id: `question-${questions.length}`, ready: Boolean(body.text) };
      questions.push(item);
      return reply(item, 201);
    }
    if (method === "PUT" && path.startsWith("/assignment-questions/")) {
      const item = questions.find((item) => item.id === path.split("/").at(-1))!;
      Object.assign(item, body, { ready: Boolean(body.text) });
      return reply(item);
    }
    if (method === "POST" && path.endsWith("/copy") && path.startsWith("/assignment-questions/")) {
      const original = questions.find((item) => item.id === path.split("/").at(-2))!;
      const copy = {
        ...original,
        id: `question-${questions.length}`,
        title: `${original.title} — копия`,
      };
      questions.push(copy);
      return reply(copy, 201);
    }
    if (method === "DELETE" && path.startsWith("/assignment-questions/")) {
      const i = questions.findIndex((item) => item.id === path.split("/").at(-1));
      questions.splice(i, 1);
      return route.fulfill({ status: 204 });
    }
    unexpected.push(`${method} ${path}`);
    return reply({ title: `Unexpected ${method} ${path}`, status: 501 }, 501);
  });
  return { calls, unexpected };
}

for (const width of [1440, 390]) {
  test(`главная: реальные отметки, результат после начала @BR-054 @BR-061 ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const { calls, unexpected } = await fixture(page);
    await page.goto("/teacher");
    await expect(page.getByRole("heading", { name: "Сегодня в работе" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Уроков сегодня/ })).toContainText("осталось 2");
    await expect(page.getByText("Не состоялось", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Доступные часы|Свободных окон/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Ждут проверки/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ожидают оплаты/ })).toBeVisible();

    await expect(page.getByText("Сейчас", { exact: true })).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`teacher-home-${width}.png`),
      fullPage: true,
    });
    const attention = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Требует внимания", exact: true }) });
    await expect(attention.getByRole("button", { name: "Отметить", exact: true })).toHaveCount(1);
    await page
      .getByRole("button", { name: `Открыть урок: ${cards[0]!.name}, 12:00`, exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("form", { name: "Результат занятия" })).toBeVisible();
    await dialog.getByRole("radio", { name: "Не состоялось", exact: true }).check();
    await dialog.getByRole("button", { name: "Сохранить результат", exact: true }).click();
    await expect
      .poll(() => calls.filter((item) => item.path === "/lessons/live/completion").length)
      .toBe(1);
    await expect(dialog.getByRole("button", { name: "Сохранить результат" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Не состоялось", { exact: true })).toHaveCount(2);
    await expect(page.getByRole("link", { name: /Уроков сегодня/ })).toContainText("осталось 1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(unexpected).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`overview-${width}.png`), fullPage: true });
    await expect(attention.getByRole("button", { name: "Показать все" })).toHaveCount(0);
    await attention.getByRole("button", { name: "Отметить", exact: true }).click();
    await expect(dialog.getByRole("form", { name: "Результат занятия" })).toBeVisible();
    await dialog.getByRole("radio", { name: "Не состоялось", exact: true }).check();
    await dialog.getByRole("button", { name: "Сохранить результат", exact: true }).click();
    await expect
      .poll(() => calls.filter((item) => item.path === "/lessons/old/completion").length)
      .toBe(1);
    await expect(dialog.getByRole("button", { name: "Сохранить результат" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Закрыть", exact: true }).first().click();
    await expect(dialog).toHaveCount(0);
    await expect(attention.getByText("Всё в порядке", { exact: true })).toBeVisible();
    await expect(page.getByText("Запись на занятия", { exact: true })).toHaveCount(0);
    expect(unexpected).toEqual([]);
  });
  test(`главная: все занятия без отметки, фильтр и возврат к списку @BR-054 ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 820 });
    const { calls, unexpected } = await fixture(page, [
      ...["12", "11", "10", "09", "08"].map((day) =>
        lesson("past-" + day, "2026-12-" + day + "T10:00:00Z"),
      ),
      lesson("outside", "2026-11-20T08:30:00Z"),
    ]);
    await page.goto("/teacher");
    const attention = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Требует внимания", exact: true }),
    });
    const showAll = attention.getByRole("button", { name: "Показать все", exact: true });
    const mark = attention.getByRole("button", { name: "Отметить", exact: true });
    await expect(mark).toHaveCount(5);
    await expect(attention.getByText("6", { exact: true })).toBeVisible();
    await expect(page.getByText("Подробнее: занятия без отметки")).toHaveCount(0);
    await showAll.click();
    const list = page.getByRole("dialog", { name: "Занятия без отметки" });
    const rows = list.getByRole("listitem");
    const since = list.getByLabel("Показывать с даты");
    await expect(rows).toHaveCount(6);
    await expect(since).toHaveValue("2026-11-30");
    await since.fill("2026-12-14");
    await expect(list.getByText("За этот период нет занятий без отметки")).toBeVisible();
    await since.fill("2026-11-01");
    await expect(rows).toHaveCount(7);
    await expect(list.getByText("Без отметки: 7")).toBeVisible();
    expect(await list.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`pending-lessons-${width}.png`) });
    await page.keyboard.press("Escape");
    await expect(showAll).toBeFocused();
    await expect(attention.getByText("6", { exact: true })).toBeVisible();
    await showAll.click();
    await expect(since).toHaveValue("2026-11-30");
    await since.fill("2026-11-01");
    await expect(rows).toHaveCount(7);

    for (const [id, remaining] of [
      ["outside", 6],
      ["past-08", 5],
    ] as const) {
      await rows.last().getByRole("button").click();
      const result = page.getByRole("dialog", { name: "Результат занятия" });
      await result.getByRole("radio", { name: "Не состоялось" }).check();
      await result.getByRole("button", { name: "Сохранить результат" }).click();
      await expect(result).toHaveCount(0);
      await expect(rows).toHaveCount(remaining);
      await expect(since).toHaveValue("2026-11-01");
      expect(calls.filter((item) => item.path === "/lessons/" + id + "/completion")).toHaveLength(
        1,
      );
    }
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(mark).toHaveCount(5);
    await expect(showAll).toHaveCount(0);
    expect(unexpected).toEqual([]);
  });

  test(`назначение из занятия: снимок, исключения и повтор после отказа @BR-122 @BR-124 ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const { calls, unexpected } = await fixture(page);
    if (width === 390)
      await page.route("**/api/v1/lessons/live/assignment-recipients", (route) =>
        route.fulfill({ status: 503, json: { title: "Временная ошибка", status: 503 } }),
      );
    await page.goto("/teacher");
    await page
      .getByRole("button", { name: `Открыть урок: ${cards[0]!.name}, 12:00`, exact: true })
      .click();
    await page.getByRole("link", { name: "Назначить работу участникам", exact: true }).click();
    if (width === 390) {
      await expect(page.getByRole("alert")).toBeVisible();
      await page.unroute("**/api/v1/lessons/live/assignment-recipients");
      await page.getByRole("button", { name: "Повторить загрузку", exact: true }).click();
    }
    const form = page.getByRole("form", { name: "Назначить работу", exact: true });
    await expect(form.getByLabel(cards[0]!.name, { exact: true })).toBeChecked();
    await expect(form.getByLabel(cards[1]!.name, { exact: true })).toBeChecked();
    await expect(form.getByText(/Архивный ученик — новые назначения недоступны/)).toBeVisible();
    await form.getByLabel(cards[1]!.name, { exact: true }).uncheck();
    await form
      .getByRole("combobox", { name: "Материал или тест" })
      .selectOption("material:material-a");
    await form.getByRole("button", { name: "Добавить в работу", exact: true }).click();
    await form.getByRole("button", { name: "Назначить", exact: true }).click();
    await expect
      .poll(() => calls.filter((item) => item.path === "/works" && item.method === "POST").length)
      .toBe(1);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(form.getByLabel(cards[0]!.name, { exact: true })).toBeChecked();
    await expect(form.getByRole("button", { name: "Убрать Теория", exact: true })).toBeVisible();
    await form.getByRole("button", { name: "Назначить", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Назначено: 1" })).toBeVisible();
    const body = calls
      .filter((item) => item.path === "/works" && item.method === "POST")
      .at(-1)!.body;
    expect(body).toMatchObject({
      lesson_id: "live",
      include_lesson_participants: true,
      exclude_card_ids: ["card-b", "card-old"],
      card_ids: ["card-a"],
      items: [{ assignment_id: "material-a" }],
    });
    await page.getByRole("button", { name: "Открыть работу", exact: true }).click();
    await page.getByRole("button", { name: "Сохранить копию в банк", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Копия сохранена в банк", exact: true }),
    ).toBeDisabled();
    expect(unexpected).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath(`work-${width}.png`), fullPage: true });
    await page.goto("/teacher");
    await page
      .getByRole("button", { name: `Открыть урок: ${cards[0]!.name}, 12:00`, exact: true })
      .click();
    const lesson = page.getByRole("dialog");
    const request = page.waitForRequest(
      (req) =>
        new URL(req.url()).pathname === "/api/v1/works" &&
        new URL(req.url()).searchParams.get("lesson_id") === "live",
    );
    await lesson.getByText("Материалы", { exact: true }).click();
    await request;
    await lesson.locator("summary").filter({ hasText: cards[0]!.name }).click();
    await expect(lesson.getByText("Условия учебной работы")).toBeVisible();
    expect(unexpected).toEqual([]);
  });
}

test("банк вопросов: создание, исправление, копия и подтверждение удаления @BR-114 @BR-116", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const { calls, unexpected } = await fixture(page);
  await page.goto("/teacher/tasks/tests");
  await page.getByRole("link", { name: "Мои материалы", exact: true }).click();
  await page.getByText("Личный банк вопросов", { exact: true }).click();
  await page.getByRole("button", { name: "Создать вопрос", exact: true }).click();
  await page.getByLabel("Название вопроса", { exact: true }).fill("Квадратные уравнения");
  await page.getByLabel("Условие", { exact: true }).fill("Решите уравнение x² = 4.");
  await page.getByLabel("Теги через запятую", { exact: true }).fill("алгебра, алгебра, уравнения");
  await page.getByLabel("Алгебра", { exact: true }).check();
  await page.getByRole("button", { name: "Сохранить вопрос", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Вопрос сохранён/ })).toBeVisible();
  expect(
    calls.find((item) => item.method === "POST" && item.path === "/assignment-questions")!.body,
  ).toMatchObject({
    answer_type: "free",
    tags: ["алгебра", "уравнения"],
    collection_ids: ["collection-a"],
  });
  await page.getByLabel("Название вопроса", { exact: true }).fill("Уравнения — исправлено");
  await page.getByRole("button", { name: "Сохранить вопрос", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Редактировать Уравнения — исправлено", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Копировать вопрос", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Копия вопроса создана." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Удалить вопрос", exact: true }).first().click();
  expect(calls.filter((item) => item.method === "DELETE")).toHaveLength(0);
  await page.getByRole("button", { name: "Подтвердить удаление вопроса", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Вопрос удалён из банка." }),
  ).toBeVisible();
  expect(unexpected).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("question-bank.png"), fullPage: true });
});

test("журнал репетитора, список с карточкой и мобильная навигация @BR-005 @BR-006 @BR-054", async ({
  page,
}, testInfo) => {
  const { unexpected } = await fixture(page);
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.route("**/api/v1/lesson-receivables?*", (route) =>
    route.fulfill({
      json: { items: [{ card_id: "card-a", balance: "1900.00" }], next_after: null },
    }),
  );
  await page.route("**/api/v1/works?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "w1",
            card_id: "card-a",
            lesson_id: "held",
            created_at: fixedNow.toISOString(),
            title: "Квадратные уравнения",
            progress: [
              {
                title: "Алгебра",
                published_at: fixedNow.toISOString(),
                submitted_at: fixedNow.toISOString(),
                questions: [],
                points: 8,
                maximum_points: 10,
              },
            ],
          },
        ],
        next_after: null,
      },
    }),
  );
  await page.goto("/teacher/students");
  const table = page.getByRole("table", { name: "Журнал учеников" });
  const student = page.getByRole("button", {
    name: "Открыть карточку: Мария Соколова",
    exact: true,
  });
  await expect(student).toHaveCSS("font-weight", "900");
  const row = table.getByRole("row").filter({ has: student });
  await expect(row).toContainText("8/10");
  await expect(row).toContainText("80%");
  await expect(row).toContainText(/−1\s?900/);
  await page.getByRole("radio", { name: "Список", exact: true }).click();
  await student.click();
  const profile = page.getByRole("region", { name: "Карточка ученика", exact: true });
  await expect(profile.getByRole("heading", { name: "Мария Соколова" })).toHaveCSS(
    "font-weight",
    "900",
  );
  await expect(profile.getByText("Ближайший урок")).toBeVisible();
  await expect(profile.getByText("8/10")).toBeVisible();
  await profile.getByRole("tab", { name: "Оплаты" }).click();
  await expect(profile.getByText(/К оплате/)).toContainText(/1\s?900/);
  await page.getByRole("searchbox").fill("петров");
  await expect(student).toHaveCount(0);
  await expect(profile.getByRole("heading", { name: "Иван Петров" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole("radio", { name: "Список", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(student.locator("strong")).toHaveCSS("font-weight", "900");
  await page.getByRole("radio", { name: "Журнал", exact: true }).click();
  await expect(student).toContainText("80%");
  await page.screenshot({
    path: testInfo.outputPath("student-journal-mobile.png"),
    fullPage: true,
  });
  await student.click();
  await expect(page.getByRole("dialog", { name: "Мария Соколова" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(student).toBeFocused();
  expect(unexpected).toEqual([]);
});

test("карточка ученика: ответственный и удобное время @BR-033 @BR-070", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const { calls, unexpected } = await fixture(page);
  await page.goto("/teacher/students");
  await page
    .getByRole("button", { name: `Открыть карточку: ${cards[0]!.name}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByText("Подробнее: ответственный за расписание", { exact: true }).click();
  await dialog.getByRole("combobox", { name: /^Новый ответственный/ }).selectOption("adult-b");
  await dialog.getByRole("button", { name: "Изменить ответственного", exact: true }).click();
  expect(
    calls.filter(
      (item) => item.path.endsWith("responsibilities/scheduling") && item.method === "PUT",
    ),
  ).toHaveLength(0);
  await dialog.getByRole("button", { name: "Подтвердить передачу", exact: true }).click();
  await expect(
    dialog.getByRole("status").filter({ hasText: "Ответственный за расписание изменён." }),
  ).toBeVisible();
  expect(
    calls.find(
      (item) => item.method === "PUT" && item.path.endsWith("responsibilities/scheduling"),
    )!.body,
  ).toEqual({ account_id: "adult-b" });
  await dialog.getByRole("tab", { name: "Уроки", exact: true }).click();
  if (selfBookingEnabled) {
    await dialog.getByText("Подробнее: удобное время ученика", { exact: true }).click();
    await expect(
      dialog.getByRole("heading", { name: "Совпадения с вашими публикациями", exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Создать занятие", exact: true }),
    ).toBeVisible();
  } else {
    await expect(dialog.getByRole("button", { name: "Урок", exact: true })).toBeVisible();
    await expect(dialog.getByText("Подробнее: удобное время ученика")).toHaveCount(0);
    expect(calls.filter((item) => item.path.includes("/availability"))).toEqual([]);
  }
  expect(unexpected).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("student-availability.png"), fullPage: true });
});

test("группы и серии: история, подготовка и варианты переноса @BR-028 @BR-037 @BR-069", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const { calls, unexpected } = await fixture(page);
  await page.goto("/teacher/groups");
  await page.getByRole("button", { name: "Открыть группу", exact: true }).click();
  await page.getByText("Подробнее: занятия группы", { exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Занятия группы за две недели",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Назначить работу группе", exact: true }),
  ).toHaveAttribute("href", "/teacher/tasks/works?group=group-a");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/teacher");
  await page
    .getByRole("button", { name: `Открыть урок: ${cards[0]!.name}, 15:00`, exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("form", { name: "Результат занятия" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Управление серией", exact: true }).click();
  await dialog.getByText("Подробнее: история серии", { exact: true }).click();
  await expect(dialog.getByText("Серия создана", { exact: true })).toBeVisible();
  await dialog.getByText("Подробнее: подготовить повторения", { exact: true }).click();
  await dialog.getByRole("button", { name: "Подготовить занятия", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: /Период подготовлен/ })).toBeVisible();
  const prepared = calls.find((item) => item.path.endsWith("/prepare"))!.body;
  expect(
    Date.parse(String(prepared.ends_at)) - Date.parse(String(prepared.starts_at)),
  ).toBeLessThanOrEqual(62 * 86400000);
  await dialog
    .getByRole("group", { name: "Состояние", exact: true })
    .getByRole("button", { name: "Перенести", exact: true })
    .click();
  await expect(dialog.getByRole("button", { name: "Сохранить новое время" })).toBeEnabled();
  if (selfBookingEnabled) {
    await dialog.getByText("Подробнее: предложить время на выбор", { exact: true }).click();
    await dialog.getByLabel("Вариант 1", { exact: true }).fill("2026-12-15T16:00");
    await dialog.getByLabel("Вариант 2", { exact: true }).fill("2026-12-16T17:00");
    await dialog.getByRole("button", { name: "Предложить время", exact: true }).click();
    await expect(
      dialog.getByRole("status").filter({ hasText: /Варианты опубликованы/ }),
    ).toBeVisible();
    expect(calls.find((item) => item.path.endsWith("/time-options"))!.body).toEqual({
      expected_version: 1,
      starts_at: ["2026-12-15T16:00:00Z", "2026-12-16T17:00:00Z"],
    });
  } else {
    await expect(dialog.getByText("Подробнее: предложить время на выбор")).toHaveCount(0);
    expect(calls.filter((item) => item.path.endsWith("/time-options"))).toEqual([]);
  }
  expect(unexpected).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("series-options.png"), fullPage: true });
});
