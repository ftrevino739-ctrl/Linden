# Linden

Linden is an independent browser project being developed as a **Mozilla Firefox / Gecko-based distribution**. It has its own start page, search experience, visual identity and planned browser-level features.

## Active direction

- Mozilla Firefox's Gecko rendering engine and SpiderMonkey JavaScript engine.
- Linden-branded new-tab experience and Firefox customization.
- **Linden Search:** its own interface, local gateway, first-party crawler and persistent starter index.
- Search categories: web, images, news, videos, shopping and maps.
- No Google or Bing integration in the active Linden Search configuration.

## Important architecture note

The active work is under [firefox/](firefox/README.md). The repository still contains an **old Electron/Chromium prototype** at the root (`electron/`, `src/`, root `package.json` and the old `build.yml` workflow). Those files are retained as historical prototype material; they are not the Gecko browser and must not be used to claim that a Linden Gecko browser has been built.

The current Firefox track uses an installed Firefox Desktop as its test shell, plus a WebExtension and optional browser styling. The repository contains a Mozilla source preparation script and a Windows `.mozconfig`, but **does not yet contain a compiled Gecko browser, a finished Linden executable, or an installer**. See [the build status](firefox/build/README.md) before attempting a source build.

## Desktop work (Rust)

The `desktop-rust/` directory now contains the first Rust desktop bootstrap. It creates a separate Linden profile and launches the installed Mozilla Firefox binary, preserving Gecko and leaving the user's normal Firefox profile untouched. It is **not yet a standalone Linden browser executable**: Firefox still supplies the actual browser window, tabs, address bar, settings, downloads and rendering engine.

The Firefox extension now has a neutral dark Liquid Glass start page, recently visited site tiles using Firefox favicons, and a provider sidebar for ChatGPT, Claude, Gemini, Perplexity and Copilot. Provider sign-in is opened in a normal browser tab because those sites can block embedding in extension sidebars. The sidebar can copy the current page title and URL; automatic extraction of full page contents is not implemented yet.

Custom Linden accounts (email, Google, Apple) and cross-device sync are not implemented. On desktop, Firefox Sync remains Firefox's own account system. Apple sign-in is a possible future iOS feature, not part of this Windows build.

### Search service and Docker

The current Linden Search gateway is self-hosted locally and depends on Docker Desktop to run SearXNG and the local API. If Docker is stopped, that search backend is unavailable. It is not intended to run forever on each user's computer: for a public multi-user release, the search gateway and indexes need to be deployed on managed server infrastructure with rate limits, monitoring, privacy controls and abuse protection. That hosting migration has not been done yet.

## Linden Search status

Linden has started its own index, but it is still a small crawler index, not a full-web search index. Broad discovery also uses independent Brave/Wikimedia sources through SearXNG. See [Linden Search](firefox/search-engine/README.md) for the actual implementation and limitations.

## Start here

1. Read the [Firefox foundation and current limitations](firefox/README.md).
2. Start the [Linden Search service](firefox/search-engine/README.md).
3. Load Linden Start in Mozilla Firefox for temporary testing.

Linden is an independent project and is not an official Mozilla product.
