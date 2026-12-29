import { test, expect } from "@playwright/test";

test("Linden Pages home loads its local interface and news", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Linden");
  await expect(page.locator("main.linden")).toBeVisible();
  await expect(page.locator(".mark")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar en Linden" })).toBeVisible();
  await expect(page.locator("#news-list .news-card").first()).toBeVisible();
});

test("real index resolves smartphone, smartphones, phone and phones", async ({ page }) => {
  await page.goto("/search/?q=smartphones");
  await expect(page.locator("#search-status")).toContainText("3 resultados");
  await expect(page.locator("#results a").first()).toContainText("Android");
  await expect(page.locator("#results a").first()).toContainText("Phones");

  for (const query of ["smartphone", "phone", "phones"]) {
    await page.locator("#query").fill(query);
    await page.locator("#search-form").evaluate(form => form.requestSubmit());
    await expect(page).toHaveURL(new RegExp("/search/\\?q=" + query + "$"));
    await expect(page.locator("#search-status")).toContainText("3 resultados");
    await expect(page.locator("#results a").first()).toContainText("Android");
  }
});

test("tourism prioritizes relevant travel pages over sponsored campaigns", async ({ page }) => {
  await page.goto("/search/?q=tourism");
  await expect(page.locator("#results a").first()).toHaveText(
    "BBC Travel | Food & drink, History, Destinations, Road trips"
  );
  await expect(page.locator("#results a[href*='/storyworks/']")).toHaveCount(0);
});

test("geography returns the National Geographic Education article first", async ({ page }) => {
  await page.goto("/search/?q=geography");
  await expect(page.locator("#search-status")).toContainText("2 resultados");
  await expect(page.locator("#results a").first()).toHaveText("Geography");
  await expect(page.locator("#results a").first()).toHaveAttribute(
    "href",
    "https://education.nationalgeographic.org/resource/geography-article/"
  );
});

test("missing searches show a truthful empty state instead of external results", async ({ page }) => {
  await page.goto("/search/?q=linden-query-that-is-not-indexed-93817");
  await expect(page.locator("#search-status")).toContainText("0 resultados");
  await expect(page.locator("#results .empty-state h2")).toHaveText("Todavía no hay coincidencias");
  await expect(page.locator("#results a")).toHaveCount(0);
});

test("search history restores the prior query", async ({ page }) => {
  await page.goto("/search/?q=smartphones");
  await expect(page.locator("#search-status")).toContainText("3 resultados");
  await page.locator("#query").fill("geography");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(/\/search\/\?q=geography$/);
  await expect(page.locator("#results a").first()).toHaveText("Geography");

  await page.goBack();
  await expect(page).toHaveURL(/\/search\/\?q=smartphones$/);
  await expect(page.locator("#query")).toHaveValue("smartphones");
  await expect(page.locator("#results a").first()).toContainText("Android");
});

test("mobile search results do not overflow horizontally", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/search/?q=geography");
  await expect(page.locator("#results a").first()).toHaveText("Geography");
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  await page.screenshot({ path: testInfo.outputPath("linden-pages-mobile.png"), fullPage: true });
});
