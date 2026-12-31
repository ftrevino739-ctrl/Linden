import { test, expect } from "@playwright/test";

test("Linden Pages home loads its local interface and news", async ({ page }) => {
  await page.goto("./");
  await expect(page).toHaveTitle("Linden");
  await expect(page.locator("main.linden")).toBeVisible();
  await expect(page.locator(".mark")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar en Linden" })).toBeVisible();
  await expect(page.locator("#news-list .news-card").first()).toBeVisible();
});

test("real index resolves smartphone, smartphones, phone and phones", async ({ page }) => {
  await page.goto("search/?q=smartphones");
  const first = page.locator("#results a").first();
  await expect(first).toContainText("Android");
  await expect(first).toContainText("Phones");
  await expect(first).toHaveAttribute("href", "https://www.android.com/phones/");

  for (const query of ["smartphone", "phone", "phones"]) {
    await page.locator("#query").fill(query);
    await page.locator("#search-form").evaluate(form => form.requestSubmit());
    await expect(page).toHaveURL(url => url.pathname.endsWith("/search/") && url.searchParams.get("q") === query);
    await expect(page.locator("#results a").first()).toContainText("Android");
  }
});

test("tourism prioritizes relevant travel pages over sponsored campaigns", async ({ page }) => {
  await page.goto("search/?q=tourism");
  await expect(page.locator("#results a").first()).toContainText("Travel");
  await expect(page.locator("#results a[href*='/storyworks/']")).toHaveCount(0);
});

test("geography returns the National Geographic Education article first", async ({ page }) => {
  await page.goto("search/?q=geography");
  const first = page.locator("#results a").first();
  await expect(first).toHaveText("Geography");
  await expect(first).toHaveAttribute(
    "href",
    "https://education.nationalgeographic.org/resource/geography-article/"
  );
});

test("clicking a search result opens its external destination", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  await page.route("https://education.nationalgeographic.org/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>External destination</title>"
    })
  );
  await page.goto("search/?q=geography");
  const result = page.locator("#results a").first();
  await expect(result).toHaveAttribute("href", destination);
  await result.click();
  await expect(page).toHaveURL(destination);
  await expect(page).toHaveTitle("External destination");
});

test("home search finds a first-party result and opens its destination", async ({ page }) => {
  const destination = "https://www.android.com/phones/";
  await page.route("https://www.android.com/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Android Phones destination</title>"
    })
  );
  await page.goto("./");
  await page.locator("#query").fill("smartphones");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(url => url.pathname.endsWith("/search/") && url.searchParams.get("q") === "smartphones");
  const result = page.locator("#results a").first();
  await expect(result).toHaveAttribute("href", destination);
  await result.click();
  await expect(page).toHaveURL(destination);
  await expect(page).toHaveTitle("Android Phones destination");
});

test("typing a web address opens the address instead of searching it", async ({ page }) => {
  const destination = "https://example.com/linden-test?source=search";
  await page.route("https://example.com/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Direct address opened</title>"
    })
  );
  await page.goto("./");
  await page.locator("#query").fill("example.com/linden-test?source=search");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(destination);
  await expect(page).toHaveTitle("Direct address opened");
});

test("missing searches show a truthful empty state instead of external results", async ({ page }) => {
  await page.goto("search/?q=zzqxvlnp928374");
  await expect(page.locator("#search-status")).toContainText("0 resultados");
  await expect(page.locator("#results .empty-state h2")).toHaveText("Todavía no hay coincidencias");
  await expect(page.locator("#results a")).toHaveCount(0);
});

test("search history restores the prior query", async ({ page }) => {
  await page.goto("search/?q=smartphones");
  await expect(page.locator("#results a").first()).toContainText("Android");
  await page.locator("#query").fill("geography");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url => url.pathname.endsWith("/search/") && url.searchParams.get("q") === "geography");
  await expect(page.locator("#results a").first()).toHaveText("Geography");

  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname.endsWith("/search/") && url.searchParams.get("q") === "smartphones");
  await expect(page.locator("#query")).toHaveValue("smartphones");
  await expect(page.locator("#results a").first()).toContainText("Android");
});

test("mobile search results do not overflow horizontally", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("search/?q=geography");
  await expect(page.locator("#results a").first()).toHaveText("Geography");
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  await page.screenshot({ path: testInfo.outputPath("linden-pages-mobile.png"), fullPage: true });
});
