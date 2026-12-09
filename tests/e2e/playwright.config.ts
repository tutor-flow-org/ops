import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const apiPort = Number(process.env.TUTORFLOW_E2E_API_PORT ?? "8865");
const webPort = Number(process.env.TUTORFLOW_E2E_WEB_PORT ?? "4173");
if (
  ![apiPort, webPort].every((port) => Number.isInteger(port) && port >= 1024 && port <= 65535) ||
  apiPort === webPort
) {
  throw new Error("Недопустимые порты тестового стенда");
}
const baseURL = `http://127.0.0.1:${webPort}`;
const apiURL = `http://127.0.0.1:${apiPort}`;
const gracefulShutdown = { signal: "SIGTERM", timeout: 10_000 } as const;

export default defineConfig({
  forbidOnly: true,
  testDir: ".",
  workers: 2,
  testIgnore: ["cabinet-preview.spec.ts", /\/tests\/e2e\/frontend\//],
  reporter: [["list"], ["html", { outputFolder: "playwright-report/real", open: "never" }]],
  outputDir: "test-results/real",
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: [
    {
      command: "uv run --locked python -m tests.e2e_server",
      cwd: fileURLToPath(new URL("../../../backend/", import.meta.url)),
      url: `${apiURL}/health`,
      env: { TUTORFLOW_E2E_API_PORT: String(apiPort) },
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown,
    },
    {
      command: `npm run preview -- --port ${webPort}`,
      cwd: fileURLToPath(new URL("../../../frontend/", import.meta.url)),
      url: baseURL,
      reuseExistingServer: false,
      env: { TUTORFLOW_API_ORIGIN: apiURL },
      gracefulShutdown,
    },
  ],
});
