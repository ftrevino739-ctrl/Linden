# Linden — technical audit

Audit date: 2026-12-06  
Package workflow revision verified: `37be5b4900fae041b6ba1abed7893c6e5b655062`.

This document distinguishes implemented behavior from intended architecture. A passing unit test is not evidence that a feature has passed interactive browser QA.

## Verified in the repository

- The default branch now contains the Rust-first Gecko foundation, Firefox compatibility layer, search gateway, build preparation files and regression tests.
- Revision `1fc139e08f9b88816042ba7dbe443bd678325fcd` passed Windows Rust, Linux Rust, Firefox/search and the separate Firefox foundation workflow. On revision `942a84582a020f79789fa1031073e5360ddf1c60`, Windows Rust, Linux Rust, Firefox/search and the separate Firefox foundation workflow all passed.
- The Firefox foundation workflow validates JavaScript syntax and runs the repository's Node tests.
- The Rust executable creates a separate Linden data directory/profile and launches an installed Firefox binary.
- The `Linden desktop packages` GitHub Actions run `47685015353` for revision `37be5b4900fae041b6ba1abed7893c6e5b655062` passed on Windows, macOS and Linux. It produced `Linden-Setup-x64.exe` (Windows), a macOS universal `.app`/`.dmg`/`.zip` containing both Apple Silicon and Intel slices, and Linux `.deb`, `.rpm` and `.tar.gz` outputs. CI artifacts are temporary and expire on 2026-12-20. CI installed and uninstalled the Windows installer while checking settings were preserved; validated the macOS plist, both binary architectures and DMG checksum; and inspected Linux package contents plus portable install/launch/uninstall with a fake Firefox binary. These are packaging smoke tests, not desktop GUI QA.
- The Windows installer is per-user Inno Setup. The macOS app bundle is unsigned and not notarized. Linux packages provide a desktop entry and app icon. All packages install only the Rust launcher; Firefox/Gecko remains a separate runtime prerequisite.
- The search gateway has a results page at `/search` and JSON endpoints for web, images, news, videos, shopping and maps.
- Crawler discovery has URL normalization, same-origin queue rules, queue/seen bounds, redirect allow-list checks and conservative IPv4/IPv6 address classification tests. HTTPS requests now use `https.request` with a custom lookup that pins the socket to the previously validated public IP. Regression tests check the pinned lookup callback for IPv4 and reject private/invalid values.

## Findings — ordered by priority

### High — browser is not yet a standalone Linden application

`desktop-rust` currently acts as a launcher/profile controller. Firefox still owns the actual browser window, tabs, address bar, page rendering, downloads and extension host. There is no independent native Linden window, tab strip, navigation controls or packaged Gecko runtime yet. The build notes now record the practical route: build Firefox from Mozilla source and customize its Gecko-rendered browser chrome. The historical desktop embedding examples rely on legacy XPCOM interfaces and are not a current supported SDK.

**Next:** produce a reproducible branded Firefox build with Linden chrome, then move Rust-owned services and system integration behind a narrow interface. A separate Rust-native window embedding Gecko remains blocked unless Linden takes on a substantial C++/XPCOM integration layer or Mozilla ships a supported desktop embedder API.

### High — crawler must remain paused pending network-safety hardening

The prior user-observed sitemap crawl expanded the pending queue from roughly 10,183 to 20,290 entries. The README correctly tells operators not to run another crawl yet.

The crawler now validates all DNS answers as public and pins the HTTPS socket to one of those addresses, so the request does not perform a second hostname resolution. Tests cover representative private/reserved IPv4 and IPv6 addresses and the pinned lookup callback. These are unit/regression tests, not a live adversarial DNS-rebinding test. The earlier sitemap queue growth issue and bounded incremental sitemap processing are still unresolved.

**Next:** keep crawler execution disabled until sitemap progress persistence, global queue caps and realistic sitemap-index tests are complete. Preserve the existing `linden-index` volume.

### High — provider sidebar is only a launcher, not an embedded workspace

The sidebar displays the active page, lets the user choose a provider, copies the page title and URL on request, and opens that provider in a normal tab. It does not embed provider pages or start a first-party Linden conversation.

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

The first cross-platform launcher packages now exist: Windows Inno Setup, macOS universal app disk image, Linux DEB/RPM and a portable Linux archive. They are CI test artifacts, not signed public releases. Email/Google accounts, supported Apple sign-in, opt-in sync, update channel, signed extension packaging, a bundled branded Gecko runtime and a standalone Linden browser UI remain unimplemented.

## Scope and language boundary

Linden-owned desktop logic and backend services should move to Rust. Gecko itself is Mozilla's C++/JavaScript browser engine; Firefox WebExtensions also use JavaScript APIs. Those upstream/compatibility boundaries must not be misrepresented as Rust. No Electron, Chromium, CEF or WebView2 fallback is part of the intended design.

## CI follow-up

Workflow triggers cover `main` and `firefox`. Latest package workflow run `47685015353` passed all three OS jobs at revision `37be5b4900fae041b6ba1abed7893c6e5b655062`. The Linux package smoke test reported: `Linux package smoke tests passed: DEB, RPM, portable install/launch/uninstall.` The Windows installer/uninstaller smoke test and macOS universal bundle/DMG checks also passed. The Rust/Node project-check run `47684870688` and Firefox foundation run `47684870601` also passed their jobs. Manual visual testing on physical devices remains outstanding. Clippy is run without `-D warnings`; style warnings do not block packaging, so this is not a claim of warning-free code. Earlier initial package workflow attempts failed because `-D warnings` promoted existing Clippy suggestions to errors; that strict flag was removed.

## Release gate

Linden is not ready to be called a completed standalone browser until its own browser UI, a bundled branded Gecko runtime, core browsing controls, safe provider side panel, persistent user data, signed/notarized public installers, update path and interactive cross-platform browser QA are implemented and verified. The current launcher package builds passed CI, but have not yet passed manual visual QA on physical Windows, macOS and Linux desktops.
