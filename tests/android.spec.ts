import { expect, test } from "@playwright/test";

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/130.0.0.0",
  viewport: { width: 360, height: 740 },
  hasTouch: true,
});

test("Android opens a local Markdown file without desktop commands", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { isTauri: true, __TAURI_INTERNALS__: {} });
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/android/);
  const picker = page.waitForEvent("filechooser");
  await page.locator("#open-file").tap();
  await (await picker).setFiles({
    name: "نمونه.MD",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("# سلام\n\nHello Android"),
  });
  await expect(page.locator("#preview h1")).toHaveText("سلام");
  await expect(page.locator("#preview p")).toHaveText("Hello Android");
  await expect(page.locator("#open-recent")).toBeHidden();
  await expect(page.locator("#export-pdf")).toHaveJSProperty("hidden", true);
  await page.locator("#web-file-picker").setInputFiles({
    name: "invalid.txt", mimeType: "text/plain", buffer: Buffer.from("# Wrong"),
  });
  await expect(page.locator("#status")).not.toBeEmpty();
  await expect(page.locator("#preview h1")).toHaveText("سلام");
});
