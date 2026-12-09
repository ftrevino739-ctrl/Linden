# Linden Web Preview

This folder contains a static web demo for testing Linden's visual language and QSearch interaction in a normal browser.

## What it tests
- Responsive layout for phones, iPads/tablets, laptops and wide desktop screens.
- Linden branding and shared gold-drop logo.
- Search submission, query-string state, browser back/forward, reload and local recent-search history.
- Result rendering from the public Spanish Wikipedia API.

## What it does not test
GitHub Pages is static hosting. It does not run the Rust `linden-search` gateway, GeckoView, WKWebView or the native Gecko desktop build. The preview uses Wikipedia as a public CORS-enabled source so the UI can be exercised without a local service. It is not Linden's complete web index and must not be treated as the production search backend.

The native apps keep their virtual QSearch route as `/search?q=...`; this static site stores the query in `?q=...` because GitHub Pages has no server-side route handler.

The published preview is expected at:

`https://ftrevino739-ctrl.github.io/Linden/`
