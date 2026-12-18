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

test("Linden new-tab search sends text to the first-party Pages route", async ({ page }) => {
  let localSearchRequests = 0;
  await page.route("http://127.0.0.1:8787/**", async route => {
    localSearchRequests += 1;
    await route.abort();
  });
  await page.route(/^https:\/\/ftrevino739-ctrl\.github\.io\/Linden\/search\/\?q=linden$/, async route => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html lang=\"es\"><head><title>Linden</title></head><body><main><h1>Resultados de Linden</h1><p>Índice propio</p></main></body></html>"
    });
  });

  await openStartPage(page);
  await page.getByRole("searchbox", { name: "Buscar" }).fill("linden");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());

  await expect(page).toHaveURL("https://ftrevino739-ctrl.github.io/Linden/search/?q=linden");
  await expect(page.getByRole("heading", { name: "Resultados de Linden" })).toBeVisible();
  expect(localSearchRequests).toBe(0);
});
