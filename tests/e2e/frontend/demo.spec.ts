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
  await page.goto("/student");
  await expect(page.getByRole("heading", { name: /^Привет,/ })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByRole("heading", { name: "План подготовки" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Все занятия" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});
