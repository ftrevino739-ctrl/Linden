import { test, expect } from "@playwright/test";

test("Linden Pages home loads its local interface and news", async ({ page }) => {
  await page.goto("./");
  await expect(page).toHaveTitle("Linden");
  await expect(page.locator("main.linden")).toBeVisible();
  await expect(page.locator(".mark")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar en Linden" })).toBeVisible();
  await expect(page.locator("#news-list .news-card").first()).toBeVisible();
});

test("homepage search submits a query to the first-party index", async ({ page }) => {
  await page.goto("./");
  await page.locator("#query").fill("smartphones");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === "smartphones"
  );
  const first = page.locator("#results a").first();
  await expect(first).toContainText("Android");
  await expect(first).toContainText("Phones");
  await expect(first).toHaveAttribute("href", "https://www.android.com/phones/");
  await expect(page.locator("#browser")).toBeHidden();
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

test("clicking a search result opens its destination inside the Pages browser", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  await page.route("https://education.nationalgeographic.org/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>External destination</title><h1>Geography opened in frame</h1>"
    })
  );
  await page.goto("search/?q=geography");
  const result = page.locator("#results a").first();
  await expect(result).toHaveAttribute("href", destination);
  await result.click();
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("url") === destination
  );
  await expect(page.locator("#browser")).toBeVisible();
  await expect(page.frameLocator("#browser-frame").locator("h1")).toHaveText("Geography opened in frame");
  await expect(page.locator("#search-form")).toBeHidden();
  await expect(page.locator("#search-tools")).toBeHidden();
});

test("links inside the embedded page continue navigating inside Linden Pages", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  const next = "https://example.com/linden-next";
  await page.route(destination, route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: '<!doctype html><title>First page</title><a id="next" href="' + next + '">Siguiente</a>'
    })
  );
  await page.route(next, route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Second page</title><h1>Second page inside frame</h1>"
    })
  );
  await page.goto("search/?q=geography");
  await page.locator("#results a").first().click();
  const frame = page.frameLocator("#browser-frame");
  await frame.locator("#next").click();
  await expect(frame.locator("h1")).toHaveText("Second page inside frame");
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("url") === destination
  );

  await page.locator("#browser-back").click();
  await expect(frame.locator("#next")).toBeVisible();
  await page.locator("#browser-forward").click();
  await expect(frame.locator("h1")).toHaveText("Second page inside frame");
});

test("indexed results expose a truthful text view inside Pages", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  await page.route("https://education.nationalgeographic.org/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>External destination</title>"
    })
  );
  await page.goto("search/?q=geography");
  await page.locator("#results a").first().click();
  await expect(page.locator("#browser-reader")).toBeVisible();
  await page.locator("#browser-reader").click();
  await expect(page.locator("#reader-view")).toBeVisible();
  await expect(page.locator("#reader-content h1")).toHaveText("Geography");
  await expect(page.locator("#browser-status")).toContainText("No es la página original en vivo");
});

test("the embedded browser address bar opens a second destination", async ({ page }) => {
  const first = "https://education.nationalgeographic.org/resource/geography-article/";
  const destination = "https://example.com/linden-address";
  await page.route(first, route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>First embedded page</title>"
    })
  );
  await page.route(destination, route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Address bar destination</title><h1>Address bar navigation</h1>"
    })
  );
  await page.goto("search/?q=geography");
  await page.locator("#results a").first().click();
  await expect(page.locator("#browser")).toBeVisible();
  await page.locator("#address-query").fill("example.com/linden-address");
  await expect(page.locator("#search-form")).toBeHidden();
  await page.getByRole("button", { name: "Ir a la dirección" }).click();
  await expect(page).toHaveURL(url =>
    url.searchParams.get("url") === destination
  );
  await expect(page.locator("#address-query")).toHaveValue(destination);
  await expect(page.frameLocator("#browser-frame").locator("h1")).toHaveText("Address bar navigation");
});

test("typing a web address opens it in the Pages browser frame", async ({ page }) => {
  const destination = "https://example.com/linden-test?source=search";
  await page.route("https://example.com/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Direct address opened</title><h1>Direct address</h1>"
    })
  );
  await page.goto("./");
  await page.locator("#query").fill("example.com/linden-test?source=search");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/") && url.searchParams.get("url") === destination
  );
  await expect(page.frameLocator("#browser-frame").locator("h1")).toHaveText("Direct address");
});

