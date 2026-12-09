import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const livePort = Number(process.env.TUTORFLOW_E2E_WEB_PORT ?? "4173");
const demoPort = Number(process.env.TUTORFLOW_E2E_DEMO_PORT ?? "4174");
if (
  ![livePort, demoPort].every((port) => Number.isInteger(port) && port >= 1024 && port <= 65535) ||
  livePort === demoPort
) {
  throw new Error("Недопустимые порты frontend");
}
const liveURL = `http://127.0.0.1:${livePort}`;
const demoURL = `http://127.0.0.1:${demoPort}`;
const cwd = fileURLToPath(new URL("../../../frontend/", import.meta.url));

export default defineConfig({
  forbidOnly: true,
  testDir: "./frontend",
  workers: 1,
  reporter: [["list"], ["html", { outputFolder: "playwright-report/frontend", open: "never" }]],
  outputDir: "test-results/frontend",
  use: { trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "mock", testIgnore: "demo.spec.ts", use: { baseURL: liveURL } },
    { name: "demo", testMatch: "demo.spec.ts", use: { baseURL: demoURL } },
  ],
  webServer: [
    {
      command: `npm run preview -- --port ${livePort}`,
      cwd,
      url: liveURL,
      reuseExistingServer: false,
    },
    {
      command: `npm run preview -- --port ${demoPort} --outDir .artifacts/demo-dist`,
      cwd,
      url: demoURL,
      reuseExistingServer: false,
      env: { TUTORFLOW_API_ORIGIN: "http://127.0.0.1:1" },
    },
  ],
});
