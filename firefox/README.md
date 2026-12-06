# Linden for Firefox — foundation

Linden is being developed as a Firefox-based browser distribution. Its intended browser engine is Mozilla **Gecko** (with **SpiderMonkey**), not Chromium, Electron, CEF or WebView2.

## What exists in this repository

- `newtab/`: Firefox WebExtension that replaces the new-tab page.
- `theme/userChrome.css`: optional Firefox browser-chrome styling.
- `distribution/distribution.ini`: starting set of default preferences for Linden profiles.
- `branding/linden-drop.svg`: original Linden mark.
- `build/mozconfig.win` and `build/prepare-source.ps1`: initial Windows Mozilla source-build preparation files.
- Linden Start provides its own search-results interface for web, images, news, videos, shopping and maps.

**Important:** Gecko is currently supplied by the Mozilla Firefox installation used for testing. This repository does not contain a fork or vendored copy of Gecko, a compiled Linden browser binary, or a completed installer. The build folder is a starting scaffold, not proof that a Linden Gecko build has succeeded. Do not describe the project as an independently maintained Gecko engine fork.

## Linden Search

Read [the search-engine setup](search-engine/README.md). It combines a small first-party crawler and persistent local index with a self-hosted SearXNG service that queries independent Brave/Wikimedia sources. Google and Bing are excluded from the configured SearXNG engine allow-list.

The crawler is an early milestone, not a world-scale index. It starts from selected Mozilla/MDN pages, respects robots.txt, discovers URLs from bounded XML sitemaps and persists a crawl queue and local index in a Docker volume. Each manual run processes up to 25 pages by default. Broad web discovery still uses the independent upstream index.

### Windows search-service setup

1. Make sure Docker Desktop is running.
2. In PowerShell:

   `cd $HOME\Linden-Firefox-Test`

   `git pull origin firefox`

   `cd firefox\search-engine`

   `powershell -ExecutionPolicy Bypass -File .\start.ps1`

3. Check `Invoke-RestMethod http://127.0.0.1:8787/health`.
4. Do not run another full crawl until the sitemap queue growth issue is fixed.
5. In actual Mozilla Firefox, open `about:debugging#/runtime/this-firefox`, load/reload Linden Start and open a new tab.

The gateway binds only to `127.0.0.1:8787) on the local PC; it is not exposed as a public service.

## Browser distribution status

The present test path is Firefox Desktop plus the Linden Start extension and optional userChrome styling. A standalone Linden distribution still requires a reproducible Mozilla source build, integration of the extension and branding, verified browser-chrome changes, a Windows installer, update/uninstall behavior, security review and compatibility/performance testing.

See [the Windows Gecko build notes](build/README.md). The current source preparation script downloads Mozilla source and copies a mozconfig; it does not build or install a browser by itself.

Linden is an independent project and is not an official Mozilla product.
