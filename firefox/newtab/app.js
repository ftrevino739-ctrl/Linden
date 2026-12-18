(() => {
  "use strict";

  const SEARCH_API = "http://127.0.0.1:8787";
  const form = document.querySelector("#search-form");
  const input = document.querySelector("#query");
  const results = document.querySelector("#results");
  let requestController = null;
  let requestId = 0;

  function safeUrl(value) {
    try {
      const url = new URL(String(value || ""));
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) return "";
      return url.href;
    } catch {
      return "";
    }
  }

  function addResult(item) {
    const article = document.createElement("article");
    article.className = "result";

    const link = document.createElement("a");
    const url = safeUrl(item.url);
    if (url) {
      link.href = url;
      link.rel = "noopener noreferrer";
      link.addEventListener("click", event => {
        if (event.defaultPrevented || event.button !== 0 && event.button !== 1) return;
        const openInNewTab = event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1;
        if (typeof browser === "undefined" || !browser.tabs) return;
        event.preventDefault();
        const opened = openInNewTab ? browser.tabs.create({ url }) : browser.tabs.update({ url });
        Promise.resolve(opened).catch(() => { location.assign(url); });
      });
    } else {
      link.setAttribute("aria-disabled", "true");
    }
    link.textContent = String(item.title || "Resultado");

    const site = document.createElement("small");
    try { site.textContent = new URL(url).hostname.replace(/^www\./, ""); }
    catch { site.textContent = ""; }

    const snippet = document.createElement("p");
    snippet.textContent = String(item.content || item.snippet || "");

    article.append(link, site, snippet);
    results.append(article);
  }

  async function search(rawQuery) {
    const query = String(rawQuery || "").trim();
    input.value = query;
    if (requestController) requestController.abort();
    requestController = new AbortController();
    const current = ++requestId;
    results.replaceChildren();
    if (!query) return;

    const endpoint = SEARCH_API + "/api/search?category=general&q=" + encodeURIComponent(query);
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: requestController.signal
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("Search request failed");
      if (current !== requestId) return;
      const items = Array.isArray(payload.results) ? payload.results : [];
      for (const item of items) addResult(item);
    } catch (error) {
      if (error?.name === "AbortError" || current !== requestId) return;
      const message = document.createElement("p");
      message.className = "search-error";
      message.textContent = "No se pudo completar la búsqueda.";
      results.replaceChildren(message);
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    void search(input.value);
  });

  const initialQuery = new URL(location.href).searchParams.get("q") || "";
  if (initialQuery) void search(initialQuery);
})();