test("embedded sites send an opaque origin and do not inherit Linden's origin", async ({ page }) => {
  await page.route("https://example.com/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: '<!doctype html><html><head><title>Origin test</title></head><body><script>parent.postMessage({type:"linden-opaque-origin-test"}, "*")</script><h1>Isolated origin</h1></body></html>'
    })
  );
  await page.goto("./");
  const messageOrigin = page.evaluate(() => new Promise(resolve => {
    const listener = event => {
      if (event.data?.type !== "linden-opaque-origin-test") return;
      window.removeEventListener("message", listener);
      resolve(event.origin);
    };
    window.addEventListener("message", listener);
  }));
  await page.locator("#query").fill("https://example.com/origin-test");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  const frame = page.frameLocator("#browser-frame");
  await expect(frame.locator("h1")).toHaveText("Isolated origin");
  expect(await messageOrigin).toBe("null");
  await expect(page).toHaveTitle("Linden");
});

test("a mocked external-origin page renders inside Linden without leaving Pages", async ({ page }) => {
  await page.route("https://example.com/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Example test site</title><h1>External site rendered inside Linden</h1><a href='https://example.com/next'>Next</a>"
    })
  );
  await page.goto("./");
  await page.locator("#query").fill("https://example.com/");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url => url.searchParams.get("url") === "https://example.com/");
  await expect(page.frameLocator("#browser-frame").locator("h1")).toHaveText("External site rendered inside Linden");
  await expect(page).toHaveTitle("Linden");
});

test("a live public website renders inside the Linden browser frame", async ({ page }) => {
  await page.goto("./");
  await page.locator("#query").fill("https://example.com/");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url => url.searchParams.get("url") === "https://example.com/");
  await expect(page.frameLocator("#browser-frame").locator("body"))
    .toContainText("This domain is for use in documentation examples");
  await expect(page).toHaveTitle("Linden");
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


test("the browser address bar accepts general search terms, not only URLs", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  await page.route("https://education.nationalgeographic.org/**", route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Geography</title><body>Geography page in the embedded browser.</body>"
    })
  );
  await page.goto("search/?q=geography");
  await page.locator("#results a").first().click();
  await expect(page.locator("#browser")).toBeVisible();
  await page.locator("#address-query").fill("smartphones");
  await page.locator("#address-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === "smartphones"
  );
  await expect(page.locator("#browser")).toBeHidden();
  await expect(page.locator("#results a").first()).toContainText("Android");
  await expect(page.locator("#results a").first()).toContainText("Phones");
});

test("browser back returns from an opened result to Linden search results", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  await page.route("https://education.nationalgeographic.org/**", route =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Geography</title>" })
  );
  await page.goto("search/?q=geography");
  await page.locator("#results a").first().click();
  await expect(page.locator("#browser")).toBeVisible();
  await expect(page).toHaveURL(url => url.searchParams.get("url") === destination);
  await page.locator("#browser-back").click();
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === "geography"
  );
  await expect(page.locator("#browser")).toBeHidden();
  await expect(page.locator("#results a").first()).toHaveText("Geography");
});


test("browser toolbar back returns to Linden search and browser forward restores the opened page", async ({ page }) => {
  const destination = "https://education.nationalgeographic.org/resource/geography-article/";
  await page.route(destination, route =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Geography page</title><h1>Geography page</h1>"
    })
  );
  await page.goto("search/?q=geography");
  await expect(page.locator("#results a").first()).toHaveText("Geography");
  await page.locator("#results a").first().click();
  const frame = page.frameLocator("#browser-frame");
  await expect(frame.locator("h1")).toHaveText("Geography page");
  await expect(page).toHaveURL(url => url.searchParams.get("url") === destination);

  await page.locator("#browser-back").click();
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === "geography"
  );
  await expect(page.locator("#browser")).toBeHidden();
  await expect(page.locator("#results a").first()).toHaveText("Geography");

  await page.goForward();
  await expect(page).toHaveURL(url => url.searchParams.get("url") === destination);
  await expect(page.locator("#browser")).toBeVisible();
  await expect(frame.locator("h1")).toHaveText("Geography page");
});

