import { test, expect } from "@playwright/test";

const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Firefox añade una mejora de privacidad</title>
    <description>Resumen de prueba para revisar el espacio, el corte de texto y los enlaces de la portada.</description>
    <link>https://news.example.test/privacy</link>
    <pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

async function openStartPage(page) {
  await page.addInitScript(() => {
    const state = { "linden.bookmarklets.v1": [] };
    window.__lindenTestStorage = state;
    window.browser = {
      history: {
        search: async ({ maxResults = 30 } = {}) => [
          {
            url: "https://example.org/",
            title: "Example",
            lastVisitTime: Date.now() - 60_000
          },
          {
            url: "https://developer.mozilla.org/",
            title: "MDN Web Docs",
            lastVisitTime: Date.now() - 120_000
          }
        ].slice(0, maxResults)
      },
      favicons: {
        getFaviconURL: async () => ""
      },
      storage: {
        local: {
          get: async key => ({ [key]: state[key] ?? [] }),
          set: async values => Object.assign(state, values)
        }
      }
    };
  });

  await page.route("https://feeds.bbci.co.uk/**", route => route.fulfill({
    status: 200,
    contentType: "application/rss+xml; charset=utf-8",
    body: feedXml
  }));

  await page.route("http://127.0.0.1:8787/**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Accept"
    },
    body: JSON.stringify({
      total: 2,
      source: "Linden fixture",
      results: [
        {
          title: "Resultado válido",
          url: "https://search.example.test/result",
          content: "Este enlace debe abrir una dirección HTTPS válida.",
          engine: "Fixture"
        },
        {
          title: "Resultado con dirección rechazada",
          url: "javascript:alert(document.domain)",
          content: "El resultado permanece visible, pero no debe poder navegar.",
          engine: "Fixture"
        }
      ]
    })
  }));

  await page.goto("/index.html");
  await expect(page.locator(".story")).toHaveCount(5);
  await expect(page.locator(".recent-site")).toHaveCount(2);
}

test("portada de escritorio muestra historial y titulares reales de prueba", async ({ page }, testInfo) => {
  await openStartPage(page);

  await expect(page.getByRole("heading", { name: "Linden", level: 1 })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar en la web" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Historial" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bookmarklets" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Linden AI" })).toHaveCount(0);
  await expect(page.locator(".story h3").first()).toContainText("Firefox añade una mejora de privacidad");

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);

  const screenshot = testInfo.outputPath("linden-start-desktop.png");
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach("portada-escritorio", { path: screenshot, contentType: "image/png" });
});

test("portada móvil no crea desplazamiento horizontal", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStartPage(page);

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    columns: getComputedStyle(document.querySelector(".news-grid")).gridTemplateColumns
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.columns.trim().split(/\s+/)).toHaveLength(1);

  const screenshot = testInfo.outputPath("linden-start-mobile.png");
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach("portada-movil", { path: screenshot, contentType: "image/png" });
});

test("historial y bookmarklets responden a acciones del usuario", async ({ page }) => {
  await openStartPage(page);

  await page.getByRole("button", { name: "Historial" }).click();
  await expect(page.locator("#history-dialog")).toBeVisible();
  await expect(page.locator("#history-list")).toContainText("Example");
  await page.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(page.locator("#history-dialog")).not.toBeVisible();

  await page.getByRole("button", { name: "Bookmarklets" }).click();
  await page.locator("#bookmarklet-name").fill("Título de la página");
  await page.locator("#bookmarklet-code").fill("alert(document.title);");
  await page.getByRole("button", { name: "Crear bookmarklet" }).click();
  await expect(page.locator(".bookmarklet-item a")).toHaveText("Título de la página");
});

test("búsqueda muestra resultados y desactiva destinos no seguros", async ({ page }) => {
  await openStartPage(page);

  await page.getByRole("searchbox", { name: "Buscar en la web" }).fill("linden");
  await page.locator("#search-form button[type='submit']").click();

  await expect(page.locator(".web-result")).toHaveCount(2);
  await expect(page.locator(".web-result").first().locator("a")).toHaveAttribute(
    "href",
    "https://search.example.test/result"
  );

  const rejectedLink = page.locator(".web-result").nth(1).locator("h3 a");
  await expect(rejectedLink).toHaveAttribute("aria-disabled", "true");
  expect(await rejectedLink.getAttribute("href")).toBeNull();
});
