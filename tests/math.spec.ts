import { expect, test } from "@playwright/test";

test("LaTeX is opt-in, loads on demand and keeps formulas isolated from Persian text", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => {
    if (/\/(?:math\.ts|katex\.js)(?:\?|$)/.test(request.url())) requests.push(request.url());
  });
  const source = String.raw`فرمول $E=mc^2$ در متن و \(x^2\) هم در همین سطر.

$$
\frac{1}{3}
$$

\[a^2+b^2=c^2\]

$\undefinedFormula{x}$

${"`$literal$`"}

Price is $5 and $10.`;
  const openText = (content: string) => page.locator("#web-file-picker").setInputFiles({
    name: "test.md", mimeType: "text/markdown", buffer: Buffer.from(content),
  });
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printMath = String(document.querySelectorAll(".pdf-document [data-math-rendered]").length);
    };
  });
  await page.goto("/");
  await openText(source);
  const menu = page.locator("#reading-settings > summary");
  const setting = page.locator("#reading-latex");
  const formulas = page.locator("#preview [data-math]");
  await menu.click();
  await expect(setting).not.toBeChecked();
  await expect(formulas).toHaveCount(5);
  await expect(formulas.first()).toHaveText("$E=mc^2$");
  expect(requests).toEqual([]);
  await setting.check();
  await expect(page.locator("#preview [data-math-rendered] .katex")).toHaveCount(4);
  await expect(formulas.first().locator(".katex")).toBeVisible();
  await expect(page.locator("#preview p").first()).toHaveAttribute("dir", "rtl");
  await expect(formulas.first()).toHaveAttribute("dir", "ltr");
  await expect(formulas.last()).toHaveText("$\\undefinedFormula{x}$");

  await menu.click();
  await page.locator("#more-actions > summary").click();
  await page.locator("#export-pdf").click();
  await expect(page.locator("html")).toHaveAttribute("data-print-math", "4");
  await page.reload();
  await expect(setting).toBeChecked();
  requests.length = 0;
  await openText("Only ordinary text.");
  await expect(page.locator("#preview p")).toHaveText("Only ordinary text.");
  expect(requests).toEqual([]);
  await openText(source);
  await expect(formulas.first().locator(".katex")).toBeVisible();
  await menu.click();
  await setting.uncheck();
  await expect(formulas.first().locator(".katex")).toBeHidden();
  await expect(formulas.first().locator("span").first()).toHaveText("$E=mc^2$");
});
