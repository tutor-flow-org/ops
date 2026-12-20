import { existsSync, readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";

// Пока CI собирает соседние репозитории из main, поддерживаем также клиент до появления флага.
export const studentLibrary = existsSync(
  new URL("../../../frontend/src/features/learner/materials/student-materials.tsx", import.meta.url),
);
export const studentPractice = existsSync(
  new URL("../../../frontend/src/features/learner/assignments/russian-practice.tsx", import.meta.url),
);
export const studentTimetable = existsSync(
  new URL("../../../frontend/src/features/learner/schedule/student-schedule.tsx", import.meta.url),
);
export const studentNextStep = existsSync(
  new URL("../../../frontend/src/features/learning/model/next-step.ts", import.meta.url),
);
export const assignmentShelf = existsSync(
  new URL("../../../frontend/src/features/assignments/ui/tests/issued-works.tsx", import.meta.url),
);
export const legacyBooking = !readFileSync(
  new URL("../../../frontend/src/config/env.ts", import.meta.url),
  "utf8",
).includes("VITE_SELF_BOOKING");
export const selfBookingEnabled = legacyBooking || process.env.VITE_SELF_BOOKING === "1";
export const personalBlocksTitle = selfBookingEnabled
  ? "Подробнее: личные блоки и запись"
  : "Личные блоки";

// Support the transition from standalone panels to the same panels inside a disclosure.
export async function reveal(page: Page, title: string, target: Locator) {
  if (studentNextStep && title === "Подключения к преподавателям") {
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
