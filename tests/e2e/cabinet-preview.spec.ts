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
  await expect(page.locator('img[src="/student-main/planner.webp"]')).toBeVisible();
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
  await dialog.getByRole("textbox").fill("Новый ученик в просмотре");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Новый ученик в просмотре", exact: true }),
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
  await page.getByText("Просмотр · тестовые данные", { exact: true }).click();
  await page.getByLabel("Состояние", { exact: true }).selectOption("error");
  await page.getByRole("button", { name: "Применить и сбросить данные" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByText("Просмотр · тестовые данные", { exact: true }).click();
  await page.getByRole("button", { name: "Восстановить API для повтора загрузки" }).click();
  await expect(
    page.getByRole("button", { name: "Восстановить API для повтора загрузки" }),
  ).toHaveCount(0);
  await page.getByText("Просмотр · тестовые данные", { exact: true }).click();
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Кабинет родителя", exact: true })).toBeVisible();
  await expect(page.getByText("Александр Иванов", { exact: true }).first()).toBeVisible();
});
