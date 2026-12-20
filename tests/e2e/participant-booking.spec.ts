import { studentTimetable, selfBookingEnabled, personalBlocksTitle, reveal } from "./navigation";
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

async function register(page: Page, request: APIRequestContext, email: string, name: string) {
  await page.getByLabel("Почта", { exact: true }).fill(email);
  await page.getByRole("checkbox", { name: /Принимаю/ }).check();
  await page.getByRole("button", { name: "Получить код", exact: true }).click();
  let code = "";
  await expect
    .poll(async () => {
      const response = await request.get(
        `http://127.0.0.1:${process.env.TUTORFLOW_E2E_API_PORT ?? "8865"}/__e2e/code`,
        {
          params: { kind: "email", contact: email },
        },
      );
      if (!response.ok()) return "";
      code = ((await response.json()) as { code: string }).code;
      return code;
    })
    .toMatch(/^\d{8}$/);
  await page.getByRole("textbox", { name: "Цифра 1", exact: true }).fill(code);
  await page.getByLabel(/Как к вам обращаться/).fill(name);
  await page.getByLabel("Пароль", { exact: true }).fill("длинный пароль для сквозного теста");
  await page.getByRole("button", { name: "Создать аккаунт", exact: true }).click();
}

/** Следующий понедельник: слот гарантированно в будущем, независимо от дня запуска. */
function nextMonday() {
  const date = new Date();
  const days = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test("назначение занятия, доступность самозаписи и запрос отмены @BR-005 @BR-007 @BR-098 @BR-065 @BR-066 @BR-067 @BR-068 @BR-045 @BR-046", async ({
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const teacherContext = await browser.newContext({ baseURL, timezoneId: "UTC" });
  const studentContext = await browser.newContext({ baseURL, timezoneId: "UTC" });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  const suffix = randomUUID();
  const teacherName = "Анна Запись";
  const studentName = "Иван Запись";
  const day = nextMonday();
  try {
    await teacher.goto("/");
    await register(teacher, request, `booking-teacher-${suffix}@example.com`, teacherName);
    await teacher.getByRole("button", { name: "Перейти в кабинет" }).click();
    await expect(teacher.getByRole("heading", { name: "Сегодня в работе" })).toBeVisible();
    await teacher.goto("/teacher/students");
    await teacher.getByRole("button", { name: "Добавить ученика", exact: true }).first().click();
    await teacher.getByRole("dialog").getByLabel("Имя", { exact: true }).fill(studentName);
    await teacher
      .getByRole("dialog")
      .getByRole("button", { name: "Сохранить", exact: true })
      .click();
    await teacher
      .getByRole("dialog")
      .getByRole("button", { name: "Пригласить ученика", exact: true })
      .click();
    const link = teacher.getByLabel("Ссылка для приглашения", { exact: true });
    await expect(link).toHaveValue(/\/invite#token=/);
    await student.goto(await link.inputValue());
    await expect(student.getByRole("heading", { name: "Приглашение для ученика" })).toBeVisible();
    await register(student, request, `booking-student-${suffix}@example.com`, studentName);
    await expect(student).toHaveURL(/\/student$/);
    await reveal(
      student,
      "Подключения к преподавателям",
      student.getByRole("link", { name: new RegExp(teacherName) }),
    );

    const schedule = student.getByRole("region", { name: "Расписание" });
    if (selfBookingEnabled) {
      await teacher.goto("/teacher/schedule");
      await reveal(
        teacher,
        personalBlocksTitle,
        teacher.getByRole("region", { name: "Свободное время и запись" }),
      );
      const availability = teacher.getByRole("region", { name: "Свободное время и запись" });
      await availability.getByRole("button", { name: "Опубликовать время" }).click();
      const form = availability.getByRole("form", { name: "Публикация времени" });
      await form.getByLabel("Начало", { exact: true }).fill(`${day}T14:00`);
      await form.getByLabel("Конец", { exact: true }).fill(`${day}T15:00`);
      await form.getByRole("button", { name: "Добавить интервал" }).click();
      await form.getByLabel("Цена, ₽").fill("750");
      await form.getByLabel("Режим записи").selectOption("approval");
      await form.getByLabel("Все подключённые ученики").uncheck();
      await form.getByLabel(studentName, { exact: true }).check();
      await form.getByRole("button", { name: "Сохранить публикацию" }).click();
      await expect(availability.getByText("Публикация сохранена.", { exact: true })).toBeVisible();
      await expect(
        availability.getByRole("article").filter({ hasText: "Активная публикация" }),
      ).toContainText(studentName);

      await student.getByRole("link", { name: "Расписание", exact: true }).click();
      await schedule.getByRole("button", { name: "Следующая неделя" }).click();
      await schedule.getByRole("button", { name: "Запись и удобные часы", exact: true }).click();
      await expect(
        schedule.getByText("На этой неделе занятий нет.", { exact: true }),
      ).toBeVisible();
      const slot = schedule.getByRole("button", { name: "Выбрать слот", exact: true });
      await expect(slot).toHaveCount(1);
      await slot.click();
      await expect(schedule.getByText(/Записаться на .*14:00.*750/)).toBeVisible();
      await schedule.getByRole("button", { name: "Подтвердить запись", exact: true }).click();
      await expect(schedule.getByText("Ожидает решения", { exact: true }).first()).toBeVisible();
      await expect(
        schedule.getByText("На этой неделе занятий нет.", { exact: true }),
      ).toBeVisible();
      await expect(slot).toHaveCount(0);

      await teacher.reload();
      await reveal(
        teacher,
        personalBlocksTitle,
        teacher.getByRole("region", { name: "Свободное время и запись" }),
      );
      const booking = availability
        .getByRole("article")
        .filter({ hasText: studentName })
        .filter({ hasText: "Ожидает решения" });
      await expect(booking).toBeVisible();
      await booking.getByRole("button", { name: "Принять запись", exact: true }).click();
      await expect(
        availability
          .getByRole("article")
          .filter({ hasText: studentName })
          .filter({ hasText: "Подтверждена" }),
      ).toBeVisible();

      await student.reload();
      await expect(student.getByRole("region", { name: "Расписание" })).toBeVisible();
      await schedule.getByRole("button", { name: "Следующая неделя" }).click();
      await schedule.getByRole("button", { name: "Запись и удобные часы", exact: true }).click();
      await expect(schedule.getByText(/14:00.*Запись подтверждена/)).toBeVisible();
      await expect(slot).toHaveCount(0);
    } else {
      await teacher.goto("/teacher/schedule#teacher-availability");
      await reveal(
        teacher,
        personalBlocksTitle,
        teacher.getByLabel("Дата и время", { exact: true }),
      );
      await expect(teacher.getByRole("region", { name: "Свободное время и запись" })).toHaveCount(
        0,
      );
      await teacher.keyboard.press("Escape");
      await teacher.getByRole("button", { name: "Урок", exact: true }).first().click();
      const form = teacher.getByRole("dialog", { name: "Новый урок", exact: true });
      await form.getByRole("combobox", { name: "Ученик", exact: true }).click();
      await teacher.getByRole("option", { name: studentName, exact: true }).click();
      await form.getByLabel("Стоимость урока, ₽").fill("750");
      await form.getByLabel("Дата", { exact: true }).fill(day);
      await form.getByLabel("Время", { exact: true }).fill("14:00");
      await form.getByRole("button", { name: "Поставить урок", exact: true }).click();
      await expect(form).toHaveCount(0);
      await student.getByRole("link", { name: "Расписание", exact: true }).click();
      await schedule.getByRole("button", { name: "Следующая неделя" }).click();
      await expect(schedule.getByRole("button", { name: "Запись и удобные часы" })).toHaveCount(0);
    }
    const lesson = studentTimetable
      ? schedule
          .getByRole("article", { name: "Занятие" })
          .filter({ hasText: /14:00/ })
          .filter({ hasText: "60 мин" })
      : schedule.getByRole("listitem").filter({ hasText: /14:00/ }).filter({ hasText: "60 мин" });
    await expect(lesson).toContainText("Запланирован");
    // Запрос отмены не меняет занятие до решения преподавателя.
    if (studentTimetable) {
      await lesson.getByRole("button", { name: "Запросить отмену" }).click();
      const requestDialog = student.getByRole("dialog", { name: "Отмена урока" });
      await requestDialog.getByLabel("Сообщение преподавателю").fill("Перенос планов E2E");
      await requestDialog.getByRole("button", { name: "Отправить запрос" }).click();
      await expect(requestDialog).toHaveCount(0);
    } else {
      await lesson.getByRole("button", { name: "Запросы и серия" }).click();
      await lesson.getByLabel("Действие", { exact: true }).selectOption("cancel");
      await lesson.getByLabel("Причина (необязательно)").fill("Перенос планов E2E");
      await lesson.getByRole("button", { name: "Отправить запрос" }).click();
    }
    await expect(
      lesson.getByText(studentTimetable ? "Отмена, Ожидает решения" : "Отмена · Ожидает решения", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(lesson).toContainText("Запланирован");
    // Отзыв автором проверяет BR-045 без зависимости от отдельной панели решения.
    await lesson.getByRole("button", { name: "Отозвать запрос" }).click();
    await expect(
      lesson.getByText(studentTimetable ? "Отмена, Отозван" : "Отмена · Отозван", { exact: true }),
    ).toBeVisible();
    await expect(lesson).toContainText("Запланирован");
    if (!selfBookingEnabled) {
      await teacher.goto(`/teacher/schedule?view=week&date=${day}`);
      await teacher.getByRole("button", { name: /Иван.*14:00/ }).click();
      await teacher.getByRole("button", { name: "Перенести", exact: true }).click();
      const move = teacher.getByRole("dialog", { name: "Перенести урок", exact: true });
      await move.getByLabel("Время", { exact: true }).fill("15:00");
      await move.getByRole("button", { name: "Сохранить новое время" }).click();
      await expect(move).toHaveCount(0);
      await teacher.keyboard.press("Escape");
      await teacher.getByRole("button", { name: /Иван.*15:00/ }).click();
      const cancelButton = teacher.getByRole("button", { name: "Отменить урок", exact: true });
      await cancelButton.click();
      const cancel = teacher.getByRole("dialog", { name: "Отменить урок?", exact: true });
      await cancel.getByLabel(/Причина отмены/).fill("Перенос планов");
      await cancel.getByRole("button", { name: "Отменить урок", exact: true }).click();
      await expect(cancel).toHaveCount(0);
      await teacher.getByRole("button", { name: "Восстановить урок", exact: true }).click();
      await expect(cancelButton).toBeVisible();
    }
  } finally {
    await Promise.all([teacherContext.close(), studentContext.close()]);
  }
});
