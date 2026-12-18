import { expect, test } from "@playwright/test";

test("со стартовой страницы можно перейти к созданию кабинета", async ({ page }) => {
  await page.goto("/");

  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toBeVisible();
  await expect(title).toHaveAccessibleName(/\S/);

  await page.getByRole("button", { name: "Начать бесплатно", exact: true }).click();
  await expect(page).toHaveURL(/#signup$/);
  await expect(
    page.getByRole("heading", { level: 2, name: "Начните с первого ученика" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Создайте кабинет" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Получить код" })).toBeFocused();
});
