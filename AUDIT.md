# Linden — technical audit

Audit date: 2026-12-06  
Package workflow revision verified: `fcd926a04b10278ce72de21cfacb51ed4a365dd4`.

This document distinguishes implemented behavior from intended architecture. A passing unit test is not evidence that a feature has passed interactive browser QA.

## Verified in the repository

- The default branch now contains the Rust-first Gecko foundation, Firefox compatibility layer, search gateway, build preparation files and regression tests.
- Revision `1fc139e08f9b88816042ba7dbe443bd678325fcd` passed Windows Rust, Linux Rust, Firefox/search and the separate Firefox foundation workflow. On revision `942a84582a020f79789fa1031073e5360ddf1c60`, Windows Rust, Linux Rust, Firefox/search and the separate Firefox foundation workflow all passed.
- The Firefox foundation workflow validates JavaScript syntax and runs the repository's Node tests.
- The Rust executable creates a separate Linden data directory/profile and launches an installed Firefox binary. The CLI supports `--help`, `--version`, `--open`, `--search` and `--print-config`; first-run settings are saved by the config command. Search text remains on the configured search route, profile preference strings are JSON-escaped before writing `user.js`, and older settings files inherit defaults for missing fields.
- The `Linden desktop packages` run `47686611001` for revision `fcd926a04b10278ce72de21cfacb51ed4a365dd4` passed on Windows, macOS and Linux. It produced a Windows x64 installer, a universal macOS application/disk image/archive, and Linux DEB, RPM and portable archives. CI installed and uninstalled the Windows package while confirming the settings file remained; it validated the macOS universal bundle and disk image, plus Linux package contents and portable install/launch/uninstall. The artifacts expire on 2026-12-20 at about 18:40 UTC. These are launcher packaging tests, not desktop browser GUI QA.
- The Windows installer is per-user Inno Setup. The macOS app bundle is unsigned and not notarized. Linux packages provide a desktop entry and app icon. All packages install only the Rust launcher; Firefox/Gecko remains a separate runtime prerequisite.
- The search gateway has a results page at `/search` and JSON endpoints for web, images, news, videos, shopping and maps.
- The Gecko build track now has Firefox Desktop release configurations for Windows, Linux and macOS, plus source-preparation scripts using Mozilla's current bootstrap flow. The mozconfigs set the Linden executable/app basename, a distinct application ID, vendor and default profile name; they still use Gecko and the Firefox Desktop application shell. The guide distinguishes Artifact Mode for browser-chrome/extension work from full builds needed for native Gecko changes.
- `prepare-branding.py` copies Mozilla's unbranded Firefox branding tree into `browser/branding/linden`, sets the Linden display name and macOS bundle ID, updates localized brand strings, replaces the Nightly update-help links with the Linden GitHub Releases page, changes the About dialog from purple to graphite, and replaces the About artwork with the gold-drop mark. It generates the browser, window, tab, private-browsing and document ICO assets, default PNG sizes, About images and ICNS files. Windows Start-menu tile backgrounds use the graphite palette. On macOS it creates a new `AppIcon.appiconset` and invokes Xcode `actool` to generate `Assets.car` instead of keeping the upstream asset catalog. The source-copy and string-rewrite fixture runs in project CI. macOS branding run `47702761873` executed the full icon generation path and compiled `Assets.car` successfully. This verifies asset generation, not the appearance of those assets inside a completed Firefox browser window.
- Gecko integration now has a local XPI packer and Windows/Unix staging scripts. The packer produces an unsigned XPI for AMO signing. Staging requires an XPI with Mozilla signature metadata and the exact Linden Start add-on ID, then places it under `distribution/extensions/`, copies `distribution.ini`, and adds `userChrome.css` to the default-profile template. The scripts do not run a full signature verification; Firefox performs that when installing the add-on. No completed Gecko build or signed-XPI staging run has been verified on a real desktop yet.
- Crawler discovery has URL normalization, same-origin queue rules, bounded page and sitemap queues, a 24-hour sitemap-check ledger, redirect allow-list checks and conservative IPv4/IPv6 address classification. Sitemap files are read in batches of up to 5,000 locations, with the offset stored in the persistent queue so work can resume after a restart. HTTPS requests use `https.request` with a custom lookup pinned to the previously validated public IP. Tests cover queue persistence, batch offsets, sitemap refresh timing, IPv4/IPv6 restrictions and the pinned lookup callback.

