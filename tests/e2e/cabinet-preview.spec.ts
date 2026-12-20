import {
  studentNextStep,
  studentTimetable,
  studentPractice,
  studentLibrary,
  assignmentShelf,
  legacyBooking,
  selfBookingEnabled,
  personalBlocksTitle,
  reveal,
} from "./navigation";
import { expect, test } from "@playwright/test";

const origin = `http://127.0.0.1:${process.env.TUTORFLOW_E2E_PREVIEW_PORT ?? "4175"}`;

test("прежние главные и журнал используют рабочие данные и сохраняют дополнительные действия @BR-003", async ({
  page,
}, testInfo) => {
  await page.goto(`${origin}/teacher`);
  await expect(page.getByRole("link", { name: /^Проверка/ })).toHaveText("Проверка");
  for (const title of ["Ближайшие занятия", "Требует внимания", "Нагрузка недели"]) {
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  await page
    .getByRole("button", { name: /^Открыть урок: Александр Иванов/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(`${origin}/teacher/students`);
  await expect(page.getByText("Журнал", { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  const student = page.getByRole("button", {
    name: "Открыть карточку: Александр Иванов",
    exact: true,
  });
  await student.click();
  const profile = page.getByRole("dialog", { name: "Александр Иванов", exact: true });
  await expect(profile).toBeVisible();
  const bounds = await profile.boundingBox();
  expect(bounds!.width).toBeGreaterThan(page.viewportSize()!.width * 0.9);
  for (const name of ["Обзор", "Уроки", "Задания", "Материалы", "Оплаты", "Заметки"]) {
    await expect(profile.getByRole("tab", { name, exact: true })).toBeVisible();
  }
  await profile.screenshot({ path: testInfo.outputPath("student-profile-desktop.png") });
  await profile.getByRole("tab", { name: "Заметки", exact: true }).click();
  await profile.getByLabel("Заметка", { exact: false }).fill("Сохранено из карточки ученика");
  await profile.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(profile.getByRole("button", { name: "Сохранить", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(profile).toHaveCount(0);
  await expect(student).toBeFocused();
  await student.click();
  await profile.getByRole("tab", { name: "Заметки", exact: true }).click();
  await expect(profile.getByLabel("Заметка", { exact: false })).toHaveValue(
    "Сохранено из карточки ученика",
  );
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await student.click();
  await expect(profile).toBeVisible();
  await profile.getByRole("tab", { name: "Заметки", exact: true }).click();
  await expect(profile.getByLabel("Заметка", { exact: false })).toBeVisible();
  const mobileBounds = await profile.boundingBox();
  expect(mobileBounds!.x).toBe(0);
  expect(mobileBounds!.width).toBe(390);
  await profile.screenshot({ path: testInfo.outputPath("student-profile-mobile.png") });
  await profile.getByRole("button", { name: "Закрыть карточку", exact: true }).click();
  await expect(student).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${origin}/student`);
  await expect(page.getByRole("heading", { name: /^Привет,/ })).toBeVisible();
  if (studentNextStep) {
    const mascot = page.getByRole("button", { name: "Подбросить звёздочку" });
    await expect(mascot.locator('img[src="/student-main/fennec-star.webp"]')).toBeVisible();
    await mascot.click();
    await expect(page.getByRole("heading", { name: "Ближайшие уроки" })).toBeVisible();
    await page.getByRole("link", { name: "Все задания", exact: true }).click();
    await expect(page).toHaveURL(/\/student\/tasks$/);
  } else await expect(page.locator('img[src="/student-main/planner.webp"]')).toBeVisible();
  await page.goto(`${origin}/student/trainer`);
  await expect(page.locator('img[src="/student-trainer/target.webp"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Начать тренировку", exact: true })).toBeDisabled();
});

// Проверка интерфейса на HTTP-фикстурах; права и бизнес-правила проверяет настоящий backend.
test("локальный просмотр сохраняет профиль и карточку через рабочий API-клиент @BR-002 @BR-003", async ({
  page,
}) => {
  await page.goto(`${origin}/teacher/settings`);
  await page.getByRole("button", { name: "Настроить профиль", exact: true }).click();
  await page.getByLabel("Отображаемое имя").fill("Имя в просмотре");
  await page.getByRole("button", { name: "Сохранить профиль", exact: true }).click();
  await expect(page.getByText("Профиль сохранён.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Имя в просмотре", exact: true })).toBeVisible();
  await page.goto(`${origin}/teacher/students`);
  await page.getByRole("button", { name: "Добавить ученика", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Добавить ученика", exact: true });
  await dialog.getByRole("textbox", { name: "Имя", exact: true }).fill("Новый ученик в просмотре");
  if (!legacyBooking)
    await dialog.getByRole("textbox", { name: "Личная заметка" }).fill("Повторить дроби");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Новый ученик в просмотре", exact: true }),
  ).toBeVisible();
  if (!legacyBooking)
    await expect(
      page.getByRole("dialog").getByText("Повторить дроби", { exact: true }),
    ).toBeVisible();
  await page.goto(`${origin}/teacher/students`);
  await expect(page.getByText("Новый ученик в просмотре", { exact: true }).first()).toBeVisible();
});

test("три рабочих кабинета доступны на узком экране; ошибка восстанавливается повтором @BR-003", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, title] of [
    ["/teacher/settings", "Настройки профиля"],
    ["/student", /^Привет,/],
    ["/parent", "Кабинет родителя"],
  ]) {
    await page.goto(origin + path);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const menuButton = page.getByRole("button", { name: "Открыть меню", exact: true });
    await menuButton.click();
    await expect(page.getByRole("navigation", { name: "Меню", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menuButton).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  const previewTools = page.getByText(
    assignmentShelf ? "Просмотр тестовых данных" : "Просмотр · тестовые данные",
    { exact: true },
  );
  await previewTools.click();
  await page.getByLabel("Состояние", { exact: true }).selectOption("error");
  await page.getByRole("button", { name: "Применить и сбросить данные" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await previewTools.click();
  await page.getByRole("button", { name: "Восстановить API для повтора загрузки" }).click();
  await expect(
    page.getByRole("button", { name: "Восстановить API для повтора загрузки" }),
  ).toHaveCount(0);
  await previewTools.click();
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Кабинет родителя", exact: true })).toBeVisible();
  await expect(page.getByText("Александр Иванов", { exact: true }).first()).toBeVisible();
});

test("несколько учеников без группы и личная занятость в календаре @BR-028 @BR-004", async ({
  page,
}, testInfo) => {
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/teacher/schedule?view=week&date=${date}`);
  await expect(page.getByRole("heading", { name: "Расписание", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Урок", exact: true }).first().click();
  const form = page.getByRole("dialog", { name: "Новый урок", exact: true });
  await form.getByRole("combobox", { name: "Ученик", exact: true }).click();
  await page.getByRole("option", { name: "Александр Иванов", exact: true }).click();
  await form.getByLabel("Стоимость урока, ₽", { exact: false }).fill("2000");
  await form.getByText(/^(Добавить ученика|Подробнее: дополнительные участники)$/).click();
  await form.getByRole("checkbox", { name: "Мария Смирнова", exact: true }).check();
  await form.getByLabel("Стоимость для Мария Смирнова, ₽", { exact: false }).fill("1500");
  await form.getByLabel("Дата", { exact: true }).fill(date);
  await form.getByLabel("Время", { exact: true }).fill("14:00");
  let release: (() => void) | null = null;
  await page.route("**/api/v1/lessons", async (route) => {
    if (route.request().method() === "POST")
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    await route.continue();
  });
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/lessons" &&
      response.request().method() === "POST",
  );
  await form.getByRole("button", { name: "Поставить урок", exact: true }).click();
  await expect.poll(() => Boolean(release)).toBe(true);
  await expect(form.getByRole("button", { name: "Поставить урок", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(form).toBeVisible();
  release!();
  const response = await saved;
  expect(response.status()).toBe(201);
  const input = response.request().postDataJSON();
  expect(input.group_id).toBeUndefined();
  expect(input.participants.map((person) => person.price.amount)).toEqual(["2000.00", "1500.00"]);
  expect(new Set(input.participants.map((person) => person.card_id)).size).toBe(2);
  await expect(form).toHaveCount(0);
  await expect(page.getByText("Несколько учеников", { exact: true })).toBeVisible();
  await page.getByText(personalBlocksTitle, { exact: true }).click();
  const blocks = page.getByRole("region", { name: "Личные блоки календаря", exact: true });
  await blocks.getByLabel("Дата и время", { exact: true }).fill(`${date}T08:30`);
  await blocks.getByLabel("Длительность в минутах", { exact: true }).fill("60");
  await blocks.getByRole("button", { name: "Добавить личный блок", exact: true }).click();
  await expect(blocks.getByText("Личный блок добавлен.", { exact: true })).toBeVisible();
  if (!selfBookingEnabled) await page.keyboard.press("Escape");
  const busy = page.getByRole("note", {
    name: new RegExp(`Личная занятость: ${date}, 08:30–09:30`),
  });
  await expect(busy).toBeVisible();
  await expect(page.getByText("08:00", { exact: true })).toBeVisible();
  await busy.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("schedule-busy-week.png") });
  await page.goto(`${origin}/teacher/schedule?view=month&date=${date}`);
  await expect(page.getByRole("button", { name: /личная занятость: 1/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/teacher/schedule?view=day&date=${date}`);
  await expect(page.getByRole("region", { name: "Личная занятость", exact: true })).toContainText(
    "08:30–09:30",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const role of ["teacher", "student", "parent"]) {
  test(`Расписание · ${role} · доступ к записи только в специальной сборке @BR-065`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (
        path.startsWith("/api/v1/") &&
        /\/(?:availability|available-slots|bookings|time-options)(?:\/|$)/.test(path)
      )
        requests.push(path);
    });
    if (role === "teacher" && !legacyBooking) {
      await page.goto(origin + "/teacher");
      await expect(page.getByRole("link", { name: /Уроков сегодня/ })).toBeVisible();
      await expect(page.getByRole("link", { name: /Доступные часы|Свободных окон/ })).toHaveCount(
        0,
      );
      expect(requests).toEqual([]);
    }
    await page.goto(
      origin + "/" + role + "/schedule" + (role === "teacher" ? "#teacher-availability" : ""),
    );
    await expect(
      page.getByRole("heading", { name: "Расписание", exact: true }).first(),
    ).toBeVisible();
    if (role === "teacher") {
      await reveal(page, personalBlocksTitle, page.getByLabel("Дата и время", { exact: true }));
      await expect(page.getByLabel("Дата и время", { exact: true })).toBeVisible();
    } else {
      await expect(page.getByText("Подготовка к ЕГЭ", { exact: true }).first()).toBeVisible();
    }
    if (!selfBookingEnabled) {
      await expect(
        page.getByText(/Запись и удобные часы|Свободное время и запись|Опубликовать время/),
      ).toHaveCount(0);
      expect(requests).toEqual([]);
    }
  });
}

test("проверка ЕГЭ и ручного ответа, автосохранение, публикация и исправление @BR-117 @BR-140 @BR-143 @BR-144", async ({
  page,
}, testInfo) => {
  test.setTimeout(65000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const client = page.request;
  const api = origin + "/api/v1";
  const headers = {
    "x-csrf-token": (await (await client.get(api + "/auth/csrf")).json()).csrf_token,
  };
  async function send(path: string, data: object, method = "POST") {
    const response = await client.fetch(api + path, { method, headers, data });
    expect(response.ok(), path + " " + response.status()).toBeTruthy();
    return response.json();
  }
  const cards = await (await client.get(api + "/students/cards")).json();
  const card = cards.items.find((c: { account_id: string | null }) => c.account_id).id;
  const items = [
    {
      question: {
        answer_type: "short",
        text: "Запишите половину трёх.",
        points: 1,
        answer_key: "1,5\nполтора",
        options: [],
        correct_indices: [],
        file_ids: [],
        links: [],
      },
    },
    {
      question: {
        answer_type: "free",
        text: "Объясните ход решения.",
        points: 2,
        options: [],
        correct_indices: [],
        file_ids: [],
        links: [],
      },
    },
  ];
  async function submit(title: string, autoOnly = false) {
    const exam = await send("/assignment-tests", {
      title,
      items: autoOnly ? items.slice(0, 1) : items,
    });
    const batch = await send("/works", {
      card_ids: [card],
      title,
      items: [{ test_id: exam.id, test_version: exam.content_version }],
    });
    const path = "/me/teachers/" + card + "/works/" + batch.works[0].id;
    const attempt = path + "/items/" + batch.item_ids[0] + "/test-attempt";
    let state = await send(attempt, {});
    for (const [i, q] of exam.items.entries()) {
      state = await send(
        attempt + "/answers/" + q.id,
        { revision: state.revision, answer: i === 0 ? "1.5" : "Делим три на два." },
        "PUT",
      );
    }
    await send(attempt + "/submit", { revision: state.revision });
    return path;
  }
  const path = await submit("Краткий ответ и решение");
  await submit("Десятичные дроби", true);
  const read = async () => (await (await client.get(api + path)).json()).items[0].result;
  await page.goto(origin + "/teacher/review");
  await page.addStyleTag({ content: ".cabinet-preview-tools { display: none !important; }" });
  const review = page.getByRole("link", { name: /Краткий ответ и решение/ });
  await expect(review).toBeVisible();
  const legacy = await page.getByRole("tab", { name: "Все сданные", exact: true }).isVisible();
  if (legacy) {
    await review.click();
    await expect(page.getByRole("button", { name: "Сохранить проверку" })).toBeVisible();
    return;
  }
  await expect(page.getByRole("tab", { name: "К публикации: 1" })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Ученик или работа" });
  await search.fill("несуществующая работа");
  await expect(page.getByText("Ничего не найдено")).toBeVisible();
  await search.fill("решение");
  await expect(review).toBeVisible();
  await page.getByRole("heading", { name: "Проверка", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("queue.png"), fullPage: true });
  await review.click();
  await expect(page.getByRole("heading", { name: "Задание 2", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Вопрос 1, 1 из 1" })).toBeVisible();
  await page.getByRole("button", { name: "Поставить 1 из 2" }).click();
  await page.getByText("Быстрые комментарии", { exact: true }).click();
  await page.getByLabel("Новый шаблон").fill("Допиши проверку.");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await page.getByRole("button", { name: "Допиши проверку.", exact: true }).click();
  await page.getByText("Быстрые комментарии", { exact: true }).click();
  await expect(page.getByLabel("Комментарий к ответу")).toHaveValue("Допиши проверку.");
  await page.getByLabel("Комментарий ученику").fill("Хорошая работа!");
  await expect(page.getByText("Сохранено", { exact: true })).toBeVisible();
  expect(await read()).toBeNull();
  await page.getByRole("heading", { name: "Задание 2", exact: true }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("editor.png"), fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("button", { name: "Посмотреть итог" })).toBeVisible();
  expect(await page.locator("body").evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(
    true,
  );
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("mobile.png"), fullPage: true });
  await page.getByRole("button", { name: "Посмотреть итог" }).click();
  await expect(page.getByText("Допиши проверку.")).toBeVisible();
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Результат опубликован" })).toBeVisible();
  expect(await read()).toMatchObject({ points: 2, maximum_points: 3, comment: "Хорошая работа!" });
  await page.getByRole("button", { name: "Посмотреть результат" }).click();
  await page.getByRole("button", { name: "Исправить оценку" }).click();
  await page.getByRole("button", { name: "Поставить 2 из 2" }).click();
  await expect(page.getByText("Сохранено", { exact: true })).toBeVisible();
  expect((await read()).points).toBe(2);
  await page.getByRole("button", { name: "Посмотреть итог" }).click();
  await page.getByRole("button", { name: "Опубликовать исправление" }).click();
  await page.getByRole("button", { name: "Следующая работа" }).click();
  await expect(page.getByText("Десятичные дроби", { exact: true })).toBeVisible();
  expect((await read()).points).toBe(3);
  await page.getByRole("link", { name: "К списку работ" }).click();
  await page.getByRole("tab", { name: "Опубликовано: 1" }).click();
  await expect(review).toBeVisible();
  // Скан проверяется вручную даже для задания с ключом.
  const scan = await send("/assignment-tests", {
    title: "Работа на бумаге",
    items: items.slice(0, 1),
  });
  const paper = await send("/works", {
    card_ids: [card],
    title: scan.title,
    items: [{ test_id: scan.id, paper: true }],
  });
  const image = await page.getByRole("heading", { name: "Проверка", exact: true }).screenshot();
  await send("/paper-submissions", {
    paper_version: scan.content_version,
    card_id: card,
    work_id: paper.works[0].id,
    item_id: paper.item_ids[0],
    pages: ["data:image/png;base64," + image.toString("base64")],
  });
  await page.goto(origin + "/teacher/review");
  await page.getByRole("link", { name: /Работа на бумаге/ }).click();
  await page.getByText("Увеличить", { exact: false }).first().click();
  await expect(page.getByRole("img", { name: "Оригинал 1" })).toBeVisible();
  await expect(page.getByText("Нужна оценка", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Поставить 0 из 1" }).click();
  await page.getByRole("link", { name: "К списку работ" }).click();
  await page.getByRole("tab", { name: "К публикации: 2" }).click();
  await expect(page.getByRole("link", { name: /Работа на бумаге/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("финансы по месяцам и частичная оплата при завершении @BR-061", async ({ page }, testInfo) => {
  const now = new Date();
  const local = new Date(now.valueOf() + 7 * 3600000);
  const month = (shift: number) =>
    new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + shift, 1))
      .toISOString()
      .slice(0, 7);
  const values = [18200, 26300, 36100, 25800, 30200, 33975];
  const months = values.map((amount, index) => ({
    month: month(index - 5),
    received: String(amount),
    lessons: index + 8,
    payments: 6,
  }));
  const students = [
    "Анна Смирнова",
    "Артём Волков",
    "Лиза Морозова",
    "Полина Ким",
    "Михаил Орлов",
    "Илья Попов",
  ];
  await page.route("**/lesson-payment-months", (route) => route.fulfill({ json: months }));
  await page.route("**/lesson-payment-history?*", (route) => {
    const period = new URL(route.request().url()).searchParams.get("from")?.slice(0, 7);
    const sum = months.find((item) => item.month === period)?.received;
    const items = sum
      ? students.map((name, i) => ({
          participant_name: name,
          card_id: String(i),
          lesson_id: String(i),
          id: String(i),
          received: {
            amount: String(Number(sum) * [0.3, 0.22, 0.19, 0.16, 0.08, 0.05][i]),
            currency: "RUB",
          },
          received_on: period + "-01",
          starts_at: period + "-01T10:00:00Z",
          revision: 1,
          lesson_title: "Математика",
        }))
      : [];
    return route.fulfill({ json: { items, next_after: null } });
  });
  let paid = false;
  await page.route("**/lessons/first/payments/1/entries/*", async (route) => {
    const req = route.request();
    if (req.method() === "DELETE") {
      paid = false;
      await route.fulfill({ status: 204 });
      return;
    }
    const { amount, expected_balance, received_on } = req.postDataJSON();
    expect(amount).toBe("1200");
    expect(expected_balance).toBe("1200");
    paid = true;
    await route.fulfill({
      json: {
        lesson_id: "first",
        card_id: "1",
        id: "entry",
        participant_name: "Ева Ларина",
        starts_at: now.toISOString(),
        received: { amount, currency: "RUB" },
        received_on,
        revision: 1,
      },
    });
  });
  await page.route("**/lesson-receivables?*", (route) =>
    route.fulfill({
      json: {
        items: paid
          ? []
          : [
              {
                lesson_id: "first",
                card_id: "1",
                participant_name: "Ева Ларина",
                starts_at: now.toISOString(),
                balance: "1200",
                charged: "1900",
                received: "700",
                lesson_title: "Алгебра",
              },
            ],
        next_after: null,
      },
    }),
  );
  await page.goto(origin + "/teacher/finance");
  // До объединения frontend #40 в main нет графика и формы итогов с оплатой.
  if (!assignmentShelf) {
    await expect(page.getByRole("region", { name: "Ожидают оплаты" })).toContainText("Ева Ларина");
    const history = page.getByRole("region", { name: "История поступлений" });
    await history.getByLabel("Месяц поступлений").fill(month(-1));
    await expect(history.getByRole("listitem")).toHaveCount(students.length);
    await expect(history).toContainText("Анна Смирнова");
    return;
  }
  const chart = page.getByRole("group", { name: "Выберите месяц" });
  await expect(chart.getByRole("button")).toHaveCount(6);
  await expect(page.getByText("12,5%", { exact: false })).toBeVisible();
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 970 });
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBeTruthy();
    await page.screenshot({
      path: testInfo.outputPath("finance-" + width + ".png"),
      fullPage: true,
    });
  }
  await page.getByRole("button", { name: "Оплачено", exact: true }).click();
  await expect(page.getByText("Все проведённые занятия оплачены.")).toBeVisible();
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(page.getByRole("button", { name: "Оплачено", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Год", exact: true }).click();
  await expect(chart.getByRole("button")).toHaveCount(12);
  await page.getByRole("button", { name: "Всё время", exact: true }).click();
  await expect(chart.getByRole("button")).toHaveCount(6);
  const previous = chart.getByRole("button").nth(4);
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(previous).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "История оплат" }).click();
  await expect(page.getByLabel("Месяц оплаты")).toHaveValue(month(-1));
  await page.getByRole("button", { name: "Подвести итог" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Частично" }).click();
  await dialog.getByLabel("Получено, ₽").fill("1500");
  await expect(dialog.getByText(/Останется к оплате 400/)).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath("finance-lesson.png") });
  const sent = page.waitForRequest(
    (req) => req.url().endsWith("/completion") && req.method() === "POST",
  );
  await dialog.getByRole("button", { name: "Сохранить результат" }).click();
  expect((await sent).postDataJSON().payments).toEqual([
    expect.objectContaining({ amount: "1500.00" }),
  ]);
  await expect(dialog).toBeHidden();
});

test("разделитель шапки продолжает границу меню во всех разделах @BR-003", async ({
  page,
}, testInfo) => {
  test.setTimeout(240000);
  const paths = [
    "/teacher/finance",
    "/teacher",
    "/teacher/schedule",
    "/teacher/students",
    "/teacher/groups",
    "/teacher/tasks",
    "/teacher/tasks/bank",
    "/teacher/tasks/mine",
    "/teacher/tasks/tests",
    "/teacher/tasks/works",
    ...(assignmentShelf ? ["/teacher/tasks/tests?new=1", "/teacher/tasks/mine?materials=1"] : []),
    "/teacher/review",
    "/teacher/settings",
    "/teacher/notifications",
    "/student",
    "/student/schedule",
    "/student/tasks",
    "/student/materials",
    "/student/trainer",
    "/student/exam",
    "/student/progress",
    "/student/notifications",
    "/parent",
    "/parent/schedule",
    "/parent/notifications",
  ];
  const switcher = page.getByRole("button", { name: "Кабинеты и сайт", exact: true });
  for (const path of paths) {
    await page.setViewportSize({ width: 1440, height: 820 });
    await page.goto(origin + path);
    await expect(switcher).toBeVisible();
    await expect(page.getByRole("main")).not.toHaveText("Загрузка…");
    if (assignmentShelf && path.startsWith("/teacher")) {
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
      await expect(main, path).not.toContainText(/[·•]/);
    }
    for (const width of [1440, 1280, 1279, 1024, 1023, 821, 820, 390]) {
      await page.setViewportSize({ width, height: 820 });
      if (assignmentShelf) {
        const background = await page.locator("main#cabinet-main").evaluate((main) => {
          const workspace = main.parentElement!;
          const app = getComputedStyle(workspace.parentElement!);
          const wave = getComputedStyle(workspace, "::before");
          return {
            color: app.backgroundColor,
            image: app.backgroundImage,
            wave: wave.backgroundImage,
            opacity: wave.opacity,
          };
        });
        if (
          path.startsWith("/teacher") ||
          (studentNextStep && path === "/student") ||
          (studentTimetable && path === "/student/schedule") ||
          (studentPractice && path === "/student/tasks") ||
          (studentLibrary && path === "/student/materials")
        )
          expect(background, path).toMatchObject({
            color: "rgb(248, 249, 253)",
            image: expect.stringContaining("radial-gradient"),
            wave: expect.stringContaining("/cabinet/dashboard/header-wave.svg"),
            opacity: "0.29",
          });
        else expect(background.wave).not.toContain("header-wave.svg");
      }
      const desktop = width > 820;
      await expect(page.locator("aside#cabinet-menu")).toHaveCount(desktop ? 1 : 0);
      // В предыдущей шапке ширина логотипа и меню ещё не связаны.
      if (!assignmentShelf) {
        await expect(switcher).toBeInViewport();
        await expect(page.getByRole("main")).toBeVisible();
        continue;
      }
      const geometry = () =>
        switcher.evaluate((button) => {
          const left = button.parentElement!;
          const side = document.querySelector("aside#cabinet-menu");
          const a = left.getBoundingClientRect();
          const b = side?.getBoundingClientRect();
          return {
            border: getComputedStyle(left).borderRightWidth,
            offset: b ? a.right - b.right : null,
            seam: b ? a.bottom - b.top : null,
            inside: button.getBoundingClientRect().right <= a.right,
          };
        });
      if (path === "/teacher/finance" && [1440, 1024, 390].includes(width))
        await page.screenshot({
          path: testInfo.outputPath(`header-${width}.png`),
          clip: { x: 0, y: 0, width: Math.min(width, 470), height: 190 },
        });
      await expect.poll(geometry, `${path} · ${width}px`).toEqual({
        border: desktop ? "1px" : "0px",
        offset: desktop ? 0 : null,
        seam: desktop ? 0 : null,
        inside: true,
      });
    }
  }
});
test("вкладки заданий, подбор ЕГЭ и ключ черновика @BR-110 @BR-117", async ({ page }) => {
  test.skip(!assignmentShelf, "На предыдущем клиенте другая навигация");
  test.setTimeout(80000);
  await page.route("**/assignment-exams/russian?*", (route) =>
    route.fulfill({
      json: {
        items: [{ code: "AF0012", text: "Выберите слово.\nПробный вопрос." }],
        next_page: null,
      },
    }),
  );
  await page.goto(origin + "/teacher/tasks");
  await page.addStyleTag({ content: ".cabinet-preview-tools {display:none!important}" });
  await expect(page.getByRole("heading", { name: "Последние работы" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Работа или ученик" }).fill("Отсутствующая работа");
  await expect(page.getByText("Совпадений нет")).toBeVisible();
  await page.getByRole("link", { name: "Создать", exact: true }).click();
  await page.getByRole("button", { name: /Из банка/ }).click();
  await page.getByRole("button", { name: "Номер 5 Паронимы" }).click();
  await expect(page.getByRole("heading", { name: "№ 5 Паронимы", exact: true })).toBeVisible();
  const result = page.getByRole("article").filter({ hasText: "AF0012" });
  await result.getByRole("button", { name: "Ответ", exact: true }).click();
  await result.getByRole("button", { name: "Добавить в черновик" }).click();
  await result.getByLabel("Ключ для автопроверки").fill("Пример");
  await expect(
    page.getByLabel("Состав черновика").getByText("Сохранено", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await page.getByRole("tab", { name: "Черновики" }).click();
  await page.reload();
  await page.addStyleTag({ content: ".cabinet-preview-tools {display:none!important}" });
  const search = page.getByRole("searchbox", { name: "Поиск по названию" });
  await search.fill("Практика");
  await page
    .getByRole("button", { name: /Практика ЕГЭ.*Продолжить/ })
    .first()
    .click();
  await expect(page.getByRole("region", { name: "Черновик задания" })).toBeVisible();
  await page.getByRole("tab", { name: "Банк" }).click();
  await page.getByRole("button", { name: "Номер 5 Паронимы" }).click();
  await result.getByRole("button", { name: "Ответ", exact: true }).click();
  await expect(result.getByLabel("Ключ для автопроверки")).toHaveValue("Пример");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
