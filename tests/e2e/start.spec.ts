import { expect, test } from "@playwright/test";

test("показывает стартовую страницу TutorFlow", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("для ваших уроков");
  await expect(page.getByRole("heading", { name: "Создайте кабинет" })).toBeVisible();
});
