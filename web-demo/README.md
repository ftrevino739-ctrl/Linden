# Linden Web Preview

This static preview tests Linden's responsive interface, browser-style navigation, branding and the **Search** experience.

## What it tests

- Responsive layout for phones, iPads/tablets, laptops and desktop screens.
- Linden's gold-drop logo and visual identity.
- Search submission, query-string state, browser back/forward, reload and recent-search history.
- Results from the public Spanish Wikipedia API.

## What it does not test

GitHub Pages is static hosting. It does not run the Rust `linden-search` gateway, GeckoView, WKWebView or a native desktop Gecko distribution. The preview uses Wikipedia's public API so the UI can be tested without a backend. These are encyclopedia results, not a full independent web index.

Native apps intercept the virtual route `https://example.org/search?q=...`. The static Pages site stores the query in `?q=...` because GitHub Pages does not provide the native route handler.

After enabling GitHub Pages for this repository with **Settings → Pages → Source → GitHub Actions**, the expected preview URL is:

`https://ftrevino739-ctrl.github.io/Linden/`
