# Linden

Linden is an independent browser project built on Mozilla Gecko. Rust owns the desktop launcher, profile management, address resolution, local search index and search gateway. The page engine and browser frontend are based on Mozilla Firefox; Linden is not an official Mozilla product.

The interface uses charcoal, warm grey and a restrained brass accent. The gold drop is the mark, and the page should take up most of the window.

Linden product guidance: [.agents/skills/linden-product/SKILL.md](.agents/skills/linden-product/SKILL.md).

## Project layout

- `desktop-rust` contains the desktop launcher, private profile setup, settings, local search ranking and Rust search gateway.
- `firefox/newtab` is Linden Start, a Firefox WebExtension. Firefox's extension APIs require JavaScript.
- `firefox/search-engine` contains the crawler, SearXNG configuration and search page. The gateway is Rust; the crawler remains JavaScript and applies DNS, HTTPS, redirect and crawl-boundary checks.
- `firefox/build` pins Mozilla source, prepares Linden branding and builds/packages the browser frontend.
- `mobile` contains Android GeckoView, iOS WKWebView and the shared Rust address resolver, search renderer and storage layer.
- `web-demo` contains the GitHub Pages start screen: Linden branding, a general-web search field and news cards. When opened inside the native desktop app, the page is rendered by Linden’s bundled Gecko runtime; Pages itself cannot host an embedded engine.

## Desktop browser

Desktop release 0.2.0 is the earlier Rust launcher package and requires a separate Firefox installation. The current 0.3.0 work replaces that behaviour with a bundled Gecko runtime in the Windows, macOS and Linux packages. The Rust launcher selects only Linden-named executables inside the package and does not fall back to a system Firefox installation.

The build pins Mozilla Firefox 162.0. It uses Mozilla Artifact Mode to build Linden's browser frontend, branding, JavaScript, CSS and application resources from the pinned source while obtaining the matching native Gecko components from Mozilla's build system. The current pipeline does not claim to compile all native Gecko C/C++/Rust code from source. See [Firefox/Gecko build notes](firefox/build/README.md).

The 0.3.0 packages are not released yet. Do not treat these filenames as available downloads until the [desktop build and release workflow](.github/workflows/desktop-build.yml) completes and its runtime smoke tests pass.

Planned desktop files:
- Windows: `Linden-Setup-x64.exe`
- macOS: `Linden-macos-universal.dmg` and ZIP
- Debian/Ubuntu: `Linden-linux-x86_64.deb`
- Fedora/RHEL: `Linden-linux-x86_64.rpm`
- Other Linux distributions: `Linden-linux-x86_64.tar.gz`

Existing downloads are on the [Linden Releases](https://github.com/ftrevino739-ctrl/Linden/releases) page.

## Rust desktop build

From `desktop-rust`, run:

```sh
cargo test --all-targets
cargo clippy --all-targets -- -D warnings
cargo build --release --bins
```

The launcher is written to `target/release/linden` (or `linden.exe` on Windows); the companion search gateway is `linden-search`.

## Linden Search

The Rust gateway reads its local index and queries the configured SearXNG service. Start the search stack with:

```sh
docker compose -f firefox/search-engine/docker-compose.yml up -d --build
```

The host gateway is bound to `127.0.0.1:8787`. The crawler is a separate service and is not started by that command. The first-party crawler remains deliberately bounded and must pass the crawl-safety regression tests before broad indexing is enabled.

## Mobile

Android embeds Mozilla GeckoView and calls the shared Rust core through JNI. iOS uses Apple's WKWebView with the same Rust core through a C interface; it is not a Gecko build. The shared core resolves ordinary text to Linden's `/search?q=` route and stores history/bookmarks. Mobile web searches open Mojeek's general web results page; desktop Linden Search uses its Qwant-backed SearXNG providers and local index. Wikipedia and Wikinews are not enabled as search providers. Apple's alternative-engine entitlements currently apply only to eligible EU distribution and Japan (iOS 26.2+); Mexico is not eligible, so the Mexico IPA uses WKWebView rather than Gecko.

The [mobile build workflow](.github/workflows/mobile-build.yml) produces an Android debug APK, an unsigned arm64 iPhone IPA for Sideloadly and an iOS Simulator build/smoke test. A physical iOS install still requires signing with an Apple ID through Sideloadly or an appropriate Apple provisioning setup.

See [mobile/README.md](mobile/README.md) for build and installation notes.

## Release and platform notes

The desktop build workflow creates installers only after the Gecko runtime has been built and extracted, then checks the package and launcher integration. Windows signing and macOS signing/notarization remain separate release requirements. Public desktop packages must also pass clean-machine navigation tests before they are released.

Android's debug APK is for testing, not a Play Store release. The unsigned iOS IPA is for sideloading and is not an App Store build. Linden is an independent project, not an official Mozilla product.

Further details: [Desktop packaging](desktop-rust/packaging/README.md) · [Mobile builds](mobile/README.md) · [Linden product guidance](.agents/skills/linden-product/SKILL.md).
