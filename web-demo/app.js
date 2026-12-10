(() => {
  "use strict";

  const API = "https://es.wikipedia.org/w/api.php";
  const RECENT_KEY = "linden-web-preview-recent-v1";
  const MAX_RECENT = 6;

  const $ = (selector) => document.querySelector(selector);
  const homeView = $("#home-view");
  const resultsView = $("#results-view");
  const homeInput = $("#query");
  const resultInput = $("#results-query");
  const resultList = $("#result-list");
  const resultStatus = $("#results-status");
  const toast = $("#toast");
  const aboutDialog = $("#about-dialog");

  let activeController = null;
  let requestNumber = 0;
  let toastTimer = null;
  let navigationEntries = [];
  let navigationIndex = -1;
  let newsStories = [];
  let selectedNewsCategory = "all";

  function getRecent() {
    try {
      const data = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(data) ? data.filter((item) => item && typeof item.query === "string") : [];
    } catch {
      return [];
    }
  }

  function saveRecent(query) {
    const normalized = query.trim();
    if (!normalized) return;
    const entries = getRecent().filter((item) => item.query.toLowerCase() !== normalized.toLowerCase());
    entries.unshift({ query: normalized, time: Date.now() });
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(entries.slice(0, MAX_RECENT)));
    } catch {
      showToast("El navegador no permitió guardar el historial local.");
    }
    renderRecent();
  }

  function renderRecent() {
    const host = $("#recent-list");
    const entries = getRecent();
    host.replaceChildren();

    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "empty-recent";
      empty.textContent = "Tus búsquedas aparecerán aquí.";
      host.append(empty);
      return;
    }

    for (const entry of entries) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "recent-item";
      button.addEventListener("click", () => runSearch(entry.query, true));

      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M12 7v5l3 2M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5");
      icon.append(path);

      const label = document.createElement("span");
      label.className = "recent-query";
      label.textContent = entry.query;

      const time = document.createElement("small");
      time.className = "recent-time";
      time.textContent = relativeTime(entry.time);

      button.append(icon, label, time);
      host.append(button);
    }
  }


  function safeNewsUrl(value) {
    try {
      const url = new URL(String(value || ""));
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return "";
      return url.href;
    } catch {
      return "";
    }
  }

  function renderNews() {
    const host = $("#news-grid");
    if (!host) return;
    host.replaceChildren();
    const stories = newsStories.filter((story) =>
      selectedNewsCategory === "all" || story.category === selectedNewsCategory
    ).slice(0, 12);

    if (!stories.length) {
      const empty = document.createElement("p");
      empty.className = "news-empty";
      empty.textContent = newsStories.length
        ? "No hay titulares en esta categoría."
        : "Las noticias no están disponibles ahora. Vuelve a intentarlo cuando tengas conexión.";
      host.append(empty);
      return;
    }

    for (const story of stories) {
      const link = safeNewsUrl(story.link);
      if (!link) continue;

      const card = document.createElement("article");
      card.className = "story";
      const imageUrl = safeNewsUrl(story.image);
      if (imageUrl) {
        const visual = document.createElement("div");
        visual.className = "story-visual";
        const image = document.createElement("img");
        image.src = imageUrl;
        image.alt = "";
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        visual.append(image);
        card.append(visual);
      } else {
        const visual = document.createElement("div");
        visual.className = "story-visual fallback-visual";
        visual.setAttribute("aria-hidden", "true");
        card.append(visual);
      }

      const meta = document.createElement("div");
      meta.className = "story-meta";
      const label = document.createElement("span");
      label.textContent = String(story.label || "Noticias");
      const time = document.createElement("time");
      const parsedDate = new Date(story.date || story.publishedAt || "");
      if (!Number.isNaN(parsedDate.getTime())) {
        time.textContent = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" }).format(parsedDate);
        time.dateTime = parsedDate.toISOString();
      }
      meta.append(label, time);

      const heading = document.createElement("h3");
      const titleLink = document.createElement("a");
      titleLink.href = link;
      titleLink.target = "_blank";
      titleLink.rel = "noopener noreferrer";
      titleLink.textContent = String(story.title || "Noticia");
      heading.append(titleLink);

      const description = document.createElement("p");
      description.textContent = String(story.description || "").replace(/<[^>]*>/g, "").slice(0, 180);

      const read = document.createElement("a");
      read.className = "read";
      read.href = link;
      read.target = "_blank";
      read.rel = "noopener noreferrer";
      read.textContent = "Leer noticia ↗";

      card.dataset.category = String(story.category || "world");
      card.append(meta, heading, description, read);
      host.append(card);
    }
  }

  async function loadNews() {
    const updated = $("#news-updated");
    try {
      const response = await fetch("./news.json", { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const payload = await response.json();
      newsStories = Array.isArray(payload.stories)
        ? payload.stories.filter((story) =>
            story && ["world", "sport", "business", "entertainment", "technology"].includes(story.category) &&
            String(story.title || "").trim() && safeNewsUrl(story.link)
          )
        : [];
      renderNews();
      updated.textContent = payload.updatedAt
        ? "Actualizado " + new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit" }).format(new Date(payload.updatedAt))
        : "Fuente: BBC News";
    } catch (error) {
      newsStories = [];
      renderNews();
      updated.textContent = "Noticias temporalmente no disponibles";
    }
  }

  function relativeTime(value) {
    const seconds = Math.max(0, Math.floor((Date.now() - Number(value || 0)) / 1000));
    if (seconds < 60) return "ahora";
    if (seconds < 3600) return Math.floor(seconds / 60) + " min";
    if (seconds < 86400) return Math.floor(seconds / 3600) + " h";
    return Math.floor(seconds / 86400) + " d";
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
  }

  function updateNavigationControls() {
    $("#back-button").disabled = navigationIndex <= 0;
    $("#forward-button").disabled = navigationIndex < 0 || navigationIndex >= navigationEntries.length - 1;
  }

  function setView(searching) {
    homeView.hidden = searching;
    resultsView.hidden = !searching;
    $("#home-button").setAttribute("aria-current", searching ? "false" : "page");
    document.title = searching ? "Search · Linden" : "Linden — Search";
    updateNavigationControls();
  }

  function updateUrl(query, replace = false) {
    const normalized = query || "";
    const url = new URL(window.location.href);
    if (normalized) url.searchParams.set("q", normalized);
    else url.searchParams.delete("q");

    if (replace && navigationIndex >= 0) {
      navigationEntries[navigationIndex] = normalized;
    } else {
      navigationEntries = navigationEntries.slice(0, navigationIndex + 1);
      navigationEntries.push(normalized);
      navigationIndex = navigationEntries.length - 1;
    }

    history[replace ? "replaceState" : "pushState"](
      { q: normalized, index: navigationIndex },
      "",
      url
    );
    updateNavigationControls();
  }

  function clearResults() {
    resultList.replaceChildren();
  }

  function showLoading(query) {
    clearResults();
    const state = document.createElement("div");
    state.className = "search-state";
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.textContent = "Buscando “" + query + "” en Wikipedia…";
    state.append(spinner, text);
    resultList.append(state);
    resultStatus.textContent = "Consultando una fuente pública de demostración.";
  }

  function showMessage(message, kind = "error") {
    clearResults();
    const card = document.createElement("div");
    card.className = kind === "error" ? "error-state" : "search-state";
    card.textContent = message;
    resultList.append(card);
    resultStatus.textContent = "";
  }

  function safeSnippet(markup) {
    const parsed = new DOMParser().parseFromString(String(markup || ""), "text/html");
    return (parsed.body.textContent || "").replace(/\s+/g, " ").trim();
  }

  function createResult(item, index) {
    const article = document.createElement("article");
    article.className = "result-card";

    const site = document.createElement("div");
    site.className = "result-site";
    const mark = document.createElement("span");
    mark.className = "result-site-mark";
    mark.textContent = "W";
    const host = document.createElement("span");
    host.textContent = "es.wikipedia.org";
    site.append(mark, host);

    const title = document.createElement("a");
    title.className = "result-title";
    title.href = "https://es.wikipedia.org/wiki/" + encodeURIComponent(String(item.title || "").replace(/ /g, "_"));
    title.target = "_blank";
    title.rel = "noopener noreferrer";
    title.textContent = item.title || "Resultado de Wikipedia";
    title.addEventListener("click", () => {
      const recent = getRecent();
      const query = resultInput.value.trim();
      if (query) saveRecent(query);
      void recent;
    });

    const snippet = document.createElement("p");
    snippet.className = "result-snippet";
    snippet.textContent = safeSnippet(item.snippet) || "Abrir el artículo para leer más información.";

    const meta = document.createElement("div");
    meta.className = "result-meta";
    const wordCount = Number(item.wordcount);
    meta.textContent = Number.isFinite(wordCount) && wordCount > 0
      ? wordCount.toLocaleString("es-MX") + " palabras · Resultado " + (index + 1)
      : "Resultado " + (index + 1);

    article.append(site, title, snippet, meta);
    return article;
  }

  async function runSearch(rawQuery, pushState = true) {
    const query = String(rawQuery || "").trim();
    if (!query) {
      showToast("Escribe algo para comenzar a buscar.");
      return;
    }

    if (activeController) activeController.abort();
    activeController = new AbortController();
    const id = ++requestNumber;

    if (pushState) updateUrl(query);
    setView(true);
    homeInput.value = query;
    resultInput.value = query;
    showLoading(query);
    saveRecent(query);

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
      const response = await fetch(endpoint.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: activeController.signal
      });
      if (!response.ok) throw new Error("La fuente de prueba respondió HTTP " + response.status + ".");
      const payload = await response.json();
      if (id !== requestNumber) return;

      const items = payload?.query?.search;
      if (!Array.isArray(items)) throw new Error("La respuesta no contenía resultados de búsqueda.");

      clearResults();
      if (!items.length) {
        showMessage("No encontramos resultados para “" + query + "”. Prueba con otras palabras.", "empty");
        resultStatus.textContent = "0 resultados";
        return;
      }

      const fragment = document.createDocumentFragment();
      items.forEach((item, index) => fragment.append(createResult(item, index)));
      resultList.append(fragment);
      resultStatus.textContent = items.length + " resultados · Fuente pública: Wikipedia";
      $("#results-title").textContent = "Resultados para “" + query + "”";
    } catch (error) {
      if (error?.name === "AbortError") return;
      if (id !== requestNumber) return;
      showMessage((error?.message || "No se pudo completar la búsqueda.") + " Comprueba tu conexión e inténtalo de nuevo.");
    }
  }

  function goHome(updateHistory = true) {
    if (activeController) activeController.abort();
    requestNumber += 1;
    if (updateHistory) updateUrl("");
    setView(false);
    homeInput.value = "";
    resultInput.value = "";
    $("#results-title").textContent = "Resultados";
    renderRecent();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("#search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch(homeInput.value);
  });

  $("#results-search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch(resultInput.value);
  });

  $("#home-button").addEventListener("click", () => goHome());
  $("#brand-home").addEventListener("click", (event) => {
    event.preventDefault();
    goHome();
  });

  $("#back-button").addEventListener("click", () => {
    if (history.state && history.length > 1) history.back();
    else goHome();
  });
  $("#forward-button").addEventListener("click", () => history.forward());
  $("#reload-button").addEventListener("click", () => {
    const query = new URL(window.location.href).searchParams.get("q");
    if (query) runSearch(query, false);
    else window.location.reload();
  });

  window.addEventListener("popstate", (event) => {
    const query = new URL(window.location.href).searchParams.get("q") || "";
    if (Number.isInteger(event.state?.index)) {
      navigationIndex = event.state.index;
    }
    updateNavigationControls();
    if (query) runSearch(query, false);
    else goHome(false);
  });

  $("#clear-recent").addEventListener("click", () => {
    try { localStorage.removeItem(RECENT_KEY); } catch {}
    renderRecent();
    showToast("Historial local eliminado.");
  });

  $(".news .filters").querySelectorAll(".filter").forEach((button) => {
    button.addEventListener("click", () => {
      selectedNewsCategory = button.dataset.category || "all";
      $(".news .filter.active")?.classList.remove("active");
      button.classList.add("active");
      document.querySelectorAll(".news .filter").forEach((item) => {
        item.setAttribute("aria-pressed", String(item === button));
      });
      renderNews();
    });
  });

  $("#about-button").addEventListener("click", () => aboutDialog.showModal());
  $("#close-about").addEventListener("click", () => aboutDialog.close());
  aboutDialog.addEventListener("click", (event) => {
    if (event.target === aboutDialog) aboutDialog.close();
  });

  const installButton = $("#install-button");
  let deferredInstallPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installButton.hidden = true;
    if (choice?.outcome === "accepted") showToast("Linden se añadió a tus aplicaciones.");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installButton.hidden = true;
    showToast("Linden se instaló correctamente.");
  });

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js", { scope: "./" })
      .catch(() => showToast("No se pudo preparar la versión sin conexión."));
  }

  window.addEventListener("offline", () => showToast("Sin conexión. Las búsquedas necesitan Internet."));
  window.addEventListener("online", () => showToast("Conexión restablecida."));

  renderRecent();
  loadNews();
  const initialQuery = new URL(window.location.href).searchParams.get("q") || "";
  navigationEntries = [initialQuery];
  navigationIndex = 0;
  history.replaceState({ q: initialQuery, index: 0 }, "", window.location.href);
  updateNavigationControls();
  if (initialQuery) runSearch(initialQuery, false);
  else setView(false);
})();
