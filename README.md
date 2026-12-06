# Linden

Linden is an independent browser project built around **Mozilla Gecko / Firefox**, with a restrained dark Liquid Glass interface, its own search experience, recent-site shortcuts, bookmarklets, and an AI side panel.

## Non-negotiable direction

- **No Electron, Chromium, CEF, or WebView2.**
- Linden-owned desktop application logic and services are being implemented in Rust.
- Gecko remains the page-rendering engine. Mozilla's Gecko/Firefox source is primarily C++ and JavaScript; rewriting Gecko itself in Rust is not realistic or required to keep Linden's application code Rust.
- Firefox WebExtensions currently require JavaScript for extension APIs. That compatibility layer is not the native desktop application.
- Minimal dark Liquid Glass: neutral translucent surfaces, soft blur, subtle borders, no neon, no fluorescent gold, no decorative AI slogans.

## Current repository layout

- `desktop-rust/`: Rust application foundation, Gecko profile manager, address/search input resolver, settings model, provider definitions and serializable history/bookmark records.
- `firefox/newtab/`: current Firefox WebExtension compatibility layer for Linden Start, recent sites/favicons, search categories, bookmarklets and AI sidebar.
- `firefox/theme/` and `firefox/distribution/`: Firefox chrome styling and distribution defaults.
- `firefox/search-engine/`: current search implementation and its crawler. **This service is still Node.js/SearXNG and is a migration target; it is not yet Rust.** Its Docker-based local setup is temporary, not the intended forever-user installation.
- `firefox/build/`: Mozilla source-build preparation. It does not yet produce a Linden installer.

The old Electron/React prototype and its Node build configuration have been removed from the active `firefox` branch. They remain recoverable from Git history, but are not part of Linden's current architecture.

## What the Rust milestone currently does

The Rust executable:
- creates a separate Linden data directory and Gecko profile;
- stores a typed settings file;
- resolves address-bar input into a URL or Linden search URL;
- writes quiet Liquid Glass Firefox chrome preferences;
- starts an installed Firefox/Gecko binary without touching the user's normal Firefox profile.

It is a **Rust Gecko controller/bootstrap**, not yet a self-contained browser window. Firefox currently supplies the actual browser chrome, tabs, address bar, web rendering, downloads and extension host. A standalone Linden-branded Gecko distribution still needs a reproducible Mozilla source build, extension packaging/signing, installer, update/uninstall flow and browser-level QA.

## Build the Rust foundation

Install Rust stable, then from the repository root:

```powershell
cd desktop-rust
cargo test
cargo build --release
`  ```

Windows executable: `desktop-rust/target/release/linden.exe`.

Optional Firefox path override:

```powershell
$env:LINDEN_FIREFOX_BIN = "C:\Program Files\Mozilla Firefox\firefox.exe"
`  ```

Run Linden, open a URL, or search:

```powershell
.\target\release\linden.exe
.\target\release\linden.exe https://example.com
.\target\release\linden.exe --search "privacy browser"
.\target\release\linden.exe --print-config
`  ```

The Rust CI checks Windows and Linux builds, unit tests and Clippy.

## Accounts and AI providers

The intended account system is Linden-owned (email and Google on desktop; Apple sign-in where supported on iOS), with opt-in sync. This is not implemented yet. Provider choices include ChatGPT, Claude, Gemini, Perplexity and Copilot. Provider login must happen on the provider's real origin; sites that block embedded sign-in will open in a normal Gecko tab or supported side panel. Linden must never collect provider passwords.

## Search and Docker

Today the search gateway uses Docker Desktop locally. This is a development arrangement only. A public release should use Linden-operated server infrastructure with abuse prevention, rate limits, privacy controls, monitoring and a maintained index, so end users do not install Docker. The search gateway migration from Node.js to Rust and the server deployment are still pending.

The crawler has a known persistent sitemap queue growth issue. Do not run another full crawl until that is fixed and regression-tested. Never delete the `linden-index` Docker volume during troubleshooting.

Linden is an independent project and is not an official Mozilla product.