test("search finds a dynamically selected unique term from the real index", async ({ page }) => {
  await page.goto("./");
  const candidate = await page.evaluate(async () => {
    const response = await fetch("./search-index.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Linden search index is unavailable");
    const index = await response.json();
    const tokens = value => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
    const excluded = new Set([
      "smartphone", "smartphones", "phone", "phones", "tourism",
      "geography", "javascript", "technology", "robotics", "python",
      "linux", "debian", "github", "travel", "science"
    ]);
    const documents = index.documents || [];
    const frequencies = new Map();
    for (const document of documents) {
      const terms = new Set([
        ...tokens(document.title),
        ...tokens(document.description),
        ...tokens(document.content)
      ]);
      for (const term of terms) frequencies.set(term, (frequencies.get(term) || 0) + 1);
    }
    for (const document of documents) {
      for (const term of new Set(tokens(document.title))) {
        if (term.length >= 7 && frequencies.get(term) === 1 && !excluded.has(term)) {
          return { term, title: document.title, url: document.url };
        }
      }
    }
    return null;
  });
  expect(candidate, "the live index should contain at least one unique title term").not.toBeNull();

  await page.locator("#query").fill(candidate.term);
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === candidate.term
  );
  const result = page.locator("#results a").filter({ hasText: candidate.title }).first();
  await expect(result).toHaveAttribute("href", candidate.url);
});

test("multiword searches require relevant title or nearby body terms from the real index", async ({ page }) => {
  await page.goto("./");
  const candidate = await page.evaluate(async () => {
    const response = await fetch("./search-index.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Linden search index is unavailable");
    const index = await response.json();
    const stop = new Set(["about", "after", "again", "among", "because", "could", "first", "from", "have", "into", "more", "most", "other", "over", "their", "there", "these", "those", "through", "under", "were", "which", "while", "with", "would"]);
    const tokenize = value => [...new Set(String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(term => term.length >= 5 && !stop.has(term)))];
    const titleFrequency = new Map();
    for (const document of index.documents || []) {
      for (const term of tokenize(document.title)) {
        titleFrequency.set(term, (titleFrequency.get(term) || 0) + 1);
      }
    }
    const total = Math.max(1, (index.documents || []).length);
    for (const document of index.documents || []) {
      const titleTerms = tokenize(document.title);
      let pathParts = [];
      try { pathParts = new URL(document.url).pathname.split("/").filter(Boolean); } catch { continue; }
      if (pathParts.length < 2) continue;
      const rareTitleTerm = titleTerms.find(term =>
        (titleFrequency.get(term) || 0) / total <= (term.length >= 6 ? 0.07 : 0.035)
      );
      const secondTitleTerm = titleTerms.find(term => term !== rareTitleTerm);
      const bodyTerm = tokenize((document.description || "") + " " + (document.content || ""))
        .find(term => !titleTerms.includes(term) && !titleFrequency.has(term));
      if (rareTitleTerm && secondTitleTerm && bodyTerm) {
        return { terms: [rareTitleTerm, secondTitleTerm], bodyTerm, title: document.title, url: document.url };
      }
    }
    return null;
  });
  expect(candidate, "the live index should contain searchable title and body terms").not.toBeNull();

  const weakQuery = candidate.bodyTerm + " qzxvunindexedterm";
  await page.locator("#query").fill(weakQuery);
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === weakQuery
  );
  await expect(page.locator(".result:not(.result-partial)")).toHaveCount(0);

  const titleFallbackQuery = candidate.terms[0] + " qzxvunindexedterm";
  await page.locator("#query").fill(titleFallbackQuery);
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === titleFallbackQuery
  );
  await expect(page.locator(".partial-heading")).toBeVisible();
  const titleResult = page.locator("#results a").filter({ hasText: candidate.title }).first();
  await expect(titleResult).toHaveAttribute("href", candidate.url);

  const query = candidate.terms.join(" ") + " qzxvunindexedterm";
  await page.locator("#query").fill(query);
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === query
  );
  await expect(page.locator(".partial-heading")).toBeVisible();
  const result = page.locator("#results a").filter({ hasText: candidate.title }).first();
  await expect(result).toHaveAttribute("href", candidate.url);
});


