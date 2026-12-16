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
    await expect(page.getByRole("alert")).toContainText(
      /Не удалось загрузить (страницу|подключения)/,
    );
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