## Findings — ordered by priority

### High — browser is not yet a standalone Linden application

`desktop-rust` currently acts as a launcher/profile controller. Firefox still owns the actual browser window, tabs, address bar, page rendering, downloads and extension host. There is no independent native Linden window, tab strip, navigation controls or packaged Gecko runtime yet. The build notes now record the practical route: build Firefox from Mozilla source and customize its Gecko-rendered browser chrome. The historical desktop embedding examples rely on legacy XPCOM interfaces and are not a current supported SDK.

**Next:** produce a reproducible branded Firefox build with Linden chrome, then move Rust-owned services and system integration behind a narrow interface. A separate Rust-native window embedding Gecko remains blocked unless Linden takes on a substantial C++/XPCOM integration layer or Mozilla ships a supported desktop embedder API.

### High — crawler remains paused pending a controlled fixture test

The prior user-observed sitemap crawl expanded the pending queue from roughly 10,183 to 20,290 entries. Keep the crawler disabled while the new queue logic is checked against a controlled fixture.

The crawler now stores pending sitemap files in a separate queue capped at 5,000 entries and records completed files for a 24-hour refresh interval. It reads each sitemap in batches of up to 5,000 unique URLs and persists the next offset. The page queue is capped at 50,000 entries. Unit tests cover batch continuation, offset persistence, deduplication, origin checks and malformed queue recovery. DNS answers are checked as public and pinned to the HTTPS socket, with unit tests for IPv4/IPv6 restrictions and the pinned lookup callback.

The fixture in `firefox/tests/crawl-discovery.test.mjs` calls the production `discoverSitemaps` function with an injected sitemap response and robots policy. It processes 5,207 unique URLs plus a duplicate fragment entry using temporary index and queue files, persists the offset between two batches and restores the state after each batch. The Firefox/search regression job passed in Actions run `47699766493`. This checks the discovery orchestration and persistence logic without contacting public hosts. It does not test live DNS, HTTPS, remote robots.txt responses, or the existing `linden-index` volume. Keep the crawler disabled against that volume. Before reactivating it, test against disposable copies of the current index and queue, check queue growth and URL uniqueness, and preserve the originals for rollback.

### High — provider sidebar is only a launcher, not an embedded workspace

The sidebar displays the active page, lets the user choose a provider, and opens that provider in a new tab. The page title and URL are copied only after the user activates the copy action. It does not embed provider pages or start a first-party Linden conversation.

**Next:** investigate a provider-approved integration or build a Linden-owned assistant with user-supplied credentials. Provider pages commonly restrict framing; do not bypass those protections or collect passwords.

### Resolved in the standalone search page — Shopping and Maps

`search.html` now exposes Web, Imágenes, Vídeos, Noticias, Compras and Mapas, and calls the existing `/api/shopping` and `/api/maps` endpoints. Map results can display an OpenStreetMap embed and result links. Product results display available thumbnails and price details. The standalone page now renders image thumbnails in a responsive grid. Pagination is still missing.

### Resolved — Rust persistence corruption handling

`storage::load` distinguishes missing files from unreadable or malformed JSON. The launcher refuses to overwrite corrupt settings. `storage::save` uses a unique same-directory temporary file, flushes it, and persists it over the destination. Tests cover missing files, malformed JSON, directory creation and replacement. The latest Windows and Linux CI runs passed. Concurrent multi-process ownership and power-loss durability still need dedicated QA.

### High — local search gateway network exposure

The gateway previously listened on `0.0.0.0`, exposing a development search service on every network interface. It now defaults to `127.0.0.1` when run directly. In Docker, the container binds to `0.0.0.0` internally while Compose publishes only `127.0.0.1:8787` on the host. CORS no longer accepts every `moz-extension://` origin; an extension origin must be explicitly configured with `LINDEN_EXTENSION_ORIGIN`. Same-origin access from the local search page remains available. Regression tests assert the loopback-only published host port, the container's internal bind address, and exact extension-origin allow-listing. This reduces LAN exposure but is not authentication against other local processes.

