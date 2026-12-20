import { studentNextStep } from "../navigation";
import { expect, test } from "@playwright/test";

for (const incoming of [false, true]) {
  test(`детский вход: ${incoming ? "принятие передачи" : "создание, сброс и прекращение"} @BR-019 @BR-020 @BR-100`, async ({
    page,
  }, testInfo) => {
    const accountId = "adult-1";
    let management: {
      account_id: string;
      manager_id: string | null;
      pending_manager_id: string | null;
    } | null = incoming
      ? { account_id: "child-1", manager_id: "adult-2", pending_manager_id: accountId }
      : null;
    let hasCard = true;
    let failCardRefresh = false;
    let failed = false;
    let resetCount = 0;
    const commands: { method: string; path: string; body: unknown }[] = [];
    const unexpected: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const credentials = () => ({
      account_id: "child-1",
      login: "synthetic-child-login",
      password: `synthetic password ${++resetCount}`,
    });
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api/v1", "");
      const method = request.method();
      const reply = (json: unknown, status = 200) =>
        route.fulfill({
          json,
          status,
          contentType: status >= 400 ? "application/problem+json" : "application/json",
        });
      if (method === "GET") {
        if (path === "/me")
          return reply({
            id: accountId,
            roles: ["adult"],
            login_contact: { type: "email", value: "synthetic@example.test" },
            workspace_id: "workspace-1",
          });
        if (path === "/me/profile") return reply({ display_name: "Взрослый", timezone: "UTC" });
        if (path === "/auth/csrf") return reply({ csrf_token: "synthetic-csrf" });
        if (path === "/me/students/card-1")
          return reply({
            card_id: "card-1",
            student_name: "Ребёнок",
            teacher_name: "Преподаватель",
            archived: false,
          });
        if (path === "/me/students/card-1/child-account")
          return reply({
            can_create: !management,
            management,
            transfer_targets:
              management?.manager_id === accountId
                ? [{ account_id: "adult-2", display_name: "Другой взрослый" }]
                : [],
          });
        if (path === "/me/students" && failCardRefresh) {
          failCardRefresh = false;
          return reply({ code: "unavailable" }, 503);
        }
        if (path === "/me/students")
          return reply({
            items: hasCard
              ? [
                  {
                    card_id: "card-1",
                    student_name: "Ребёнок",
                    teacher_name: "Преподаватель",
                    archived: false,
                  },
                ]
              : [],
            next_after: null,
          });
        if (path === "/me/students/card-1/profiles") return reply({ items: [], next_after: null });
        if (path === "/me/students/card-1/work-results")
          return reply({ items: [], next_after: null });
        if (path === "/me/child-accounts")
          return reply(management?.manager_id === accountId ? [management] : []);
      }
      commands.push({ method, path, body: request.postDataJSON() });
      if (
        method === "POST" &&
        (path === "/me/students/card-1/child-account" || path.endsWith("/transfer/accept"))
      ) {
        if (!incoming && !failed) {
          failed = true;
          return reply({ code: "unavailable" }, 503);
        }
        failCardRefresh = true;
        management = { account_id: "child-1", manager_id: accountId, pending_manager_id: null };
        return reply(credentials(), path.endsWith("accept") ? 200 : 201);
      }
      if (method === "POST" && path === "/me/child-accounts/child-1/password/reset")
        return reply(credentials());
      if (method === "POST" && path.endsWith("/transfer")) {
        management!.pending_manager_id = "adult-2";
        return route.fulfill({ status: 204 });
      }
      if (method === "DELETE" && path.endsWith("/transfer")) {
        management!.pending_manager_id = null;
        return route.fulfill({ status: 204 });
      }
      if (method === "DELETE" && path.endsWith("/management")) {
        management = null;
        return route.fulfill({ status: 204 });
      }
      unexpected.push(method + " " + path);
      return reply({ code: "unexpected_test_request" }, 500);
    });
    await page.setViewportSize({ width: incoming ? 1440 : 390, height: 900 });
    await page.goto("/parent?card=card-1");
    await page.addStyleTag({ content: ".cabinet-preview-tools { display: none !important; }" });
    await page.getByText("Подробнее: детский вход", { exact: true }).click();
    if (incoming) {
      await expect(page.getByRole("button", { name: "Сбросить пароль ребёнка" })).toHaveCount(0);
      await page.getByRole("button", { name: "Принять управление", exact: true }).click();
      await page
        .getByRole("button", { name: "Подтвердить принятие управления", exact: true })
        .click();
    } else {
      await page.getByRole("button", { name: "Создать вход ребёнку", exact: true }).click();
      expect(commands).toEqual([]);
      await page.getByRole("button", { name: "Подтвердить создание входа", exact: true }).click();
      await expect(page.getByRole("alert").last()).toBeVisible();
      await page.getByRole("button", { name: "Подтвердить создание входа", exact: true }).click();
    }
    await expect(page.getByLabel("Пароль ребёнка", { exact: true })).toHaveAttribute(
      "type",
      "password",
    );
    await page.getByRole("button", { name: "Показать пароль", exact: true }).click();
    await expect(page.getByLabel("Пароль ребёнка", { exact: true })).toHaveValue(
      "synthetic password 1",
    );
    await page.getByRole("button", { name: "Повторить обновление карточки", exact: true }).click();
    await page.getByRole("button", { name: "Я сохранил данные", exact: true }).click();
    await expect(page.getByLabel("Пароль ребёнка", { exact: true })).toHaveCount(0);
    await page.getByLabel("Получатель управления", { exact: false }).selectOption("adult-2");
    await page.getByRole("button", { name: "Предложить передачу", exact: true }).click();
    await page
      .getByRole("button", { name: "Подтвердить передачу управления", exact: true })
      .click();
    await expect(
      page.getByText("Передача ожидает принятия другим взрослым.", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Отменить передачу", exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить отмену передачи", exact: true }).click();
    await expect(page.getByRole("button", { name: "Отменить передачу", exact: true })).toHaveCount(
      0,
    );
    hasCard = false; // Management remains accessible without a card connection.
    await page.goto("/parent");
    await page.addStyleTag({ content: ".cabinet-preview-tools { display: none !important; }" });
    await page.getByText("Подробнее: детские входы", { exact: true }).click();
    await page.getByRole("button", { name: "Сбросить пароль ребёнка", exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить сброс пароля", exact: true }).click();
    await expect(page.getByLabel("Пароль ребёнка", { exact: true })).toHaveValue(
      "synthetic password 2",
    );
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
      "synthetic password",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath("child-management.png") });
    await page.getByRole("button", { name: "Я сохранил данные", exact: true }).click();
    await page.getByRole("button", { name: "Прекратить управление", exact: true }).click();
    await page
      .getByRole("button", { name: "Подтвердить прекращение управления", exact: true })
      .click();
    await expect(
      page.getByText("Вы пока не управляете детскими входами.", { exact: true }),
    ).toBeVisible();
    expect(
      commands.find((call) => call.path.endsWith("/transfer") && call.method === "POST")?.body,
    ).toEqual({ target_id: "adult-2" });
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("профиль ребёнка и самостоятельная смена пароля после прекращения управления @BR-019 @BR-020", async ({
  page,
}) => {
  let released = false;
  let name = "Ребёнок";
  const passwords: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const reply = (json: unknown, status = 200) =>
      route.fulfill({
        json,
        status,
        contentType: status >= 400 ? "application/problem+json" : "application/json",
      });
    if (path === "/me")
      return reply({
        id: "child-1",
        roles: ["student"],
        login_contact: { type: "child", value: "synthetic-child-login" },
        workspace_id: "workspace-1",
      });
    if (path === "/auth/csrf") return reply({ csrf_token: "synthetic-csrf" });
    if (path === "/me/profile") {
      if (request.method() === "PATCH") name = request.postDataJSON().display_name;
      return reply({ display_name: name, timezone: "UTC" });
    }
    if (path === "/me/teachers") return reply({ items: [], next_after: null });
    if (path === "/me/child-account/password" && request.method() === "PUT") {
      passwords.push(request.postDataJSON());
      if (!released)
        return reply(
          { status: 403, code: "forbidden", detail: "Паролем пока управляет взрослый." },
          403,
        );
      return route.fulfill({ status: 204 });
    }
    throw new Error("Unexpected request: " + request.method() + " " + path);
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/student");
  await page.addStyleTag({ content: ".cabinet-preview-tools { display: none !important; }" });
  if (studentNextStep) {
    await page.getByRole("button", { name: /^Аккаунт:/ }).click();
    await page.getByRole("menuitem", { name: "Профиль и вход", exact: true }).click();
  } else await page.getByText("Подробнее: профиль и вход", { exact: true }).click();
  await page.getByRole("button", { name: "Настроить профиль", exact: true }).click();
  await page.getByLabel("Отображаемое имя", { exact: true }).fill("Новое имя");
  await page.getByRole("button", { name: "Сохранить профиль", exact: true }).click();
  await expect(page.getByText("Профиль сохранён.", { exact: true })).toBeVisible();
  await page.getByLabel("Новый пароль", { exact: true }).fill("synthetic new password");
  await page.getByLabel("Повторите пароль", { exact: true }).fill("synthetic new password");
  await page.getByRole("button", { name: "Изменить пароль и войти заново", exact: true }).click();
  await expect(page.getByRole("alert").last()).toContainText("Паролем пока управляет взрослый.");
  await expect(page.getByLabel("Новый пароль", { exact: true })).toHaveValue(
    "synthetic new password",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  released = true;
  await page.getByRole("button", { name: "Изменить пароль и войти заново", exact: true }).click();
  await expect(page).toHaveURL("/#login");
  expect(passwords).toEqual([
    { password: "synthetic new password" },
    { password: "synthetic new password" },
  ]);
  expect(name).toBe("Новое имя");
});
