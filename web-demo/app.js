(() => {
  "use strict";

  const API = "https://es.wikipedia.org/w/api.php";
  const form = document.querySelector("#search-form");
  const input = document.querySelector("#query");
  const results = document.querySelector("#results");
  let controller = null;
  let requestId = 0;

  function safeSnippet(markup) {
    const documentFragment = new DOMParser().parseFromString(String(markup || ""), "text/html");
    return (documentFragment.body.textContent || "").replace(/\\s+/g, " ").trim();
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
  if (initialQuery) void search(initialQuery, false);

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
  }
})();
