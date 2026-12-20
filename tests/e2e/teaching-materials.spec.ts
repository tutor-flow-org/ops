import { readFileSync } from "node:fs";
import { register } from "./register";
import { assignmentShelf, reveal, studentPractice, studentLibrary } from "./navigation";
import { expect, test, type Page, type APIRequestContext } from "@playwright/test";

async function setupTeacher(page: Page, request: APIRequestContext) {
  const email = `materials-${Date.now()}@example.com`;
  await page.goto("/");
  await page.getByLabel("Почта", { exact: true }).fill(email);
  await page.getByRole("checkbox", { name: /Принимаю/ }).check();
  await page.getByRole("button", { name: "Получить код", exact: true }).click();
  let code = "";
  await expect
    .poll(async () => {
      const response = await request.get(
        `http://127.0.0.1:${process.env.TUTORFLOW_E2E_API_PORT ?? "8865"}/__e2e/code`,
        {
          params: { kind: "email", contact: email },
        },
      );
      if (!response.ok()) return "";
      code = ((await response.json()) as { code: string }).code;
      return code;
    })
    .toMatch(/^\d{8}$/);
  await page.getByRole("textbox", { name: "Цифра 1", exact: true }).fill(code);
  await page.getByLabel("Пароль", { exact: true }).fill("длинный пароль преподавателя");
  await page.getByRole("button", { name: "Создать аккаунт", exact: true }).click();
  await page.getByRole("button", { name: "Перейти в кабинет" }).click();
  await expect(page.getByRole("heading", { name: "Сегодня в работе" })).toBeVisible();
  await page.goto("/teacher/students");
  await page.getByRole("button", { name: "Добавить ученика", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя", { exact: true }).fill("Иван Тестов");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByText("Иван Тестов", { exact: true }).first()).toBeVisible();
}

test("преподаватель сохраняет материал, готовит тест и назначает работу без аккаунта ученика @BR-101 @BR-102 @BR-110 @BR-116 @BR-123 @BR-126", async ({
  page,
  request,
}) => {
  await setupTeacher(page, request);
  const dialog = page.getByRole("dialog");
  await page.goto(assignmentShelf ? "/teacher/tasks/mine?materials=1" : "/teacher/tasks/mine");
  const library = page.getByText("Мои материалы и коллекции", { exact: true });
  await reveal(
    page,
    "Мои материалы и коллекции",
    page.getByRole("button", { name: "Новый материал", exact: true }).first(),
  );
  const combined = assignmentShelf || (await library.isVisible());
  await page.getByRole("button", { name: "Новый материал", exact: true }).first().click();
  await page.getByPlaceholder("Например, Уравнения с одной переменной").fill("Материал E2E");
  await page.getByLabel("Условие задания", { exact: true }).fill("Решите уравнение 2x = 8");
  const material = page.getByRole("form", { name: "Новый учебный материал" });
  await material.locator('input[type="file"]').setInputFiles({
    name: "condition.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Условие"),
  });
  await page.getByRole("button", { name: "Сохранить материал" }).click();
  await expect(page.getByRole("heading", { name: "Материал E2E" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "condition.txt" }).click();
  expect((await download).suggestedFilename()).toBe("condition.txt");
  // В CI соседний frontend может быть как до, так и после объединения конструктора.
  if (assignmentShelf) {
    await page.getByRole("tab", { name: "Выдано" }).click();
    await page.getByRole("link", { name: "Создать", exact: true }).click();
    await page.getByRole("button", { name: /Вручную/ }).click();
  } else if (combined) {
    await page
      .getByRole("tab", { name: "Собрать", exact: true })
      .or(page.getByRole("button", { name: "Создать", exact: true }))
      .click();
  } else {
    await reveal(
      page,
      "Подробнее: тесты и выданные работы",
      page.getByRole("link", { name: "Интерактивные тесты", exact: true }),
    );
    await page.getByRole("link", { name: "Интерактивные тесты", exact: true }).click();
    await page.getByRole("button", { name: "Новый тест" }).click();
  }
  const editor = page.getByRole("region", {
    name: combined ? "Черновик задания" : "Редактор теста",
  });
  await editor.getByLabel("Название", { exact: true }).fill("Тест E2E");
  await editor.getByRole("button", { name: "Новый вопрос" }).click();
  await editor.getByLabel("Условие", { exact: true }).fill("Сколько будет 2 + 2?");
  await editor.getByLabel("Тип ответа").selectOption("single");
  await editor.getByLabel("Вариант 1", { exact: true }).fill("4");
  await editor.getByLabel("Вариант 2", { exact: true }).fill("5");
  await editor.getByLabel("Вариант 1 правильный").check();
  if (combined) {
    await editor.getByRole("button", { name: "Готово", exact: true }).click();
    await expect(editor.getByText("Сохранено", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "PDF", exact: true }).click();
    await expect(dialog.getByText("Сколько будет 2 + 2?", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
    await page.getByRole("tab", { name: /^(Мои задания|Черновики)$/ }).click();
  } else {
    await editor.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(editor.getByText("Тест сохранён и готов к назначению.")).toBeVisible();
    await editor.getByRole("button", { name: "Просмотр ученика" }).click();
    await expect(editor.getByText("Сколько будет 2 + 2?", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Закрыть", exact: true }).click();
  }
  if (assignmentShelf) await page.getByRole("link", { name: "Создать", exact: true }).click();
  await page.getByRole("link", { name: "Назначенные работы", exact: true }).click();
  const form = page.getByRole("form", { name: "Назначить работу" });
  await form.getByLabel("Материал или тест").selectOption({ label: "Материал E2E" });
  await form.getByRole("button", { name: "Добавить в работу" }).click();
  await form.getByLabel("Материал или тест").selectOption({ label: "Тест E2E" });
  await form.getByRole("button", { name: "Добавить в работу" }).click();
  await form.getByLabel("Иван Тестов", { exact: true }).check();
  await form.getByPlaceholder("Учебная работа").fill("Назначение E2E");
  await form.getByRole("button", { name: "Назначить", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Назначено: 1" })).toBeVisible();
  await page.getByRole("button", { name: "Открыть работу" }).click();
  const details = page.getByRole("region", { name: "Детали работы" });
  await expect(details.getByText("Решите уравнение 2x = 8")).toBeVisible();
  await expect(details.getByText("Сколько будет 2 + 2?")).toBeVisible();
});

test("Материалы без сдачи, поиск, избранное и скачивание @BR-109 @BR-123 @BR-131", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const api = JSON.parse(
    readFileSync(new URL("../../../backend/openapi.json", import.meta.url), "utf8"),
  );
  test.skip(
    !api.components.schemas.StudentMaterialSummary || !studentLibrary,
    "Нужны версии с библиотекой ученика",
  );
  await setupTeacher(page, request);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Пригласить ученика", exact: true })
    .click();
  const link = page.getByLabel("Ссылка для приглашения", { exact: true });
  await expect(link).toHaveValue(/\/invite#token=/);
  const invite = await link.inputValue();
  const title = "Словарь паронимов";
  await page.goto("/teacher/tasks/mine?materials=1");
  await page.getByRole("button", { name: "Новый материал", exact: true }).first().click();
  await page.getByPlaceholder("Например, Уравнения с одной переменной").fill(title);
  await page.getByLabel("Условие задания", { exact: true }).fill("Надеть пальто. Одеть ребёнка.");
  const pdf = await page.pdf({ pageRanges: "1" });
  await page
    .getByRole("form", { name: "Новый учебный материал" })
    .locator('input[type="file"]')
    .setInputFiles({
      name: "pairs.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    });
  await page.getByRole("button", { name: "Сохранить материал" }).click();
  await page.getByRole("link", { name: "Отправить ученику" }).click();
  const form = page.getByRole("form", { name: "Назначить работу" });
  await form.getByLabel("Предмет для папки").fill("Русский язык");
  await form.getByLabel("Иван Тестов", { exact: true }).check();
  await expect(form.getByLabel(/Срок сдачи/)).toHaveCount(0);
  await form.getByRole("button", { name: "Отправить материалы" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Материалы отправлены" })).toBeVisible();

  const learner = await browser.newPage({ baseURL });
  try {
    await learner.goto(invite);
    await register(learner, request, "lib-" + Date.now() + "@example.com", "Иван Тестов");
    await expect(learner).toHaveURL(/\/student$/);
    await learner.getByRole("link", { name: "Задания", exact: true }).click();
    await expect(learner.getByRole("heading", { name: "Задания", exact: true })).toBeVisible();
    await expect(learner.getByText(title)).toHaveCount(0);
    await learner.getByRole("link", { name: "Материалы", exact: true }).click();
    await learner.getByRole("button", { name: /Русский язык/ }).click();
    const row = learner.getByRole("link", { name: /Словарь паронимов/ });
    await expect(row).toContainText("Новое");
    const search = learner.getByRole("searchbox");
    await search.fill("геометрия");
    await expect(learner.getByText("Ничего не нашлось")).toBeVisible();
    await search.fill("ПАРОН");
    await learner.getByRole("button", { name: /В избранное/ }).click();
    await expect(learner.getByRole("button", { name: /Убрать из избранного/ })).toBeVisible();
    await row.click();
    await expect(learner.getByText("Надеть пальто. Одеть ребёнка.")).toBeVisible();
    await learner.getByRole("button", { name: /Посмотреть PDF/ }).click();
    await expect(
      learner.getByRole("link", { name: /Открыть в отдельной вкладке/ }),
    ).toHaveAttribute("href", /^blob:/);
    await learner.getByRole("button", { name: /Закрыть просмотр/ }).click();
    const download = learner.waitForEvent("download");
    await learner.getByRole("button", { name: "Скачать pairs.pdf" }).click();
    expect((await download).suggestedFilename()).toBe("pairs.pdf");
    await learner.getByRole("link", { name: "К материалам" }).click();
    await expect(search).toHaveValue("ПАРОН");
    await expect(row).not.toContainText("Новое");
    await learner.reload();
    await learner.getByRole("tab", { name: /Избранное/ }).click();
    await expect(row).toBeVisible();
    await expect(row).not.toContainText("Новое");
    await learner.setViewportSize({ width: 320, height: 740 });
    await expect(row).toBeVisible();
    expect(await learner.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await learner.getByRole("button", { name: /Убрать из избранного/ }).click();
    await expect(learner.getByText("В избранном пока пусто")).toBeVisible();
  } finally {
    await learner.close();
  }
});

test("ЕГЭ · подбор по запросу, повтор, черновик, печать, выдача и сдача @BR-110 @BR-131", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  await setupTeacher(page, request);
  let invite = "";
  if (studentPractice) {
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Пригласить ученика", exact: true })
      .click();
    const link = page.getByLabel("Ссылка для приглашения", { exact: true });
    await expect(link).toHaveValue(/\/invite#token=/);
    invite = await link.inputValue();
  }
  const calls: string[] = [];
  let failed = false;
  await page.route("**/api/v1/assignment-exams/russian?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const key = params.get("number") + "-" + params.get("page");
    calls.push(key);
    if (key === "6-0" && !failed) {
      failed = true;
      return route.fulfill({ status: 503, json: { code: "exam_unavailable" } });
    }
    const one = { code: "ABC123", text: "Первое условие" };
    const two = { code: "DEF456", text: "Второе условие" };
    return route.fulfill({
      json:
        key === "5-0"
          ? { items: [one], next_page: 1 }
          : { items: key === "5-1" ? [one, two] : [two], next_page: null },
    });
  });
  await page.goto("/teacher/tasks/bank");
  const first = page.getByRole("button", { name: "Номер 5 Паронимы" });
  // При независимой проверке ops подключается frontend из main.
  const legacy = page.getByRole("heading", { name: "Общий банк пока пуст" });
  await expect(first.or(legacy)).toBeVisible();
  expect(calls).toEqual([]);
  if (await legacy.isVisible()) {
    await page.getByRole("button", { name: "К моим материалам" }).click();
    await expect(page.getByRole("region", { name: "Черновик задания" })).toBeVisible();
    return;
  }
  await first.click();
  await page.getByRole("button", { name: "Добавить ABC123" }).click();
  await page.getByRole("button", { name: "Загрузить ещё" }).click();
  await expect(page.getByText("Второе условие")).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Первое условие" })).toHaveCount(1);
  await page.getByRole("button", { name: "Номер 6 Лексические ошибки" }).click();
  await expect(page.getByText(/Не удалось загрузить задания ФИПИ/)).toBeVisible();
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(page.getByText("Второе условие")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Для кого", exact: true })
    .selectOption({ label: "Иван Тестов" });
  await page.getByRole("button", { name: "Добавить DEF456" }).click();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    page.getByLabel("Состав черновика").getByText("Сохранено", { exact: true }),
  ).toBeVisible();
  expect(
    await page.locator("body").evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Собрать работу" }).click();
  const editor = page.getByRole("region", { name: "Черновик задания" });
  await expect(editor.getByText("Первое условие")).toBeVisible();
  await expect(editor.getByText("Второе условие")).toBeVisible();
  await editor.getByRole("button", { name: "PDF", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Первое условие")).toBeVisible();
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
  await editor.getByRole("button", { name: "Назначить", exact: true }).click();
  await expect(dialog.getByLabel("Иван Тестов", { exact: true })).toBeChecked();
  await dialog.getByRole("button", { name: "Назначить", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // В CI клиента сервер из main может ещё не передавать коды в истории.
  const api = JSON.parse(
    readFileSync(new URL("../../../backend/openapi.json", import.meta.url), "utf8"),
  );
  if (api.paths["/api/v1/assignment-exams/russian"]) {
    await page.getByRole("tab", { name: "Банк", exact: true }).click();
    await expect(page.getByText("Уже выдавали")).toBeVisible();
    await page.getByLabel("Без ранее выданных").check();
    await expect(page.getByText(/все задания уже выдавались/)).toBeVisible();
  }
  await page.getByRole("tab", { name: "Выдано", exact: true }).click();
  if (assignmentShelf) {
    const row = page.getByRole("link", { name: /Практика ЕГЭ по русскому языку/ });
    await expect(row).toContainText("Иван Тестов");
    await expect(row).toContainText("Без срока");
    await row.click();
  } else {
    await expect(page.getByRole("heading", { name: "Русский язык · Практика ЕГЭ" })).toBeVisible();
    await page.getByRole("link", { name: "Открыть", exact: true }).click();
  }
  const details = page.getByRole("region", { name: "Детали работы" });
  await expect(details.getByText("Первое условие")).toBeVisible();
  await expect(details.getByText("Второе условие")).toBeVisible();
  if (!invite || !api.components.schemas.QuestionPreview?.properties.exam_number) return;
  const learner = await browser.newPage({ baseURL });
  try {
    await learner.goto(invite);
    await register(learner, request, "ege-" + Date.now() + "@example.com", "Иван Тестов");
    await expect(learner).toHaveURL(/\/student$/);
    await learner.goto("/student/tasks");
    await learner.getByRole("link", { name: "К тесту", exact: true }).click();
    await learner.getByRole("button", { name: "Начать тест" }).click();
    await expect(learner.getByRole("heading", { name: "№ 5 Паронимы" })).toBeVisible();
    await learner.getByRole("textbox").fill("надеть");
    await learner.getByRole("link", { name: "К заданиям" }).click();
    await expect(learner.getByText("Ответов 1 из 2")).toBeVisible();
    await learner.getByRole("link", { name: "Продолжить" }).click();
    await expect(learner.getByRole("textbox")).toHaveValue("надеть");
    await learner.getByRole("button", { name: "Дальше" }).click();
    await expect(learner.getByText("Второе условие")).toBeVisible();
    await learner.getByRole("textbox").fill("слово");
    await learner.getByRole("button", { name: "Сдать тест", exact: true }).click();
    await learner.getByRole("button", { name: "Подтвердить сдачу" }).click();
    await expect(learner.getByText(/Результат появится/)).toBeVisible();
  } finally {
    await learner.close();
  }
});
