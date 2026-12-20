import { personalBlocksTitle, openProfile, reveal } from "./navigation";
import { expect, test } from "@playwright/test";

test("преподаватель регистрируется, настраивает профиль и создаёт личный блок @BR-002 @BR-003 @BR-004 @BR-005 @BR-076 @BR-021 @BR-022 @BR-028 @BR-029 @BR-038 @BR-039", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const email = `uc001-${Date.now()}@example.com`;
  const password = "длинный пароль преподавателя";
  await page.goto("/");
  await page.getByLabel("Почта", { exact: true }).fill(email);
  await page.getByRole("checkbox", { name: /Принимаю/ }).check();
  await page.getByRole("button", { name: "Получить код", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Введите код" })).toBeVisible();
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
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Создать аккаунт", exact: true }).click();
  await page.getByRole("button", { name: "Перейти в кабинет" }).click();
  await expect(page.getByRole("heading", { name: "Сегодня в работе" })).toBeVisible();
  await openProfile(page);
  await page.getByRole("button", { name: "Настроить профиль" }).click();
  await expect(page.getByLabel("Отображаемое имя")).toHaveValue("");
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  await page.getByRole("button", { name: "Настроить профиль" }).click();
  await page.getByLabel("Отображаемое имя").fill("Анна");
  await page.getByLabel("Часовой пояс").selectOption("Asia/Krasnoyarsk");
  await page.getByRole("button", { name: "Сохранить профиль" }).click();
  await expect(page.getByText("Профиль сохранён.", { exact: true })).toBeVisible();
  await page.goto("/teacher/schedule");
  await reveal(page, personalBlocksTitle, page.getByLabel("Дата и время", { exact: true }));
  await page.getByLabel("Дата и время", { exact: true }).fill("2026-12-01T10:00");
  await page.getByRole("button", { name: "Добавить личный блок" }).click();
  const blocks = page.getByRole("list", { name: "Созданные блоки" });
  // Сервер может вернуть тот же момент в UTC или с локальным смещением.
  const expectBlockStart = () =>
    expect
      .poll(async () => Date.parse((await blocks.locator("time").getAttribute("datetime")) ?? ""))
      .toBe(Date.parse("2026-12-01T03:00:00Z"));
  await expectBlockStart();
  await expect(blocks.locator("time")).toContainText("10:00");
  await expect(blocks).toContainText(/Красноярск|Asia\/Krasnoyarsk/);
  const second = await page.context().newPage();
  await second.goto("/teacher/settings");
  await second.getByRole("button", { name: "Настроить профиль" }).click();
  await expect(second.getByLabel("Отображаемое имя")).toHaveValue("Анна");
  await page.goto("/teacher/settings");
  await page.getByRole("button", { name: "Настроить профиль" }).click();
  await page.getByLabel("Отображаемое имя").fill("Анна Смирнова");
  await page.getByRole("button", { name: "Сохранить профиль" }).click();
  await expect(page.getByRole("heading", { name: "Анна Смирнова" })).toBeVisible();
  await second.getByLabel("Часовой пояс").selectOption("UTC");
  await second.getByRole("button", { name: "Сохранить профиль" }).click();
  await expect(second.getByRole("heading", { name: "Анна Смирнова" })).toBeVisible();
  await second.route("**/api/v1/me/calendar-blocks?*", (route) => route.abort());
  await second.goto("/teacher/schedule");
  await reveal(
    second,
    personalBlocksTitle,
    second.getByRole("button", { name: "Загрузить блоки" }),
  );
  await expect(second.getByRole("button", { name: "Загрузить блоки" })).toBeVisible();
  await second.close();
  await page.getByRole("button", { name: /^Аккаунт:/ }).click();
  await page.getByRole("menuitem", { name: "Выйти" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(page.getByRole("heading", { name: "Создайте кабинет" })).toBeVisible();
  await page.goto("/#login");
  await page.getByLabel("Почта, телефон или логин ребёнка").fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).last().click();
  await expect(page.getByRole("button", { name: "Аккаунт: Анна Смирнова" })).toBeVisible();
  await page.goto("/teacher/schedule");
  await reveal(page, personalBlocksTitle, page.getByLabel("Дата и время", { exact: true }));
  await expectBlockStart();
  await page.getByRole("button", { name: "Изменить блок" }).click();
  await expect(page.getByLabel("Дата и время", { exact: true })).toHaveValue("2026-12-01T03:00");
  await page.getByLabel("Длительность в минутах").fill("75");
  await page.getByRole("button", { name: "Сохранить блок" }).click();
  await expect(blocks).toContainText("75 мин");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Удалить блок" }).click();
  await expect(blocks).toHaveCount(0);
  await test.step("Учебный профиль, группа и серия на настоящем API", async () => {
    await page.goto("/teacher/students");
    for (const name of ["Анна Группа", "Иван Группа"]) {
      await page.getByRole("button", { name: "Добавить ученика", exact: true }).first().click();
      await page.getByRole("dialog").getByLabel("Имя", { exact: true }).fill(name);
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Сохранить", exact: true })
        .click();
      await expect(
        page.getByRole("dialog").getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      if (name === "Анна Группа") {
        const profiles = page.getByRole("region", { name: "Учебные профили" });
        await reveal(page, "Подробнее: учебные профили и управление карточкой", profiles);
        await profiles.getByRole("button", { name: "Добавить профиль" }).click();
        await profiles.getByLabel("Предмет", { exact: true }).fill("Алгебра");
        await profiles.getByLabel("Цена за занятие, ₽").fill("850,25");
        await profiles.getByRole("button", { name: "Сохранить профиль" }).click();
        await expect(profiles.getByText("850,25 ₽ за занятие")).toBeVisible();
      }
      await page.goto("/teacher/students");
    }
    await page.goto("/teacher/groups");
    await page.getByRole("button", { name: "Новая группа" }).click();
    await page.getByLabel("Название", { exact: true }).fill("Математика E2E");
    await page.getByRole("button", { name: "Создать", exact: true }).click();
    const editor = page.getByRole("region", { name: "Редактор группы" });
    await expect(editor.getByText("Общая стоимость занятия: 0,00 ₽")).toBeVisible();
    const add = editor
      .locator("form")
      .filter({ has: page.getByRole("button", { name: "Добавить", exact: true }) });
    for (const [name, amount, total] of [
      ["Анна Группа", "700,25", "700,25"],
      ["Иван Группа", "499,75", "1200,00"],
    ]) {
      await add.getByLabel("Ученик", { exact: true }).selectOption({ label: name });
      await add.getByLabel("Цена за занятие, ₽").fill(amount);
      await add.getByRole("button", { name: "Добавить", exact: true }).click();
      await expect(editor.getByText(`Общая стоимость занятия: ${total} ₽`)).toBeVisible();
    }
    const date = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
    await page.goto(`/teacher/schedule?view=week&date=${date}`);
    await page.getByRole("button", { name: "Урок", exact: true }).click();
    const lesson = page.getByRole("dialog");
    await lesson.getByLabel("Группа (необязательно)").selectOption({ label: "Математика E2E" });
    await lesson.getByLabel("Тема урока").fill("Групповая алгебра");
    await lesson.getByLabel("Дата", { exact: true }).fill(date);
    await lesson.getByLabel("Время", { exact: true }).fill("12:00");
    await lesson.getByRole("checkbox", { name: "Повторять каждую неделю" }).check();
    await lesson.getByLabel(/Сколько уроков/).fill("3");
    await lesson.getByRole("button", { name: "Поставить 3 урока" }).click();
    await expect(lesson).not.toBeVisible();
    await page.getByRole("button", { name: /Математика E2E.*12:00/ }).click();
    await expect(lesson.getByText("Анна Группа", { exact: true })).toBeVisible();
    await expect(lesson.getByText("Иван Группа", { exact: true })).toBeVisible();
    await lesson.getByRole("button", { name: "Управление серией" }).click();
    const series = lesson.getByRole("region", { name: "Управление серией" });
    await series.getByRole("button", { name: "Пауза", exact: true }).click();
    const pause = new Date(Date.now() + 8 * 86400_000).toISOString().slice(0, 10);
    await series.getByLabel("Начало паузы", { exact: true }).fill(`${pause}T00:00`);
    await series.getByRole("button", { name: "Рассчитать последствия" }).click();
    await expect(series.getByText(/^Затронуто подготовленных занятий: 2\./)).toBeVisible();
    await series.getByRole("button", { name: "Подтвердить операцию" }).click();
    await expect(series.getByRole("button", { name: "Возобновить", exact: true })).toBeVisible();
  });
});
