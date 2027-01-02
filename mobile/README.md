# Linden Mobile

- Android embeds GeckoView and uses the shared Rust core through JNI.
- iOS uses WKWebView with the shared Rust core through C; Gecko is not available for Mexico's iOS distribution entitlement.
- Both apps send searches only to Linden Pages at `/web-demo/search/?q=`, which queries the first-party `search-index.json` built by LindenBot. Search queries are not redirected to Google, Bing, Brave, Mojeek, Qwant, SearXNG or another third-party search engine.
- The mobile Rust core owns address resolution, the virtual `/search?q=` route, Linden's start-page renderer, history and bookmarks.

The public web index is updated by the GitHub Pages workflow. Its coverage is limited to pages LindenBot has crawled and indexed; there is no external search fallback.