**Next:** add an authenticated local IPC/token boundary before enabling privileged endpoints or a hosted multi-user service.

### Medium — search service has not yet migrated to Rust or production hosting

The search gateway is Node.js and depends on local Docker/SearXNG. This is a development setup, not the final user experience. Public hosting, service authentication/abuse controls, rate limits, privacy policy, monitoring and operational deployment are not complete.

**Next:** specify the Rust service API and migration plan, then deploy a controlled hosted service before asking end users to run Docker.

### Medium — accounts, sync and full browser distribution are not implemented

The first cross-platform launcher packages now exist: Windows Inno Setup, macOS universal app disk image, Linux DEB/RPM and a portable Linux archive. They are CI test artifacts, not signed public releases. The Gecko source preparation, XPI packing and distribution staging scripts are now present, but no Mozilla-signed Linden Start XPI has been obtained and no complete Firefox build has been staged and visually tested. A reproducible branded Gecko runtime, browser-specific window identity, signed public platform installers, update channel, browser UI integration, accounts and opt-in sync remain unfinished.

### Resolved in the start page — stylesheet and sidebar consistency

The new-tab stylesheet has been consolidated into one responsive dark graphite theme with restrained brass accents. The search field now has a screen-reader label and a dark color-scheme declaration. Search-service errors no longer show Windows-only startup instructions. The sidebar note now matches its behavior: providers open in a new tab, and page context is copied only on request. Automated tests pass; visual review in Firefox on each desktop platform is still outstanding.

### Resolved — external result and provider handling

The Firefox start page and standalone Linden Search results page now validate external navigation and media URLs before assigning them to links or image sources. They reject non-HTTP(S) schemes and URLs containing credentials. Both map views only embed HTTPS `www.openstreetmap.org/export/embed.html` URLs; an arbitrary URL returned in a search payload cannot become an iframe source. Regression tests cover unsafe schemes, credential-bearing URLs and deceptive look-alike map hosts.

RSS cards escape the feed label as well as the title and summary, and tolerate malformed publication dates without rendering `Invalid Date`. The provider sidebar reports clipboard failures but still opens the selected provider in a normal tab; page context is copied only after an explicit click. The sidebar status is announced through an accessible live region. These checks are automated source and rendering tests, not a substitute for opening the browser and testing actual interactions.

## Scope and language boundary

Linden-owned desktop logic and backend services should move to Rust. Gecko itself is Mozilla's C++/JavaScript browser engine; Firefox WebExtensions also use JavaScript APIs. Those upstream/compatibility boundaries must not be misrepresented as Rust. No Electron, Chromium, CEF or WebView2 fallback is part of the intended design.

## CI follow-up

Workflow triggers cover `main` and `firefox`. Project-check run `47705132588` passed the Firefox/search regression suite, including RSS, clipboard-failure and unsafe URL/map-embed tests; Ubuntu Rust tests and Clippy also passed. The Windows Rust job was still running at the last check. Firefox foundation run `47705132598` passed start-page validation. Dedicated macOS branding run `47705132636` passed ImageMagick icon generation and Xcode `actool` compilation of Linden's `Assets.car` using a disposable Firefox-branding fixture. Desktop package run `47686611001` passed Windows installer/uninstaller checks, macOS universal bundle checks and Linux package checks; those artifacts still contain the Rust launcher, not the branded Gecko browser. A full Firefox source build and visual browser QA on physical Windows, macOS and Linux desktops remain outstanding. Clippy runs without `-D warnings`; style warnings do not block packaging.

## Release gate

Linden is not ready to be called a completed standalone browser until its own browser UI, a bundled branded Gecko runtime, core browsing controls, safe provider side panel, persistent user data, signed/notarized public installers, update path and interactive cross-platform browser QA are implemented and verified. The current launcher package builds passed CI, but have not yet passed manual visual QA on physical Windows, macOS and Linux desktops.
