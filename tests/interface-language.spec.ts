import { expect, test } from "@playwright/test";

test("desktop detects the system language only when no interface preference is saved", async ({ page }) => {
  let systemLanguage = "en";
  let checks = 0;
  await page.exposeFunction("readSystemLanguage", () => {
    checks += 1;
    return systemLanguage;
  });
  await page.addInitScript(() => {
    const app = window as Window & { readSystemLanguage: () => Promise<string> };
    Object.assign(app, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        transformCallback: () => 1,
        invoke: async (command: string) => command === "system_interface_language" ? app.readSystemLanguage() : null,
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
  expect(checks).toBe(1);

  systemLanguage = "fa";
  await page.reload();
  await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
  expect(checks).toBe(1);

  await page.evaluate(() => localStorage.removeItem("shahsavar.interface-language"));
  await page.reload();
  await expect(page.getByRole("button", { name: "باز کردن فایل" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(checks).toBe(2);
});

test.describe("browser with an unsupported language", () => {
  test.use({ locale: "de-DE" });

  test("falls back to English on first launch", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });
});
