import { studentNextStep } from "../navigation";
import { expect, test, type Page } from "@playwright/test";

// Проверяется рабочая сборка: HTTP-фикстуры существуют только внутри теста.
async function accountApi(
  page: Page,
  roles = ["teacher", "student", "adult"],
  outage: { active: boolean } | null = null,
) {
  const unexpected = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (route.request().method() === "GET") {
      if (path === "/me") return reply({ roles });
      if (path === "/me/profile")
        return reply({ display_name: "Анна Репетитор", timezone: "Europe/Moscow" });
      if (path === "/me/teaching-settings")
        return reply({ default_price: null, duration_minutes: 60 });
      if (["/me/teachers", "/me/students", "/students/cards"].includes(path)) {
        if (outage?.active) {
          return reply({ code: "unavailable" }, 503);
        }
        return reply({ items: [], next_after: null });
      }
    }
    unexpected.push(route.request().method() + " " + path);
    return reply({ code: "unexpected_test_request" }, 500);
  });
  return unexpected;
}

test.describe("Issue #192 — общая оболочка рабочей сборки", () => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`реальные маршруты трёх кабинетов без переполнения на ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const unexpected = await accountApi(page);
      for (const [path, title] of [
        ["/teacher/settings", "Настройки профиля"],
        ["/student", /^Привет,/],
        ["/parent", "Кабинет родителя"],
      ]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
        {
          const switcher = page.getByRole("button", { name: "Кабинеты и сайт", exact: true });
          await expect(switcher).toBeVisible();
          expect(
            await switcher.evaluate((node) => node.getBoundingClientRect().width),
          ).toBeGreaterThanOrEqual(40);
        }
        await expect(page.getByRole("main")).toHaveCount(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
      }
      expect(unexpected).toEqual([]);
    });
  }

  test("мобильное меню: клавиатура, focus trap, Esc и переход", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const unexpected = await accountApi(page);
    await page.goto("/teacher/settings");
    const trigger = page.getByRole("button", { name: "Открыть меню", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("dialog", { name: "Меню", exact: true });
    await expect(menu).toBeVisible();
    await menu.getByRole("link").last().focus();
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("button", { name: "Закрыть меню", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await menu.getByRole("link", { name: "Ученики", exact: true }).click();
    await expect(menu).not.toBeVisible();
    await expect(page).toHaveURL(/\/teacher\/students$/);
    expect(unexpected).toEqual([]);
  });

  test("отказ API, повтор загрузки и роли из ответа сервера", async ({ page }) => {
    const outage = { active: true };
    const unexpected = await accountApi(page, ["student"], outage);
    await page.goto("/student");
    await expect(page.getByRole("alert")).toContainText("Не удалось загрузить подключения");
    outage.active = false;
    await page.getByRole("button", { name: "Повторить", exact: true }).click();
    await expect(page.getByText(/Карточек пока нет/)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "Кабинеты и сайт", exact: true }).click();
    await expect(
      page.getByRole("menuitem", { name: "Кабинет репетитора", exact: true }),
    ).toHaveCount(0);
    expect(unexpected).toEqual([]);
  });
});

test("Главная ученика показывает сохранённые ответы, сдачу, разбор и вход на урок @BR-123 @BR-143", async ({
  page,
}, testInfo) => {
  test.skip(!studentNextStep, "До обновления главной ученика");
  const start = Date.parse("2026-12-16T12:00:00Z");
  await page.clock.setFixedTime(new Date(start));
  const stamp = (minutes: number) => new Date(start + minutes * 60_000).toISOString();
  const base = {
    card_id: "teacher",
    lesson_id: "lesson",
    created_at: stamp(-100),
    opens_at: stamp(-50),
    allow_late: false,
    cancelled_at: null,
    archived: false,
    content_visible: true,
  };
  const score = {
    points: 8,
    maximum_points: 10,
    published_at: stamp(-20),
    comment: "Повтори ударения в словах «звонит» и «красивее».",
    title: "Ударения",
    item_id: "r",
  };
  const questions = Array.from({ length: 8 }, (_, i) => ({
    id: "q" + i,
    text: "Вопрос " + (i + 1),
    answer_type: "short",
    links: [],
    options: [],
    file_ids: [],
  }));
  const attempt = {
    revision: 1,
    question_order: questions.map((q) => q.id),
    expires_at: null,
    answers: Object.fromEntries(questions.slice(0, 6).map((q) => [q.id, "Ответ"])),
    submitted_at: null as string | null,
  };
  let fail = true;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(7);
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    const list = (items: unknown[]) => send({ items, next_after: null });
    if (path === "/me") return send({ roles: ["student"], id: "learner" });
    if (path === "/me/profile") return send({ display_name: "Аня", timezone: "Europe/Moscow" });
    if (path === "/auth/csrf") return send({ csrf_token: "synthetic-csrf" });
    if (path === "/me/teachers")
      return list([
        { card_id: "teacher", teacher_name: "Ирина Олеговна", archived: false },
        { card_id: "math", teacher_name: "Алексей Андреевич", archived: false },
      ]);
    if (path === "/me/teachers/math/works") return list([]);
    if (path.endsWith("/lessons")) {
      const math = path.includes("/math/");
      return list([
        {
          id: math ? "second" : "lesson",
          card_id: math ? "math" : "teacher",
          starts_at: stamp(math ? 2940 : 150),
          duration_minutes: 60,
          subject: math ? "Математика" : "Русский язык",
          meeting_url: "https://example.org/lesson",
          outcome: "unrecorded",
          confirmation: { state: "accepted" },
          cancelled: false,
          participation_cancelled: false,
        },
      ]);
    }
    const submitted = !!attempt.submitted_at;
    const task = {
      ...base,
      id: "active",
      title: "№ 5 Паронимы",
      due_at: stamp(120),
      next_test: submitted ? null : { item_id: "t", started: true, answered: 6, total: 8 },
      tests_submitted: submitted ? 1 : 0,
    };
    const graded = {
      ...base,
      id: "graded",
      title: "Ударения",
      tests_submitted: 1,
      tests_published: 1,
      latest_result: score,
      next_test: null,
    };
    if (path.endsWith("/works"))
      return list([
        task,
        graded,
        ...(submitted
          ? []
          : [
              {
                ...base,
                id: "mathwork",
                title: "Квадратные уравнения",
                card_id: "teacher",
                lesson_id: null,
                due_at: stamp(1620),
                next_test: { started: false, answered: 0, total: 3, item_id: "m" },
              },
              {
                ...base,
                id: "pending",
                title: "Древняя Русь",
                lesson_id: null,
                tests_submitted: 1,
                next_test: null,
              },
            ]),
      ]);
    if (path.endsWith("/submit")) {
      if (fail) {
        fail = false;
        return send({ code: "unavailable" }, 503);
      }
      attempt.submitted_at = stamp(1);
      return send(attempt);
    }
    if (path.endsWith("/works/active") || path.endsWith("/works/graded")) {
      const result = path.endsWith("/graded");
      const work = result ? graded : task;
      return send({
        ...work,
        files: [],
        items: [
          {
            id: result ? "r" : "t",
            test: { title: work.title, time_limit_seconds: null, items: questions },
            attempt: result ? { ...attempt, submitted_at: stamp(-40) } : attempt,
            result: result ? { ...score, keys: {}, question_points: {} } : null,
          },
        ],
      });
    }
    return send({ code: "unexpected" }, 500);
  });
  await page.goto("/student");
  const mascot = page.getByRole("button", { name: "Подбросить звёздочку" });
  await expect(page.getByText("Решено 6 из 8")).toBeVisible();
  await expect(page.getByText("Сдать сегодня до 17:00")).toBeVisible();
  await expect(page.getByRole("link", { name: "Войти на урок" })).toHaveCount(0);
  await mascot.focus();
  await page.keyboard.press("Enter");
  await expect(mascot).toBeFocused();
  await page.keyboard.press("Tab");
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("link", { name: "Задания", exact: true })).toContainText("2");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mascot.click();
  for (const width of [1440, 390, 320, 768, 1024]) {
    await page.setViewportSize({ width, height: 930 });
    await expect(page.getByRole("link", { name: "Продолжить", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width === 1440 || width === 390)
      await page.screenshot({
        path: testInfo.outputPath("student-next-" + width + ".png"),
        fullPage: true,
      });
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("link", { name: "Продолжить", exact: true }).click();
  await expect(page.getByLabel("Ответ на вопрос 1", { exact: true })).toHaveValue("Ответ");
  await page.getByRole("button", { name: "Сдать тест", exact: true }).click();
  const confirm = page.getByRole("button", { name: "Подтвердить сдачу" });
  await confirm.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Тест сдан!", { exact: true })).toHaveCount(0);
  await confirm.click();
  await expect(page.getByText("Тест сдан!", { exact: true })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "На главную", exact: true }).click();
  await expect(page.getByRole("link", { name: "Задания", exact: true })).not.toContainText("2");
  await page.getByRole("link", { name: "Разобрать ошибки" }).click();
  await expect(page.getByText("Результат: 8 из 10")).toBeVisible();
  await page.clock.setFixedTime(new Date(stamp(145)));
  await page.goto("/student");
  await expect(page.getByRole("link", { name: "Войти на урок" })).toHaveAttribute(
    "href",
    "https://example.org/lesson",
  );
});
