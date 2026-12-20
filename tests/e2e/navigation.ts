import { expect, type Locator, type Page } from "@playwright/test";

export const selfBookingEnabled = process.env.VITE_SELF_BOOKING === "1";
export const personalBlocksTitle = selfBookingEnabled
  ? "Подробнее: личные блоки и запись"
  : "Личные блоки";

// Support the transition from standalone panels to the same panels inside a disclosure.
export async function reveal(page: Page, title: string, target: Locator) {
  if (title === "Подключения к преподавателям") {
    await page.getByRole("button", { name: /^Аккаунт:/ }).click();
    await page.getByRole("menuitem", { name: title, exact: true }).click();
    await expect(target).toBeVisible();
    return;
  }
  const details = page.getByText(title, { exact: true });
  await expect(details.or(target).filter({ visible: true }).first()).toBeVisible();
  if (!(await target.isVisible())) {
    await details.click();
  }
  await expect(target).toBeVisible();
}

export async function openProfile(page: Page) {
  const direct = page.getByRole("link", { name: "Настроить профиль" });
  const account = page.getByRole("button", { name: /^Аккаунт:/ });
  await expect(direct.or(account).filter({ visible: true }).first()).toBeVisible();
  if (await direct.isVisible()) {
    await direct.click();
  } else {
    await account.click();
    await page.getByRole("menuitem", { name: "Настройки профиля", exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "Настроить профиль" })).toBeVisible();
}
