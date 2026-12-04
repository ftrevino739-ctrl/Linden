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

## Linden Search status

Linden has started its own index, but it is still a small crawler index, not a full-web search index. Broad discovery also uses independent Brave/Wikimedia sources through SearXNG. See [Linden Search](firefox/search-engine/README.md) for the actual implementation and limitations.

## Start here

1. Read the [Firefox foundation and current limitations](firefox/README.md).
2. Start the [Linden Search service](firefox/search-engine/README.md).
3. Load Linden Start in Mozilla Firefox for temporary testing.

Linden is an independent project and is not an official Mozilla product.
