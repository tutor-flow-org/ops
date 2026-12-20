import { expect, test } from "@playwright/test";

test("подключения ученика: подтверждение отключения, повтор и независимый перевыпуск ссылки @BR-012 @BR-083 @BR-085", async ({
  page,
}, testInfo) => {
  const card = {
    id: "card-1",
    teacher_id: "teacher-1",
    name: "Тестовый ученик",
    notes: "Личная заметка об ученике",
    archived: false,
    account_id: "student-1" as string | null,
  };
  let failDisconnect = true;
  let failInvite = true;
  let invitationId = "adult-1";
  const calls: { method: string; path: string; body: unknown }[] = [];
  const unexpected: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const method = request.method();
    calls.push({ method, path, body: request.postDataJSON() });
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (method === "GET") {
      if (path === "/me") return reply({ roles: ["teacher"] });
      if (path === "/me/profile")
        return reply({ display_name: "Тестовый преподаватель", timezone: "UTC" });
      if (path === "/auth/csrf") return reply({ csrf_token: "synthetic-csrf" });
      if (path === "/students/cards") return reply({ items: [card], next_after: null });
      if (path === "/students/cards/card-1") return reply(card);
      if (path === "/students/cards/card-1/account")
        return reply(
          card.account_id
            ? { account_id: card.account_id, display_name: "Аккаунт ученика", timezone: "UTC" }
            : { code: "not_found" },
          card.account_id ? 200 : 404,
        );
      if (path === "/students/cards/card-1/adults")
        return reply([{ account_id: "adult-account", display_name: "Взрослый" }]);
      if (path === "/students/cards/card-1/adult-invitations")
        return reply([{ id: invitationId, expires_at: "2099-01-01T00:00:00Z", welcome: null }]);
      if (["/lessons", "/works", "/groups", "/lesson-receivables"].includes(path))
        return reply({ items: [], next_after: null });
    }
    if (method === "DELETE" && path === "/students/cards/card-1/connection") {
      if (failDisconnect) return reply({ code: "unavailable", status: 503 }, 503);
      card.account_id = null;
      return route.fulfill({ status: 204 });
    }
    if (method === "POST" && path === "/students/cards/card-1/invitation") {
      if (failInvite) return reply({ code: "unavailable", status: 503 }, 503);
      return reply(
        {
          id: "student-invite",
          token: "student-synthetic-token",
          expires_at: "2099-01-01T00:00:00Z",
        },
        201,
      );
    }
    if (method === "POST" && path === "/students/cards/card-1/adult-invitations/adult-1/reissue") {
      invitationId = "adult-2";
      return reply(
        {
          id: invitationId,
          token: "new-adult-synthetic-token",
          expires_at: "2099-01-01T00:00:00Z",
        },
        201,
      );
    }
    unexpected.push(method + " " + path);
    return reply({ code: "unexpected_test_request" }, 500);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/teacher/students");
  await page
    .getByRole("button", { name: "Открыть карточку: Тестовый ученик", exact: true })
    .click();
  const profile = page.getByRole("dialog", { name: "Тестовый ученик", exact: true });
  await expect(profile.getByText("Аккаунт ученика", { exact: true }).last()).toBeVisible();
  await profile.getByRole("button", { name: "Отключить аккаунт", exact: true }).click();
  expect(calls.filter((call) => call.method === "DELETE")).toEqual([]);
  await profile.getByRole("button", { name: "Подтвердить отключение", exact: true }).click();
  await expect(profile.getByRole("alert").last()).toBeVisible();
  expect(card.account_id).toBe("student-1");
  failDisconnect = false;
  await profile.getByRole("button", { name: "Подтвердить отключение", exact: true }).click();
  await expect(
    profile.getByRole("button", { name: "Пригласить ученика", exact: true }),
  ).toBeVisible();
  await expect(profile.getByText("Личная заметка об ученике", { exact: true })).toBeVisible();
  await profile.getByText("Приветствие для нового приглашения", { exact: true }).click();
  const welcome = profile.getByLabel("Приветственное сообщение", { exact: false });
  await welcome.fill("Добро пожаловать на занятия!");
  await profile.getByRole("button", { name: "Пригласить ученика", exact: true }).click();
  await expect(profile.getByRole("alert").last()).toBeVisible();
  await expect(welcome).toHaveValue("Добро пожаловать на занятия!");
  failInvite = false;
  await profile.getByRole("button", { name: "Пригласить ученика", exact: true }).click();
  await expect(profile.getByLabel("Ссылка для приглашения", { exact: true })).toHaveValue(
    /\/invite#token=student-synthetic-token$/,
  );
  await profile.getByRole("button", { name: "Перевыпустить ссылку", exact: true }).click();
  await expect(profile.getByLabel("Ссылка для родителя", { exact: true })).toHaveValue(
    /\/parent-invite#token=new-adult-synthetic-token$/,
  );
  await expect(profile.getByLabel("Ссылка для приглашения", { exact: true })).toHaveValue(
    /\/invite#token=student-synthetic-token$/,
  );
  expect(calls).toContainEqual({
    method: "POST",
    path: "/students/cards/card-1/invitation",
    body: { welcome: "Добро пожаловать на занятия!" },
  });
  expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
    "/students/cards/card-1/connection",
    "/students/cards/card-1/connection",
  ]);
  expect(card.notes).toBe("Личная заметка об ученике");
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
  expect(await profile.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await profile.screenshot({ path: testInfo.outputPath("connections-mobile.png") });
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Открыть карточку: Тестовый ученик", exact: true }),
  ).toBeFocused();
});
