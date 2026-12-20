import { expect, test } from "@playwright/test";
import { studentTimetable } from "../navigation";

test("Расписание ученика, переходы, права и повтор переноса @BR-031 @BR-032 @BR-045 @BR-052", async ({
  page,
}, testInfo) => {
  test.skip(!studentTimetable, "До обновления расписания ученика");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const start = "2026-12-16T14:25:00Z";
  await page.clock.setFixedTime(new Date(start));
  let parent = false,
    fail = true,
    accepted = false;
  const changes: Record<string, unknown>[] = [];
  const subjects = ["Русский язык", "Математика", "История", "Английский язык"];
  const lessons = [
    [1, "13:00", 1],
    [1, "15:00", 3],
    [2, "14:00", 2],
    [3, "14:30", 0],
    [3, "16:00", 1],
    [4, "13:00", 3],
    [5, "13:00", 1],
    [5, "15:00", 2],
    [6, "11:30", 0],
  ].map(([d, t, s], i) => ({
    id: "l" + i,
    card_id: s === 0 ? "a" : "b",
    subject: subjects[Number(s)],
    title: i === 3 ? "Паронимы и лексические нормы" : null,
    starts_at: "2026-12-" + (13 + Number(d)) + "T" + t + ":00Z",
    duration_minutes: 60,
    meeting_url: "https://example.org/class",
    version: 1,
    group: i === 5 ? { id: "g" } : null,
    outcome: i < 3 ? "held" : "unrecorded",
    cancelled: false,
    participation_cancelled: false,
  }));
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.slice(7);
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    const list = (items: unknown[]) => send({ items, next_after: null });
    if (path === "/me") return send({ roles: ["student"], id: "me" });
    if (path === "/me/profile") return send({ display_name: "Аня", timezone: "Europe/Moscow" });
    if (path === "/auth/csrf") return send({ csrf_token: "synthetic-csrf" });
    if (path === "/me/teachers")
      return list(
        ["a", "b"].map((id, i) => ({
          card_id: id,
          teacher_name: i ? "Алексей Андреевич" : "Ирина Олеговна",
          archived: false,
          can_manage_schedule: !parent,
        })),
      );
    if (path.endsWith("/works"))
      return list(
        path.includes("/a/")
          ? [
              {
                id: "w1",
                card_id: "a",
                lesson_id: "l3",
                title: "№ 5 Паронимы",
                created_at: start,
                opens_at: start,
                content_visible: true,
                next_test: null,
                tests_submitted: 1,
              },
            ]
          : [],
      );
    const events = lessons.map((l) => ({
      ...l,
      can_reply: l.id === "l7" && !accepted,
      confirmation: { state: l.id === "l7" ? (accepted ? "accepted" : "pending") : "not_required" },
    }));
    if (path.endsWith("/lessons"))
      return list(
        events.filter(
          (l) =>
            path.includes("/" + l.card_id + "/") &&
            Date.parse(l.starts_at) >= Date.parse(url.searchParams.get("from")!) &&
            Date.parse(l.starts_at) < Date.parse(url.searchParams.get("to")!),
        ),
      );
    if (path.endsWith("/l3")) return send(events[3]);
    if (path.endsWith("/l7/reply")) {
      accepted = req.postDataJSON().answer === "accepted";
      return send({});
    }
    if (path.endsWith("/change-requests")) {
      if (req.method() === "GET") return list(path.includes("/l4/") ? changes : []);
      if (fail) {
        fail = false;
        return send({ code: "request_failed" }, 503);
      }
      const data = req.postDataJSON();
      changes.push({ ...data, id: "c", author_id: "me", lesson_version: 1, state: "pending" });
      return send(changes[0]);
    }
    return send({ code: "unknown" }, 404);
  });
  await page.goto("/student/schedule");
  const detail = page.getByRole("article", { name: "Занятие" });
  await expect(detail.getByRole("link", { name: "Войти на урок" })).toHaveAttribute(
    "href",
    "https://example.org/class",
  );
  await expect(detail.getByRole("link", { name: /Паронимы/ })).toHaveAttribute(
    "href",
    /work=w1.*lesson=l3/,
  );
  await expect(detail.getByRole("button", { name: "Перенести" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const capture = async (name: string, width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(name + ".png"), fullPage: true });
  };
  for (const width of [1440, 1024, 820, 768, 390, 320]) await capture("day" + width, width);
  await page.getByRole("tab", { name: "Вся неделя" }).click();
  await capture("mobile-week", 390);
  await capture("week", 1440);
  await page.getByRole("button", { name: /16 декабря.*19:00.*Математика/ }).click();
  await expect(detail.getByRole("link", { name: "Войти на урок" })).toHaveCount(0);
  await detail.getByRole("button", { name: "Перенести" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Перенос урока" });
  await dialog.getByLabel("Новая дата").fill("2026-12-18");
  await dialog.getByLabel("Сообщение преподавателю").fill("Можно в пятницу?");
  await capture("dialog", 390);
  const submit = dialog.getByRole("button", { name: "Отправить запрос" });
  await submit.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Сообщение преподавателю")).toHaveValue("Можно в пятницу?");
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(detail).toContainText("Перенос, Ожидает решения");
  expect(changes[0]).toMatchObject({
    kind: "reschedule",
    proposed_start: "2026-12-18T16:00:00Z",
    reason: "Можно в пятницу?",
  });
  await page.getByRole("button", { name: /Подтверди участие/ }).click();
  await detail.getByRole("button", { name: "Подтвердить", exact: true }).click();
  await expect(detail).toContainText("Подтверждено");
  await page.getByRole("button", { name: /17 декабря/ }).click();
  await expect(detail.getByRole("button", { name: "Отменить участие" })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Перенести" })).toHaveCount(0);
  await page.getByRole("button", { name: /20 декабря/ }).click();
  await expect(page.getByText("В этот день занятий нет")).toBeVisible();
  parent = true;
  await page.goto("/student/schedule?card=a&lesson=l3");
  await expect(detail).toContainText("Расписание доступно для просмотра");
  await expect(detail.getByRole("button")).toHaveCount(0);
  await expect(detail.getByRole("link", { name: "Войти на урок" })).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await capture("read-only", 390);
  await page.getByRole("button", { name: "Следующая неделя" }).click();
  await expect(page.getByText("На этой неделе занятий нет.")).toBeVisible();
  expect(errors).toEqual([]);
});
