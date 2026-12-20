import { expect, type APIRequestContext, type Page } from "@playwright/test";

export async function register(
  page: Page,
  request: APIRequestContext,
  email: string,
  name: string,
) {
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
