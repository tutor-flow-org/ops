import { assignmentShelf, legacyBooking } from "../navigation";
import { expect, test } from "@playwright/test";

const endings = legacyBooking ? ["until", "never"] : ["until", "never", "count"];
for (const end of endings) {
  test(`правило серии: ${end}, ограниченное окно календаря @BR-037`, async ({ page }, testInfo) => {
    const requests: Record<string, unknown>[] = [];
    const unexpected: string[] = [];
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace("/api/v1", "");
      const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
      if (request.method() === "GET") {
        if (path === "/me") return reply({ id: "teacher-1", roles: ["teacher"] });
        if (path === "/me/profile")
          return reply({ display_name: "Преподаватель", timezone: "UTC" });
        if (path === "/auth/csrf") return reply({ csrf_token: "synthetic-csrf" });
        if (path === "/students/cards")
          return reply({
            items: [
              { id: "card-1", name: "Ученик", notes: null, archived: false, account_id: null },
            ],
            next_after: null,
          });
        if (path === "/students/cards/card-1/profiles") return reply([]);
        if (path === "/groups") return reply({ items: [], next_after: null });
        if (path === "/me/teaching-settings")
          return reply({
            default_price: { amount: "1900.00", currency: "RUB" },
            duration_minutes: 60,
          });
        if (path === "/me/calendar-blocks") return reply([]);
        if (path === "/lessons") {
          expect(
            Date.parse(url.searchParams.get("to")!) - Date.parse(url.searchParams.get("from")!),
          ).toBeLessThanOrEqual(62 * 86400000);
          return reply({ items: [], next_after: null });
        }
      }
      if (request.method() === "POST" && path === "/lesson-series") {
        requests.push(request.postDataJSON());
        return reply({ id: "series-1", conflicts: [] }, 201);
      }
      unexpected.push(request.method() + " " + path);
      return reply({ code: "unexpected_test_request" }, 500);
    });
    await page.setViewportSize({ width: end === "never" ? 1440 : 390, height: 900 });
    await page.goto("/teacher/schedule?view=week&date=2030-01-15");
    await page.addStyleTag({ content: ".cabinet-preview-tools { display: none !important; }" });
    await page.getByRole("button", { name: "Урок", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[type="date"]').first().fill("2030-01-15");
    await dialog.locator('input[type="time"]').first().fill("14:00");
    await dialog.getByLabel("Стоимость урока, ₽", { exact: false }).fill("1900");
    await dialog.getByLabel("Повторять каждую неделю", { exact: true }).check();
    await dialog.getByText("Подробнее: правило повторения", { exact: true }).click();
    const frequency = end === "until" ? "daily" : end === "never" ? "monthly" : "weekly";
    if (end === "count") {
      await expect(dialog.getByRole("button", { name: "Вт", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await dialog.getByRole("button", { name: "Чт", exact: true }).click();
      await dialog.getByLabel(assignmentShelf ? "Время Чт" : "Время · Чт").fill("16:30");
      await dialog.getByLabel(assignmentShelf ? "Минуты Чт" : "Минуты · Чт").fill("45");
    }
    await dialog.getByLabel("Период повторения", { exact: false }).selectOption(frequency);
    await dialog.getByLabel("Интервал повторения", { exact: false }).fill("2");
    await dialog.getByLabel("Окончание серии", { exact: false }).selectOption(end);
    if (end === "until")
      await dialog.getByLabel("Последняя дата серии", { exact: false }).fill("2030-08-15");
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.screenshot({ path: testInfo.outputPath("recurrence.png") });
    await dialog
      .getByRole("button", {
        name: end === "count" ? "Поставить 8 уроков" : "Создать серию",
        exact: true,
      })
      .click();
    await expect(dialog).toHaveCount(0);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.recurrence).toEqual({
      frequency,
      interval: 2,
      starts_at: "2030-01-15T14:00:00Z",
      timezone: "UTC",
      ...(end === "count"
        ? {
            count: 8,
            weekly_slots: [
              { weekday: 1, starts_at: "14:00", duration_minutes: 60 },
              { weekday: 3, starts_at: "16:30", duration_minutes: 45 },
            ],
          }
        : {}),
      ...(end === "until" ? { until: "2030-08-15" } : {}),
    });
    expect(unexpected).toEqual([]);
  });
}
