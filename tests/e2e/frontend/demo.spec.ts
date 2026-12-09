import { expect, test } from "@playwright/test";

test("demo smoke: обзор, ученики, расписание, банк", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const [path, heading] of [
    ["/teacher", "Сегодня в работе"],
    ["/teacher/students", "Ученики"],
    ["/teacher/schedule", "Расписание"],
    ["/teacher/tasks/bank", "Задания"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, level: 1, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Банк заданий", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
