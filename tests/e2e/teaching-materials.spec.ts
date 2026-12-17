import { reveal } from "./navigation";
import { expect, test } from "@playwright/test";

test("преподаватель сохраняет материал, готовит тест и назначает работу без аккаунта ученика @BR-101 @BR-102 @BR-110 @BR-116 @BR-123 @BR-126", async ({
  page,
  request,
}) => {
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
  await page.goto("/teacher/tasks/mine");
  const library = page.getByText("Мои материалы и коллекции", { exact: true });
  await reveal(
    page,
    "Мои материалы и коллекции",
    page.getByRole("button", { name: "Новый материал", exact: true }).first(),
  );
  const combined = await library.isVisible();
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
  if (combined) {
    await page.getByRole("tab", { name: "Собрать", exact: true }).click();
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
    await page.getByRole("tab", { name: "Мои задания", exact: true }).click();
  } else {
    await editor.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(editor.getByText("Тест сохранён и готов к назначению.")).toBeVisible();
    await editor.getByRole("button", { name: "Просмотр ученика" }).click();
    await expect(editor.getByText("Сколько будет 2 + 2?", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Закрыть", exact: true }).click();
  }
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
