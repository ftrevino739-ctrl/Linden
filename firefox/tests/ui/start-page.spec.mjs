import { test, expect } from "@playwright/test";

async function openStartPage(page) {
  await page.goto("/index.html");
  await expect(page.locator("main.linden")).toBeVisible();
  await expect(page.locator("#search-form")).toBeVisible();
  await expect(page.locator("#query")).toBeVisible();
}

test("Linden desktop home contains only its mark and one search field", async ({ page }, testInfo) => {
  await openStartPage(page);

  await expect(page.locator(".mark")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar" })).toBeVisible();
  await expect(page.locator("#search-form button")).toHaveCount(1);
  await expect(page.locator("input")).toHaveCount(1);
  await expect(page.locator("h1, h2, h3, nav, aside, footer, article")).toHaveCount(0);
  await expect(page.locator("#results")).toBeEmpty();

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);

  const screenshot = testInfo.outputPath("linden-start-desktop.png");
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach("portada-escritorio", { path: screenshot, contentType: "image/png" });
});

test("Linden mobile home contains only the mark and search field without horizontal overflow", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStartPage(page);

  await expect(page.locator(".mark")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar" })).toBeVisible();
  await expect(page.locator("#search-form button")).toHaveCount(1);
  await expect(page.locator("input")).toHaveCount(1);
  await expect(page.locator("h1, h2, h3, nav, aside, footer, article")).toHaveCount(0);

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);

  const screenshot = testInfo.outputPath("linden-start-mobile.png");
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach("portada-movil", { path: screenshot, contentType: "image/png" });
});

test("Linden search renders real gateway results and rejects unsafe destinations", async ({ page }) => {
  await page.route("http://127.0.0.1:8787/api/search**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "Access-Control-Allow-Origin": "*" },
    body: JSON.stringify({
      total: 2,
      results: [
        {
          title: "Resultado válido",
          url: "https://search.example.test/result",
          content: "Enlace HTTPS de prueba"
        },
        {
          title: "Resultado con destino rechazado",
          url: "javascript:alert(document.domain)",
          content: "Este destino no debe ser navegable"
        }
      ]
    })
  }));

  await openStartPage(page);
  await page.getByRole("searchbox", { name: "Buscar" }).fill("linden");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());

  await expect(page.locator(".result")).toHaveCount(2);
  const safeLink = page.locator(".result").nth(0).locator("a");
  await expect(safeLink).toHaveAttribute("href", "https://search.example.test/result");
  await expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");

  const rejectedLink = page.locator(".result").nth(1).locator("a");
  await expect(rejectedLink).toHaveAttribute("aria-disabled", "true");
  expect(await rejectedLink.getAttribute("href")).toBeNull();
});
