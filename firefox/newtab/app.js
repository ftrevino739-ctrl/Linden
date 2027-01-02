(() => {
  "use strict";

  const searchBase = "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/";
  const form = document.querySelector("#search-form");
  const input = document.querySelector("#query");

  function searchUrl(query) {
    const destination = new URL(searchBase);
    destination.searchParams.set("q", String(query || "").trim());
    return destination.href;
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const query = input.value.trim();
    if (query) location.assign(searchUrl(query));
  });

  const initialQuery = new URL(location.href).searchParams.get("q") || "";
  if (initialQuery.trim()) {
    input.value = initialQuery;
    location.replace(searchUrl(initialQuery));
  }
})();
