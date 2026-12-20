import { assignmentShelf, reveal } from "../navigation";
import { expect, test } from "@playwright/test";

const list = (items: unknown[]) => ({ items, next_after: null });

test("live mock smoke: создание материала UC-011 и загрузка расписания", async ({ page }) => {
  const errors = [];
  const unexpected = [];
  const calls = [];
  const materials = [];
  const card = {
    id: "card-1",
    teacher_id: "teacher-1",
    name: "Тестовый ученик",
    notes: null,
    archived: false,
    account_id: null,
  };
  page.on("pageerror", (error) => errors.push(error.message));
  // Полная изоляция HTTP: неизвестные запросы не отправляются настоящему backend.
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const method = request.method();
    calls.push({
      path,
      method,
      query: Object.fromEntries(url.searchParams),
      body: request.postDataJSON(),
    });
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (method === "GET" && path === "/me") return reply({ roles: ["teacher"] });
    if (method === "GET" && path === "/me/profile")
      return reply({ display_name: "Тестовый репетитор", timezone: "Europe/Moscow" });
    if (method === "GET" && path === "/auth/csrf") return reply({ csrf_token: "mock-csrf" });
    if (method === "GET" && path === "/students/cards") return reply(list([card]));
    if (method === "GET" && path === "/me/teaching-settings")
      return reply({ default_price: null, duration_minutes: 60 });
    if (method === "GET" && ["/groups", "/students/cards/card-1/profiles"].includes(path))
      return reply(list([]));
    if (method === "GET" && path === "/assignment-tests") return reply(list([]));
    if (method === "GET" && path === "/assignment-collections") return reply(list([]));
    if (method === "GET" && path === "/assignments")
      return reply(
        list(materials.filter((item) => item.title.includes(url.searchParams.get("q") || ""))),
      );
    if (method === "POST" && path === "/assignments") {
      const input = request.postDataJSON();
      const item = { ...input, id: "material-1", files: [] };
      materials.push(item);
      return reply(item, 201);
    }
    if (method === "GET" && path === "/me/calendar-blocks") return reply([]);
    if (method === "GET" && path === "/lessons") return reply(list([]));
    unexpected.push(method + " " + path);
    return reply({ code: "unexpected_mock_request", status: 500 }, 500);
  });
  await page.goto("/teacher/tasks/bank");
  await expect(page.getByRole("heading", { name: "Задания", level: 1, exact: true })).toBeVisible();
  const bank = page.getByRole("heading", {
    name: /^(Общий банк пока пуст|Выберите номер задания)$/,
  });
  const empty = page.getByRole("heading", { name: "Пока нет материалов" });
  await expect(bank.or(empty)).toBeVisible();
  if (await bank.isVisible()) {
    if (assignmentShelf)
      await page.getByRole("link", { name: "Мои материалы", exact: true }).click();
    else await page.getByRole("tab", { name: /^(Мои задания|Черновики)$/ }).click();
    await reveal(page, "Мои материалы и коллекции", empty);
  }
  await expect(empty).toBeVisible();
  await page.getByRole("button", { name: "Новый материал", exact: true }).click();
  const form = page.getByRole("form", { name: "Новый учебный материал" });
  await form.getByLabel(/Название/).fill("Алгебра smoke");
  await form.getByLabel("Условие задания").fill("Решите x + 1 = 3.");
  await form.getByRole("button", { name: "Сохранить материал" }).click();
  await expect(page.getByRole("heading", { name: "Алгебра smoke" })).toBeVisible();
  expect(calls).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        path: "/assignments",
        method: "POST",
        body: expect.objectContaining({ title: "Алгебра smoke", text: "Решите x + 1 = 3." }),
      }),
    ]),
  );
  await page.goto("/teacher/schedule");
  await expect(page.getByRole("heading", { name: "Расписание", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Урок", exact: true }).first()).toBeVisible();
  await expect
    .poll(() =>
      calls.some(
        (call) =>
          call.path === "/lessons" && call.method === "GET" && call.query.from && call.query.to,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Урок", exact: true }).first().click();
  await expect(page.getByRole("dialog").getByRole("combobox")).toContainText(card.name);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