test("mobile browser viewer fits the viewport when opening a typed website", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");

  await page.locator("#query").fill("example.com");
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page.locator(".browser")).toBeVisible();
  await expect(page.locator("#browser-frame")).toHaveAttribute("src", /https:\/\/example\.com/);

  const dimensions = await page.evaluate(() => {
    const toolbar = document.querySelector(".browser-toolbar").getBoundingClientRect();
    const address = document.querySelector("#address-query").getBoundingClientRect();
    const viewport = document.querySelector("#browser-viewport").getBoundingClientRect();
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      toolbarRight: toolbar.right,
      addressWidth: address.width,
      browserHeight: viewport.height
    };
  });

  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  expect(dimensions.toolbarRight).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
  expect(dimensions.addressWidth).toBeGreaterThan(80);
  expect(dimensions.browserHeight).toBeGreaterThan(300);
});


test("single-word search finds a term used once only in indexed page content", async ({ page }) => {
  await page.goto("./");

  const candidate = await page.evaluate(async () => {
    const response = await fetch("./search-index.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Linden search index is unavailable");
    const index = await response.json();
    const stop = new Set([
      "about", "after", "again", "among", "because", "could", "first", "from",
      "have", "into", "more", "most", "other", "over", "their", "there",
      "these", "those", "through", "under", "were", "which", "while", "with",
      "would", "para", "como", "con", "del", "desde", "donde", "entre",
      "hasta", "pero", "porque", "sobre", "esta", "este", "that", "this",
      "then", "than", "them", "they", "when", "what", "where"
    ]);
    const tokenize = value => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(term => term.length >= 5 && !stop.has(term));
    const frequency = new Map();

    for (const document of index.documents || []) {
      const terms = new Set([
        ...tokenize(document.title),
        ...tokenize(document.description),
        ...tokenize(document.content)
      ]);
      for (const term of terms) frequency.set(term, (frequency.get(term) || 0) + 1);
    }

    const candidates = [];
    const total = Math.max(1, (index.documents || []).length);
    for (const document of index.documents || []) {
      const titleTerms = new Set(tokenize(document.title));
      const descriptionTerms = new Set(tokenize(document.description));
      const contentCounts = new Map();
      for (const term of tokenize(document.content)) {
        contentCounts.set(term, (contentCounts.get(term) || 0) + 1);
      }
      let url;
      try {
        url = new URL(document.url);
      } catch {
        continue;
      }
      const pathParts = url.pathname.split("/").filter(Boolean);
      if (pathParts.length < 2) continue;

      for (const [term, count] of contentCounts) {
        const documentFrequency = frequency.get(term) || 0;
        if (count !== 1 || titleTerms.has(term) || descriptionTerms.has(term) ||
            documentFrequency < 1 || documentFrequency > 8) continue;

        let score = Math.log(1 + (total - documentFrequency + 0.5) / (documentFrequency + 0.5)) * 0.75 + 2.5 + 1.6;
        if (pathParts.length < 3 && !/\d{4}/.test(document.url)) score -= 2.2;
        if (/\/(about|people|legal|mentions-legales|contact|tag|author|category)(\/|$)/i.test(document.url)) score -= 6;
        if (score < 0.9) continue;

        candidates.push({ term, title: document.title, url: document.url, frequency: documentFrequency });
      }
    }

    candidates.sort((a, b) => a.frequency - b.frequency || a.term.localeCompare(b.term));
    return candidates[0] || null;
  });

  expect(candidate, "the current index should contain a searchable body-only term").not.toBeNull();
  await page.locator("#query").fill(candidate.term);
  await page.locator("#search-form").evaluate(form => form.requestSubmit());
  await expect(page).toHaveURL(url =>
    url.pathname.endsWith("/search/") && url.searchParams.get("q") === candidate.term
  );
  const result = page.locator("#results a").filter({ hasText: candidate.title }).first();
  await expect(result, "the body-only term should find " + candidate.url).toHaveAttribute("href", candidate.url);
});

