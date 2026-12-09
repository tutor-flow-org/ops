import { defineConfig } from "@playwright/test";

// Явная проверка собственного локального DEV со SMTP, без условных skip.
function localOrigin(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Укажите ${name} для локального DEV`);
  const url = new URL(value);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.protocol !== "http:") {
    throw new Error(`${name}: разрешён только локальный HTTP`);
  }
  return url.origin;
}
const baseURL = localOrigin("TUTORFLOW_TEST_WEB_URL");
localOrigin("TUTORFLOW_TEST_MAILPIT");

export default defineConfig({
  testDir: ".",
  testMatch: "invitations.spec.ts",
  workers: 1,
  forbidOnly: true,
  use: { baseURL, trace: "retain-on-failure" },
  outputDir: "test-results/mailpit",
});
