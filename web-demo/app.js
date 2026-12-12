(() => {
  "use strict";

  const form = document.querySelector("#search-form");
  const input = document.querySelector("#query");
  const newsList = document.querySelector("#news-list");

  function safeHttpUrl(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
      return null;
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" }).format(date);
  }

  function makeNewsCard(story) {
    const destination = safeHttpUrl(story.link);
    if (!destination) return null;

    const article = document.createElement("article");
    article.className = "news-card";
    const link = document.createElement("a");
    link.href = destination;
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    const imageUrl = safeHttpUrl(story.image);
    if (imageUrl) {
      const image = document.createElement("img");
      image.className = "news-image";
      image.src = imageUrl;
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
      const response = await fetch("./news.json", {
        headers: { Accept: "application/json" },
        cache: "no-cache"
      });
      if (!response.ok) throw new Error("News feed unavailable");
      const payload = await response.json();
      if (!Array.isArray(payload.stories)) throw new Error("Invalid news feed");

      const fragment = document.createDocumentFragment();
      const seen = new Set();
      for (const story of payload.stories) {
        if (!story.title || !story.link || seen.has(story.link)) continue;
        const card = makeNewsCard(story);
        if (!card) continue;
        seen.add(story.link);
        fragment.append(card);
        if (seen.size === 8) break;
      }
      if (!fragment.childElementCount) throw new Error("Empty news feed");
      newsList.replaceChildren(fragment);
    } catch {
      const message = document.createElement("p");
      message.className = "news-empty";
      message.textContent = "Las noticias no están disponibles en este momento.";
      newsList.replaceChildren(message);
    }
  }

  const initialQuery = new URL(window.location.href).searchParams.get("q") || "";
  if (initialQuery) {
    input.value = initialQuery;
    const destination = new URL(form.action);
    destination.search = new URLSearchParams({
      q: initialQuery,
      lb: "es",
      rb: "MX"
    }).toString();
    window.location.replace(destination.toString());
  }

  void loadNews();

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
  }
})();
