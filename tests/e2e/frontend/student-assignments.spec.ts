import { test, expect } from "@playwright/test";
import { studentPractice } from "../navigation";

test("Ученик решает задания ЕГЭ, сохраняет ответы и видит разбор после публикации @BR-131 @BR-143", async ({
  page,
}, testInfo) => {
  test.skip(!studentPractice, "До обновления заданий ученика");
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const time = Date.parse("2026-12-16T12:00Z");
  await page.clock.setFixedTime(new Date(time));
  const at = (minutes: number) => new Date(time + minutes * 60000).toISOString();
  const questions = [
    {
      id: "stress",
      exam_number: 4,
      text: "Укажите варианты ответов, в которых верно выделена буква, обозначающая ударный гласный звук. Запишите номера ответов.  \n1\\) каталОг  \n2\\) звОнит  \n3\\) тОрты  \n4\\) красИвее  \n5\\) бантЫ",
    },
    {
      id: "word",
      exam_number: 5,
      text: "Замените неверно употреблённое слово паронимом.  \nДля прогулки по городу мы выбрали **УДОБНУЮ** обувь.  \nМаша решила **ОДЕТЬ** новое пальто.  \nРебята написали **КРАТКИЙ** рассказ.  \nУ дома рос **ВЕКОВОЙ** дуб.  \nНовая методика оказалась **ЭФФЕКТИВНОЙ**.",
    },
    {
      id: "comma",
      exam_number: 17,
      text: "Укажите цифры, на месте которых нужны запятые.  \nЛистья (1) кружась в воздухе (2) медленно падали (3) на землю.",
    },
  ].map((q) => ({ ...q, file_ids: [], links: [], options: [], answer_type: "short" }));
  const attempt = {
    answers: { stress: "134" } as Record<string, string>,
    revision: 1,
    question_order: questions.map((q) => q.id),
    expires_at: null,
    submitted_at: null as string | null,
  };
  let publish = false;
  let paperSent = false;
  const paperVersion = "a".repeat(64);
  const score = {
    points: 2,
    maximum_points: 3,
    published_at: at(12),
    comment: "Повтори обособление.",
    title: "Русский язык",
    item_id: "test",
  };
  const writes: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice(7);
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    const list = (items: unknown[]) => send({ items, next_after: null });
    if (path === "/me") return send({ roles: ["student"], id: "learner" });
    if (path === "/me/profile") return send({ display_name: "Аня", timezone: "Europe/Moscow" });
    if (path === "/auth/csrf") return send({ csrf_token: "synthetic" });
    if (path === "/me/teachers")
      return list([
        {
          card_id: "teacher",
          teacher_name: "Ирина Олеговна",
          subject: "Русский язык",
          archived: false,
        },
      ]);
    const submitted = !!attempt.submitted_at;
    const work = {
      card_id: "teacher",
      id: "ege",
      lesson_id: null,
      title: "Русский язык ЕГЭ",
      created_at: at(-90),
      opens_at: at(-30),
      due_at: at(240),
      cancelled_at: null,
      archived: false,
      content_visible: true,
      allow_late: false,
      tests_submitted: submitted ? 1 : 0,
      tests_published: publish ? 1 : 0,
      latest_result: publish ? score : null,
      next_test: submitted
        ? null
        : {
            item_id: "test",
            started: true,
            total: 3,
            answered: Object.keys(attempt.answers).length,
          },
    };
    if (path.endsWith("/works"))
      return list([
        {
          ...work,
          id: "paper",
          title: "Обособленные определения",
          due_at: at(2880),
          next_test: { item_id: "p", started: false, paper: true, total: 3, answered: 0 },
          tests_submitted: 0,
          tests_published: 0,
          latest_result: null,
        },
        work,
        {
          ...work,
          id: "text",
          title: "Работа с текстом",
          due_at: at(1500),
          next_test: { item_id: "tt", started: false, total: 3, answered: 0 },
          tests_submitted: 0,
          tests_published: 0,
          latest_result: null,
        },
      ]);
    if (path.endsWith("/works/paper"))
      return send({
        ...work,
        id: "paper",
        title: "Обособленные определения",
        files: [],
        items: [
          {
            id: "p",
            test: {
              title: "Обособленные определения",
              time_limit_seconds: null,
              items: questions.slice(-1),
            },
            paper: true,
            paper_version: paperVersion,
            attempt: paperSent
              ? { ...attempt, answers: {}, question_order: ["comma"], submitted_at: at(18) }
              : null,
            result: null,
          },
        ],
      });
    if (path.endsWith("/paper-submissions")) {
      const body = req.postDataJSON();
      expect(body).toMatchObject({
        work_id: "paper",
        item_id: "p",
        card_id: "teacher",
        paper_version: paperVersion,
      });
      expect(body.pages[0]).toMatch(/^data:application\/pdf;base64,/);
      paperSent = true;
      return send({ ...attempt, answers: {}, question_order: ["comma"], submitted_at: at(18) });
    }
    if (path.endsWith("/works/ege"))
      return send({
        ...work,
        files: [],
        items: [
          {
            id: "test",
            test: { title: work.title, time_limit_seconds: null, items: questions },
            paper: false,
            attempt,
            result: publish
              ? {
                  ...score,
                  keys: {
                    stress: {
                      correct_indices: [],
                      answer_key: "134",
                      explanation: "Правильно звонИт.",
                    },
                  },
                  question_points: { stress: 1, word: 1, comma: 0 },
                }
              : null,
          },
        ],
      });
    if (path.includes("/answers/")) {
      const body = req.postDataJSON();
      expect(body.revision).toBe(attempt.revision);
      writes.push(body.answer);
      attempt.answers[path.split("/").at(-1)!] = body.answer;
      attempt.revision++;
      return send(attempt);
    }
    if (path.endsWith("/submit")) {
      attempt.submitted_at = at(10);
      attempt.revision++;
      return send(attempt);
    }
    return send({}, 404);
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  const sizes = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1440, 1024, 768, 600, 390, 320]) {
      await page.emulateMedia({
        colorScheme: width === 320 ? "dark" : "light",
        reducedMotion: "reduce",
      });
      await page.setViewportSize({ width, height: 930 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + width,
      ).toBe(true);
      if ([1440, 390].includes(width))
        await page.screenshot({ path: testInfo.outputPath(name + width + ".png"), fullPage: true });
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1280, height: 910 });
  };
  await page.goto("/student/tasks");
  await expect(page.getByText("Сегодня до 19:00")).toBeVisible();
  await expect(page.getByText("В тетради")).toBeVisible();
  await sizes("assignments");
  await page.getByRole("link", { name: /Ударения/ }).click();
  await expect(page.getByRole("heading", { name: "№ 4 Ударения" })).toBeVisible();
  await sizes("practice");
  const input = page.getByRole("textbox");
  await input.fill("1,3,4");
  await expect(button("Проверить")).toBeDisabled();
  await input.fill("431");
  await input.press("Enter");
  await expect(page.getByText(/Верно! Правильный/)).toBeVisible();
  await button("Дальше").click();
  await input.fill("надеть");
  await button("Проверить").click();
  await button("Дальше").click();
  await input.fill("14");
  await button("Проверить").click();
  await expect(page.getByText(/Есть ошибка/)).toBeVisible();
  await button("Ещё раз").click();
  await input.fill("124");
  await button("Проверить").click();
  await button("Итоги").click();
  await expect(page.getByText("Верно 3 из 3")).toBeVisible();
  expect(writes).toEqual([]);
  await link("К заданиям").click();
  await link("Продолжить").click();
  await expect(input).toHaveValue("134");
  await button("Дальше").click();
  await expect(page.getByText("ОДЕТЬ", { exact: true })).toBeVisible();
  await sizes("test");
  await button("Отметить на потом").click();
  await input.fill("надеть");
  await link("К заданиям").click();
  await expect(link("Продолжить")).toBeVisible();
  expect(writes).toEqual(["надеть"]);
  await link("Продолжить").click();
  await button("Дальше").click();
  await expect(input).toHaveValue("надеть");
  await button("Дальше").click();
  await input.fill("1");
  await button("Сдать тест").click();
  await button("Подтвердить сдачу").click();
  await expect(page.getByText(/Результат появится/)).toBeVisible();
  await expect(page.getByText("Правильно звонИт.")).toHaveCount(0);
  await link("К заданиям").click();
  await page.getByRole("tab", { name: "На проверке: 1" }).click();
  const refresh = page.waitForResponse((response) => response.url().endsWith("/works/ege"));
  await page.getByRole("link", { name: /Русский язык ЕГЭ/ }).click();
  await refresh;
  await expect(button("Обновить результат")).toBeVisible();
  publish = true;
  await button("Обновить результат").click();
  await expect(page.getByText("Правильно звонИт.")).toBeVisible();
  await link("К заданиям").click();
  await page.getByRole("tab", { name: "Проверено: 1" }).click();
  await expect(page.getByText("2 из 3", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: /^В работе/ }).click();
  await page.getByRole("link", { name: /Обособленные определения/ }).click();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page
    .getByLabel("Фото или скан")
    .setInputFiles({
      name: "работа.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
  await expect(page.getByText("1. работа.pdf")).toBeVisible();
  await button("Сдать решение").click();
  await button("Подтвердить сдачу").click();
  await expect(page.getByText(/Результат появится/)).toBeVisible();
  expect(paperSent).toBe(true);
  expect(errors).toEqual([]);
});