test("general searches recover title terms from prefixes and one-character typos", async ({ page }) => {
  await page.goto("./");
  const candidates = await page.evaluate(async () => {
    const response = await fetch("./search-index.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Linden search index is unavailable");
    const index = await response.json();
    const tokens = value => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
    const oneEditApart = (left, right) => {
      if (Math.abs(left.length - right.length) > 1) return false;
      let i = 0;
      let j = 0;
      let edits = 0;
      while (i < left.length && j < right.length) {
        if (left[i] === right[j]) {
          i++;
          j++;
          continue;
        }
        if (++edits > 1) return false;
        if (left.length > right.length) i++;
        else if (right.length > left.length) j++;
        else {
          i++;
          j++;
        }
      }
      if (i < left.length || j < right.length) edits++;
      return edits <= 1;
    };

    const titleFrequency = new Map();
    const documentFrequency = new Map();
    const vocabulary = new Set();
    for (const document of index.documents || []) {
      const titleTerms = new Set(tokens(document.title));
      for (const term of titleTerms) {
        titleFrequency.set(term, (titleFrequency.get(term) || 0) + 1);
      }
      const documentTerms = new Set([
        ...titleTerms,
        ...tokens(document.description),
        ...tokens(document.content)
      ]);
      for (const term of documentTerms) {
        vocabulary.add(term);
        documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
      }
    }

    const candidates = [];
    for (const document of index.documents || []) {
      if (String(document.content || "").length < 300) continue;
      let url;
      try {
        url = new URL(document.url);
      } catch {
        continue;
      }
      if (!["http:", "https:"].includes(url.protocol)) continue;

      for (const term of new Set(tokens(document.title))) {
        if (term.length < 8 || titleFrequency.get(term) !== 1) continue;
        if (documentFrequency.get(term) > 8) continue;
        // These are deliberate search aliases in app.js, not independent typo fixtures.
        if (term === "tourism" || /^(?:smart)?phones?$/.test(term)) continue;

        const prefix = term.slice(0, -2);
        const typo = term[0] === "x"
          ? "z" + term.slice(1)
          : "x" + term.slice(1);
        const prefixMatches = [...vocabulary].filter(word => word.startsWith(prefix));
        const typoMatches = [...vocabulary].filter(word =>
          Math.min(word.length, typo.length) >= 6 && oneEditApart(typo, word)
        );
        // Avoid ambiguous fixtures that can be pushed out of the visible result window.
        if (prefixMatches.length !== 1 || prefixMatches[0] !== term) continue;
        if (typoMatches.length !== 1 || typoMatches[0] !== term) continue;

        candidates.push({
          term,
          url: new URL(document.url).href,
          documentFrequency: documentFrequency.get(term) || 0
        });
      }
    }

    candidates.sort((a, b) =>
      a.documentFrequency - b.documentFrequency ||
      b.term.length - a.term.length ||
      a.url.localeCompare(b.url)
    );
    return candidates.slice(0, 24);
  });

  expect(
    candidates.length,
    "the live index should contain an unambiguous real title term for prefix and typo recovery"
  ).toBeGreaterThan(0);
  console.log("Dynamically selected prefix/typo fixtures:", JSON.stringify(candidates));

  let recovered = null;
  for (const candidate of candidates) {
    const prefix = candidate.term.slice(0, -2);
    const typo = candidate.term[0] === "x"
      ? "z" + candidate.term.slice(1)
      : "x" + candidate.term.slice(1);
    const queries = [prefix, typo];
    const matches = [];

    for (const query of queries) {
      await page.goto("search/?q=" + encodeURIComponent(query));
      const found = await expect.poll(async () => {
        const status = await page.locator("#search-status").textContent();
        if (!status?.includes("páginas")) return false;
        return page.locator("#results a").evaluateAll(
          (links, expectedUrl) => {
            const expected = new URL(expectedUrl).href;
            return links.some(link => new URL(link.href).href === expected);
          },
          candidate.url
        );
      }, {
        timeout: 10000,
        message: "Linden should finish rendering the results for: " + query
      }).toBe(true);
      matches.push(found === undefined);
    }

    if (matches.every(Boolean)) {
      recovered = { term: candidate.term, prefix, typo, url: candidate.url };
      break;
    }
  }

  expect(
    recovered,
    "Linden should recover one real indexed title through both prefix and one-character typo matching"
  ).not.toBeNull();
  console.log("Prefix and typo recovery passed:", JSON.stringify(recovered));
});
