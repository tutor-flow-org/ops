import { assignmentShelf, reveal } from "../navigation";
import { expect, test } from "@playwright/test";

test("коллекции и повтор сохранения материала без повторной загрузки вложений @BR-101 @BR-102", async ({
  page,
}, testInfo) => {
  let collection = { id: "collection-1", title: "Исходная коллекция" };
  let failRename = true;
  let failSave = true;
  const uploads: string[] = [];
  const saves: Record<string, unknown>[] = [];
  const unexpected: string[] = [];
  let richTextRequested = false;
  page.on("request", (request) => {
    if (request.url().includes("rich-text-content")) richTextRequested = true;
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const reply = (json: unknown, status = 200) =>
      route.fulfill({
        json,
        status,
        contentType: status >= 400 ? "application/problem+json" : "application/json",
      });
    if (request.method() === "GET") {
      if (path === "/me") return reply({ id: "teacher-1", roles: ["teacher"] });
      if (path === "/me/profile") return reply({ display_name: "Преподаватель", timezone: "UTC" });
      if (path === "/auth/csrf") return reply({ csrf_token: "synthetic-csrf" });
      if (path === "/assignment-collections")
        return reply({ items: [collection], next_after: null });
      if (path === "/assignments" || path === "/assignment-tests")
        return reply({ items: [], next_after: null });
    }
    if (request.method() === "PATCH" && path === "/assignment-collections/collection-1") {
      if (failRename) {
        failRename = false;
        return reply({ status: 503, code: "unavailable" }, 503);
      }
      collection = { ...collection, title: request.postDataJSON().title };
      return reply(collection);
    }
    if (request.method() === "POST" && path === "/assignment-files") {
      const filename = url.searchParams.get("filename")!;
      uploads.push(filename);
      return reply(
        { id: `file-${uploads.length}`, filename, size: 10, content_type: "text/plain" },
        201,
      );
    }
    if (request.method() === "POST" && path === "/assignments") {
      saves.push(request.postDataJSON());
      if (failSave) {
        failSave = false;
        return reply({ status: 503, code: "unavailable" }, 503);
      }
      return reply({ id: "material-1", ...request.postDataJSON(), files: [] }, 201);
    }
    unexpected.push(request.method() + " " + path);
    return reply({ status: 500, code: "unexpected_test_request" }, 500);
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(assignmentShelf ? "/teacher/tasks/mine?materials=1" : "/teacher/tasks/mine");
  await page.addStyleTag({ content: ".cabinet-preview-tools { display: none !important; }" });
  const rename = page.getByRole("button", {
    name: "Переименовать коллекцию Исходная коллекция",
    exact: true,
  });
  await reveal(page, "Мои материалы и коллекции", rename);
  await rename.click();
  await page
    .getByLabel("Новое название коллекции", { exact: true })
    .fill("Коллекция для повторения");
  await page.getByRole("button", { name: "Сохранить название", exact: true }).click();
  await expect(page.getByRole("alert").last()).toBeVisible();
  await expect(page.getByLabel("Новое название коллекции", { exact: true })).toHaveValue(
    "Коллекция для повторения",
  );
  await page.getByRole("button", { name: "Сохранить название", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Переименовать коллекцию Коллекция для повторения",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Новый материал", exact: true }).click();
  const form = page.getByRole("form", { name: "Новый учебный материал", exact: true });
  await form
    .getByRole("textbox", { name: "Условие задания", exact: true })
    .fill("**Условие** и $x^2$\n\n<script>window.injected=true</script>");
  expect(richTextRequested).toBe(false);
  await form.getByRole("button", { name: "Предпросмотр условия", exact: true }).click();
  const preview = form.getByRole("region", { name: "Предпросмотр условия", exact: true });
  await expect(preview.locator("strong")).toHaveText("Условие");
  await expect(preview.locator("math")).toHaveCount(1);
  expect(richTextRequested).toBe(true);
  await expect(preview.locator("script, img, iframe")).toHaveCount(0);
  await form.locator('input[type="file"]').setInputFiles([
    { name: "first.txt", mimeType: "text/plain", buffer: Buffer.from("first") },
    { name: "second.txt", mimeType: "text/plain", buffer: Buffer.from("second") },
  ]);
  await form.getByRole("button", { name: "Сохранить материал", exact: true }).click();
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(form.getByRole("textbox", { name: "Условие задания", exact: true })).toHaveValue(
    "**Условие** и $x^2$\n\n<script>window.injected=true</script>",
  );
  await expect(form.getByLabel("first.txt", { exact: true })).toBeChecked();
  await expect(form.getByLabel("second.txt", { exact: true })).toBeChecked();
  expect(uploads).toEqual(["first.txt", "second.txt"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await form.screenshot({ path: testInfo.outputPath("material-retry.png") });
  await form.getByRole("button", { name: "Сохранить материал", exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(uploads).toEqual(["first.txt", "second.txt"]);
  expect(saves.map((value) => value.file_ids)).toEqual([
    ["file-1", "file-2"],
    ["file-1", "file-2"],
  ]);
  expect(await page.evaluate(() => Object.hasOwn(window, "injected"))).toBe(false);
  expect(unexpected).toEqual([]);
});
