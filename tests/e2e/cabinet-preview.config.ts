import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

const port = Number(process.env.TUTORFLOW_E2E_PREVIEW_PORT ?? "4175");
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Недопустимый порт просмотра");
}
const origin = `http://127.0.0.1:${port}`;

// Проверка frontend на локальных HTTP-фикстурах, без PostgreSQL.
export default defineConfig({
  ...config,
  testIgnore: [],
  testMatch: "cabinet-preview.spec.ts",
  workers: 1,
  reporter: [["list"], ["html", { outputFolder: "playwright-report/preview", open: "never" }]],
  outputDir: "test-results/preview",
  use: { ...config.use, baseURL: origin },
  webServer: {
    command: `npm run dev:preview -- --port ${port} --strictPort`,
    cwd: fileURLToPath(new URL("../../../frontend/", import.meta.url)),
    url: origin,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
});
