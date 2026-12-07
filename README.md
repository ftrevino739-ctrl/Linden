# Linden

Linden is a desktop browser built on Mozilla Gecko. The desktop controller, profile handling, address parsing and search gateway are written in Rust. Firefox provides the page engine.

The interface uses charcoal, warm grey and a small brass accent. The drop is the mark; the page should take up most of the window.

## Project layout

- desktop-rust contains the launcher, profile setup, settings, local search ranking and Rust search gateway.
- firefox/newtab is Linden Start, a Firefox WebExtension. Firefox's extension APIs require JavaScript.
- firefox/search-engine contains the crawler, SearXNG configuration and data files. The gateway is Rust; the crawler remains JavaScript while its DNS, HTTPS and redirect checks are ported.
- firefox/build prepares and brands a Mozilla Firefox source checkout.
- mobile contains Android GeckoView, iOS WKWebView and the shared Rust URL resolver.

Desktop release 0.2.0 contains the Rust launcher only and requires Firefox separately. The next desktop release, 0.3.0, is being prepared with Mozilla's official Firefox runtime inside each installer. That runtime is not a separately source-built Linden Gecko fork.

## Desktop downloads

Open the [Linden Releases](https://github.com/ftrevino739-ctrl/Linden/releases) page.

Release 0.2.0 includes Windows, macOS and Linux launcher packages. The planned 0.3.0 files are:
- Windows: Linden-Setup-x64.exe
- macOS: Linden-macos-universal.pkg, DMG and ZIP
- Debian/Ubuntu: Linden-linux-x86_64.deb
- Fedora/RHEL: Linden-linux-x86_64.rpm
- Other Linux distributions: Linden-linux-x86_64.tar.gz

Do not treat 0.3.0 as available until its [release workflow](.github/workflows/publish-launcher.yml) finishes successfully.

## Rust desktop build

From desktop-rust, run cargo test --all-targets, cargo clippy --all-targets and cargo build --release. The launcher is written to target/release/linden (or linden.exe on Windows).

## Linden Search

The gateway is a Rust binary used by Linden Start. It reads the local index from /data/index.json and talks to SearXNG. Start the service with:

    docker compose -f firefox/search-engine/docker-compose.yml up -d --build

The gateway is published only on 127.0.0.1:8787. The crawler is separate and is not started by that command.

## Mobile

Android embeds Mozilla GeckoView and calls the shared Rust URL resolver through JNI. iOS uses WKWebView and the same Rust resolver through a C interface.

The [mobile build workflow](.github/workflows/mobile-build.yml) produces an Android debug APK and an iOS simulator app archive. A device IPA is exported only when an Apple signing certificate and matching provisioning profile are configured in GitHub Actions secrets.

See [mobile/README.md](mobile/README.md) for build and installation notes.

## Release and platform notes

The desktop [Publish Linden Browser](.github/workflows/publish-launcher.yml) workflow rebuilds the Windows installer, macOS app and Linux packages before creating a new release.

The mobile workflow is separate. Android's debug APK is for testing, not a Play Store release. The iOS simulator archive is not an installable device IPA.

The macOS app is not yet notarized and the Windows installer is not code-signed. Linden is an independent project, not an official Mozilla product.

Further details: [Firefox/Gecko build notes](firefox/build/README.md) · [Desktop packaging](desktop-rust/packaging/README.md) · [Mobile builds](mobile/README.md).

Project implementation notes: [.agents/skills/linden-product/SKILL.md](.agents/skills/linden-product/SKILL.md).

Project implementation notes: [.agents/skills/linden-product/SKILL.md](.agents/skills/linden-product/SKILL.md).
