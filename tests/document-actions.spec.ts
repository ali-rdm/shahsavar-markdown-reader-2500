import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("the More menu switches and remembers the language without replacing the document", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "خواندن سند نمونه" }).click();
  const document = page.locator("#preview");
  const source = await document.innerText();
  await page.getByLabel("گزینه‌های بیشتر", { exact: true }).click();
  await page.getByLabel("زبان رابط").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
  await expect(document.getByRole("button", { name: "Copy code" }).first()).toBeVisible();
  expect(await document.innerText()).toBe(source.replaceAll("کپی کد", "Copy code"));
  await page.reload();
  await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
  await page.getByLabel("More options", { exact: true }).click();
  await page.getByLabel("Interface language").selectOption("fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("گزینه‌های بیشتر", { exact: true })).toBeFocused();
});

test("pasted content saves as raw Markdown and PDF uses the document-only print layout", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => { document.documentElement.dataset.printRequested = "true"; };
  });
  await page.goto("/");
  const more = page.getByLabel("گزینه‌های بیشتر", { exact: true });
  const pdf = page.locator("#export-pdf");
  await more.click();
  await expect(pdf).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "چسباندن متن" }).click();
  const raw = "# یادداشت\n\n**متن اصلی**\n\n```js\nconsole.log('hello')\n```\n";
  await page.getByRole("textbox").fill(raw);
  await page.getByRole("button", { name: "نمایش متن" }).click();
  const save = page.getByRole("button", { name: "ذخیرهٔ Markdown" });
  const pending = page.waitForEvent("download");
  await save.click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("pasted-text.md");
  expect(await readFile(await download.path(), "utf8")).toBe(raw);
  await more.click();
  await pdf.click();
  await expect(page.locator("html")).toHaveAttribute("data-print-requested", "true");
  await expect(pdf).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "یادداشت" })).toBeVisible();
  await expect(page.locator(".app-bar")).toBeHidden();
  await expect(page.locator("#document-contents")).toBeHidden();
  await expect(page.locator(".code-bar")).toBeHidden();
  await expect(page.locator(".code-block pre")).toHaveCSS("white-space", "pre-wrap");
  await expect(page.locator(".code-block pre")).toHaveCSS("overflow-x", "visible");
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "سند نمونه", exact: true }).click();
  await expect(save).toBeHidden();
});

test("the desktop PDF action invokes native export and handles cancellation", async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    window.print = () => { throw new Error("Desktop export must not open the print dialog"); };
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        transformCallback: () => 1,
        invoke: async (command: string, args?: { name: string }) => {
          if (command !== "export_pdf") return null;
          document.documentElement.dataset.exportName = args?.name;
          return ++attempts > 1;
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "خواندن سند نمونه" }).click();
  const more = page.locator("#more-actions > summary");
  await more.click();
  await page.locator("#export-pdf").click();
  await expect(page.locator("html")).toHaveAttribute("data-export-name", "mixed-persian-english.md");
  await expect(page.locator("#status")).toBeEmpty();
  await more.click();
  await page.locator("#export-pdf").click();
  await expect(page.locator("#status")).toHaveText("فایل PDF ذخیره شد.");
});

test("macOS supplies WebKit with the full capture bounds and restores reading after cancellation", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15" });
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        transformCallback: () => 1,
        invoke: async (command: string, args?: { captureWidth: number; captureHeight: number }) => {
          if (command !== "export_pdf") return null;
          const printDocument = document.querySelector<HTMLElement>(".pdf-document")!;
          const ending = printDocument.querySelector("h2:last-of-type")!;
          const toolbar = document.querySelector<HTMLElement>(".app-bar")!;
          document.documentElement.dataset.captureVerified = String(
            args?.captureWidth === Math.ceil(document.body.getBoundingClientRect().width) &&
            args.captureHeight > innerHeight &&
            args.captureHeight >= ending.getBoundingClientRect().bottom &&
            getComputedStyle(toolbar).display === "none" &&
            getComputedStyle(printDocument).display === "block",
          );
          return false;
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "خواندن سند نمونه" }).click();
  await page.locator("#more-actions > summary").click();
  await page.locator("#export-pdf").click();
  await expect(page.locator("html")).toHaveAttribute("data-capture-verified", "true");
  await expect(page.locator(".pdf-document")).toHaveCount(0);
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.locator(".app-bar")).toBeVisible();
});

test("PDF renders Mermaid with the reading preference off and includes the end of the document", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      const printDocument = document.querySelector(".pdf-document")!;
      const images = [...printDocument.querySelectorAll<HTMLImageElement>(".pdf-diagram img")];
      document.documentElement.dataset.printDiagrams = String(images.filter(image => image.naturalWidth > 0).length);
      document.documentElement.dataset.printLastHeading = printDocument.querySelector("h2:last-of-type")?.textContent ?? "";
    };
  });
  await page.goto("/");
  await page.locator("#web-file-picker").setInputFiles({
    name: "architecture.md",
    mimeType: "text/markdown",
    buffer: Buffer.from([
      "# Architecture",
      "```mermaid\ngraph TD\n  Reader --> PDF\n```",
      "```mermaid\nsequenceDiagram\n  Reader->>PDF: Export&lt;Document&gt;\n```",
      "## End of document",
    ].join("\n\n")),
  });
  await expect(page.locator("#preview pre")).toHaveCount(2);
  await page.locator("#more-actions > summary").click();
  await page.locator("#export-pdf").click();
  await expect(page.locator("html")).toHaveAttribute("data-print-diagrams", "2");
  await expect(page.locator("html")).toHaveAttribute("data-print-last-heading", "End of document");
  await expect(page.locator(".pdf-document")).toHaveCount(0);
  await expect(page.locator("#preview pre")).toHaveCount(2);
});
