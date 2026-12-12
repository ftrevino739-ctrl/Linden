(() => {
  "use strict";

  const API = "https://es.wikipedia.org/w/api.php";
  const form = document.querySelector("#search-form");
  const input = document.querySelector("#query");
  const results = document.querySelector("#results");
  const newsList = document.querySelector("#news-list");
  let controller = null;
  let requestId = 0;

  function safeSnippet(markup) {
    const parsed = new DOMParser().parseFromString(String(markup || ""), "text/html");
    return (parsed.body.textContent || "").replace(/\\s+/g, " ").trim();
  }

  function makeResult(item) {
    const article = document.createElement("article");
    article.className = "result";
    const title = String(item.title || "").trim();
    const link = document.createElement("a");
    link.href = "https://es.wikipedia.org/wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = title;
    const host = document.createElement("div");
    host.className = "result-url";
    host.textContent = "es.wikipedia.org";
    const snippet = document.createElement("p");
    snippet.textContent = safeSnippet(item.snippet);
    article.append(link, host, snippet);
    return article;
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" }).format(date);
  }

  function makeNewsCard(story) {
    const article = document.createElement("article");
    article.className = "news-card";
    const link = document.createElement("a");
    link.href = story.link;
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    if (story.image) {
      const image = document.createElement("img");
      image.className = "news-image";
      image.src = story.image;
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      link.append(image);
    }

    const copy = document.createElement("div");
    copy.className = "news-copy";
    const meta = document.createElement("div");
    meta.className = "news-meta";
    const category = document.createElement("span");
    category.textContent = story.label || story.category || "Actualidad";
    const date = document.createElement("span");
    date.className = "news-date";
    date.textContent = formatDate(story.date);
    meta.append(category, date);

    const title = document.createElement("h3");
    title.textContent = story.title || "";
    copy.append(meta, title);
    if (story.description) {
      const description = document.createElement("p");
      description.textContent = story.description;
      copy.append(description);
    }
    link.append(copy);
    article.append(link);
    return article;
  }

  async function loadNews() {
    try {
      const response = await fetch("./news.json", { headers: { Accept: "application/json" }, cache: "no-cache" });
      if (!response.ok) throw new Error("News feed unavailable");
      const payload = await response.json();
      if (!Array.isArray(payload.stories)) throw new Error("Invalid news feed");
      const fragment = document.createDocumentFragment();
      const seen = new Set();
      for (const story of payload.stories) {
        if (!story.title || !story.link || seen.has(story.link)) continue;
        seen.add(story.link);
        fragment.append(makeNewsCard(story));
        if (seen.size === 8) break;
      }
      newsList.replaceChildren(fragment);
      if (!newsList.childElementCount) throw new Error("Empty news feed");
    } catch {
      const message = document.createElement("p");
      message.className = "news-empty";
      message.textContent = "Las noticias no están disponibles en este momento.";
      newsList.replaceChildren(message);
    }
  }

  function updateQuery(query, replace = false) {
    const url = new URL(window.location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    history[replace ? "replaceState" : "pushState"]({ q: query }, "", url);
  }

  async function search(rawQuery, updateHistory = true) {
    const query = String(rawQuery || "").trim();
    input.value = query;
    if (controller) controller.abort();
    requestId += 1;
    const currentRequest = requestId;
    if (updateHistory) updateQuery(query);
    results.replaceChildren();
    if (!query) return;

    controller = new AbortController();
    const endpoint = new URL(API);
    endpoint.search = new URLSearchParams({
      action: "query",
      list: "search",
      srsearch: query,
      srlimit: "12",
      format: "json",
      formatversion: "2",
      utf8: "1",
      origin: "*"
    }).toString();

    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      if (!response.ok) throw new Error("Search request failed: HTTP " + response.status);
      const payload = await response.json();
      if (currentRequest !== requestId) return;
      const items = payload?.query?.search;
      if (!Array.isArray(items)) throw new Error("Invalid search response");
      const fragment = document.createDocumentFragment();
      for (const item of items) fragment.append(makeResult(item));
      results.replaceChildren(fragment);
    } catch (error) {
      if (error?.name === "AbortError" || currentRequest !== requestId) return;
      const message = document.createElement("p");
      message.className = "search-error";
      message.textContent = "No se pudo completar la búsqueda.";
      results.replaceChildren(message);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void search(input.value);
  });

  window.addEventListener("popstate", () => {
    const query = new URL(window.location.href).searchParams.get("q") || "";
    void search(query, false);
  });

  const initialQuery = new URL(window.location.href).searchParams.get("q") || "";
  history.replaceState({ q: initialQuery }, "", window.location.href);
  void loadNews();
  if (initialQuery) void search(initialQuery, false);

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
  }
})();
