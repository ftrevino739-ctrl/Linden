# Linden — technical audit

Audit date: 2026-12-06  
Audited revision: `953ea2c8853a02b46d80effc4be177d56404992a` plus the CI trigger fixes immediately following it.

This document distinguishes implemented behavior from intended architecture. A passing unit test is not evidence that a feature has passed interactive browser QA.

## Verified in the repository

- The default branch now contains the Rust-first Gecko foundation, Firefox compatibility layer, search gateway, build preparation files and regression tests.
- Revision `3b71580daebad5f3a823c485d2db89e4c8fcfe8a` passed all three CI jobs (Windows Rust, Linux Rust, Firefox/search). On revision `00894aec67fb45d610f3e92113a63efee2f68e83`, Firefox/search and Linux Rust passed; Windows Rust was still running. Later gateway host-binding corrections are awaiting CI.
- The Firefox foundation workflow validates JavaScript syntax and runs the repository's Node tests.
- The Rust executable creates a separate Linden data directory/profile and launches an installed Firefox binary.
- The search gateway has a results page at `/search` and JSON endpoints for web, images, news, videos, shopping and maps.
- Crawler discovery has URL normalization, same-origin queue rules, queue/seen bounds, redirect allow-list checks and DNS/IP screening.

## Findings — ordered by priority

### High — browser is not yet a standalone Linden application

`desktop-rust` currently acts as a launcher/profile controller. Firefox still owns the actual browser window, tabs, address bar, page rendering, downloads and extension host. There is no independent native Linden window, tab strip, navigation controls or packaged Gecko runtime yet.

**Next:** implement a real Rust desktop shell and define a supported Gecko integration/distribution boundary. Do not label the current executable a completed browser.

### High — crawler must remain paused pending network-safety hardening

The prior user-observed sitemap crawl expanded the pending queue from roughly 10,183 to 20,290 entries. The README correctly tells operators not to run another crawl yet.

Code review also identified network-safety areas that need explicit tests before re-enabling it:
- IPv4-mapped IPv6 and the full set of non-public IPv6 ranges need comprehensive rejection tests.
- DNS is checked before calling `fetch`; the connection may resolve the hostname again, creating a DNS-rebinding/time-of-check-to-time-of-use gap unless the validated address is pinned to the actual connection.
- Sitemap progress across repeated runs and hard global queue bounds need regression coverage using a realistic sitemap index.

**Next:** keep crawler execution disabled, add address-classification and DNS-rebinding tests, pin validated resolution at connection time, and prove bounded incremental sitemap processing. Preserve the existing `linden-index` volume.

### High — AI sidebar is only a provider launcher, not an embedded AI workspace

The sidebar currently displays the active page and offers provider selection, opening the selected provider in a separate tab, and copying the page link/title. It does not yet host the provider alongside the page, pass page context safely into a provider session, or support a first-party Linden AI conversation.

**Next:** test Gecko sidebar constraints and provider CSP/frame restrictions; use a normal tab fallback for providers that block embedding. Never collect provider passwords.

### Medium — search UI does not expose all implemented search verticals

The gateway exposes shopping and maps APIs, but `search.html` currently exposes only Web, Imágenes, Noticias and Vídeos. Image results are rendered as ordinary text links; the page does not display image thumbnails. There is no pagination UI.

**Next:** add Shopping and Maps views, visual image cards with safe URL handling, and pagination. Keep API responses and UI rendering separately tested.

### Resolved — Rust persistence corruption handling

`storage::load` distinguishes missing files from unreadable or malformed JSON. The launcher refuses to overwrite corrupt settings. `storage::save` uses a unique same-directory temporary file, flushes it, and persists it over the destination. Tests cover missing files, malformed JSON, directory creation and replacement. The latest Windows and Linux CI runs passed. Concurrent multi-process ownership and power-loss durability still need dedicated QA.

### High — local search gateway network exposure

The gateway previously listened on `0.0.0.0`, exposing a development search service on every network interface. It now defaults to `127.0.0.1` when run directly. In Docker, the container binds to `0.0.0.0` internally while Compose publishes only `127.0.0.1:8787` on the host. CORS no longer accepts every `moz-extension://` origin; an extension origin must be explicitly configured with `LINDEN_EXTENSION_ORIGIN`. Same-origin access from the local search page remains available. Regression tests assert the loopback-only published host port, the container's internal bind address, and exact extension-origin allow-listing. This reduces LAN exposure but is not authentication against other local processes.

**Next:** add an authenticated local IPC/token boundary before enabling privileged endpoints or a hosted multi-user service.

### Medium — search service has not yet migrated to Rust or production hosting

The search gateway is Node.js and depends on local Docker/SearXNG. This is a development setup, not the final user experience. Public hosting, service authentication/abuse controls, rate limits, privacy policy, monitoring and operational deployment are not complete.

**Next:** specify the Rust service API and migration plan, then deploy a controlled hosted service before asking end users to run Docker.

### Medium — account, sync and full distribution are not implemented

Email/Google accounts, supported Apple sign-in, opt-in sync, installer, update channel, signed extension packaging, clean uninstall and a branded Gecko runtime are still roadmap items.

## Scope and language boundary

Linden-owned desktop logic and backend services should move to Rust. Gecko itself is Mozilla's C++/JavaScript browser engine; Firefox WebExtensions also use JavaScript APIs. Those upstream/compatibility boundaries must not be misrepresented as Rust. No Electron, Chromium, CEF or WebView2 fallback is part of the intended design.

## CI follow-up

Workflow triggers cover `main` and `firefox`. The persistence-hardening commit `3b71580daebad5f3a823c485d2db89e4c8fcfe8a` passed all three jobs. The gateway hardening regression suite passed on `00894aec67fb45d610f3e92113a63efee2f68e83`; the subsequent container-bind adjustment has its own regression assertions and is awaiting CI. Earlier intermediate commits failed due to a malformed Cargo dependency line and an outdated CORS assertion; both were corrected and the later checks passed.

## Release gate

Linden is not ready to be called a completed standalone browser until the native desktop shell, Gecko distribution, core browsing controls, safe provider side panel, persistent user data, installer/update path and cross-platform browser QA are implemented and verified.
