# Linden

Linden is a Gecko-based browser project. The repository currently contains a Rust launcher, a Firefox extension for the start page and sidebar, and a separate search service.

## Non-negotiable direction

- **No Electron, Chromium, CEF, or WebView2.**
- Linden-owned desktop application logic and services are being implemented in Rust.
- Gecko remains the page-rendering engine. Mozilla's Gecko/Firefox source is primarily C++ and JavaScript; rewriting Gecko itself in Rust is not realistic or required to keep Linden's application code Rust.
- Firefox WebExtensions currently require JavaScript for extension APIs. That compatibility layer is not the native desktop application.
- Minimal dark Liquid Glass: neutral translucent surfaces, soft blur, subtle borders, no neon, no fluorescent gold, no decorative AI slogans.

## Current repository layout

- `desktop-rust/`: Rust application foundation, Gecko profile manager, address/search input resolver, settings model, provider definitions and serializable history/bookmark records.
- `firefox/newtab/`: current Firefox WebExtension compatibility layer for Linden Start, recent sites/favicons, search categories, bookmarklets and provider sidebar.
- `firefox/theme/` and `firefox/distribution/`: Firefox chrome styling and distribution defaults.
- `firefox/search-engine/`: current search implementation and its crawler. **This service is still Node.js/SearXNG and is a migration target; it is not yet Rust.** Its Docker-based local setup is temporary, not the intended forever-user installation.
- `firefox/build/`: Mozilla source bootstrap, Linden product identity and branding, XPI packaging, and distribution staging scripts. They prepare a Firefox source checkout but do not yet produce a bundled Gecko browser.
- `desktop-rust/packaging/`: CI/local builders for a Windows installer, macOS universal app bundle, Linux DEB/RPM and portable archive. These packages still require a separately installed Firefox.
- `packaging/`: per-user install/uninstall scripts for extracted launcher archives.
- `docs/unslop-workflow.md` and `UNSLOP-PLATFORM-REVIEW.md`: how to use Unslop and review the app across operating systems.

The old Electron/React prototype is not part of the current architecture.

## What the Rust milestone currently does

The Rust executable:
- creates a separate Linden data directory and Gecko profile;
- stores a typed settings file;
- resolves address-bar input into a URL or Linden search URL;
- writes quiet Liquid Glass Firefox chrome preferences;
- starts an installed Firefox/Gecko binary without touching the user's normal Firefox profile.

The executable is a Rust launcher and profile controller, not a self-contained browser. Firefox still supplies the window, tabs, address bar, rendering, downloads and extension host. The next distribution step is a reproducible Firefox source build with Linden's browser chrome, followed by packaging, updates and browser QA.

## Build the Rust foundation

Install Rust stable, then from the repository root:

```powershell
cd desktop-rust
cargo test
cargo build --release
```

Windows executable: `desktop-rust/target/release/linden.exe`.

Optional Firefox path override:

```powershell
$env:LINDEN_FIREFOX_BIN = "C:\Program Files\Mozilla Firefox\firefox.exe"
```

Run Linden, open a URL, or search:

```powershell
.\target\release\linden.exe
.\target\release\linden.exe https://example.com
.\target\release\linden.exe --search "privacy browser"
.\target\release\linden.exe --print-config
```

The desktop package workflow builds and tests the launcher on Windows, macOS and Linux. It creates `Linden-Setup-x64.exe`, a universal macOS `.dmg`/`.zip`, and Linux `.deb`, `.rpm` and `.tar.gz` packages. These packages still require Firefox/Gecko installed separately. They are unsigned CI artifacts retained for 14 days, not a self-contained browser release. Download the three platform artifacts from the [latest successful run](https://github.com/ftrevino739-ctrl/Linden/actions/runs/47686611001).

## Accounts and AI providers

The intended account system is Linden-owned (email and Google on desktop; Apple sign-in where supported on iOS), with opt-in sync. This is not implemented yet. Provider choices include ChatGPT, Claude, Gemini, Perplexity and Copilot. Provider login stays on each provider's own website. The current sidebar copies the active page title and URL when requested, then opens the selected provider in a normal tab. It does not embed provider pages or handle provider credentials.

## Search and Docker

Today the search gateway uses Docker Desktop locally. This is a development arrangement only. A public release should use Linden-operated server infrastructure with abuse prevention, rate limits, privacy controls, monitoring and a maintained index, so end users do not install Docker. The search gateway migration from Node.js to Rust and the server deployment are still pending.

The crawler remains paused. Sitemap work now uses a persistent queue capped at 5,000 files, a 24-hour checked-sitemap ledger and saved offsets for batches of up to 5,000 URLs. Automated tests cover batch continuation and queue recovery, but the previous queue-growth case has not yet been replayed against a temporary copy of the index. Do not start a crawl or delete the `linden-index` Docker volume.

Linden is an independent project and is not an official Mozilla product.

## Code and interface review

The project includes the [Unslop skill](.agents/skills/unslop/SKILL.md) and its upstream rules for code, documentation, naming, UI copy and frontend design. The [cross-platform review guide](docs/unslop-workflow.md) explains how to apply them on Windows, macOS and Linux. These rules are review guidance, not an automatic scanner or proof that a screen has passed visual QA.
