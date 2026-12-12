# Linden Desktop — Rust foundation

This crate is the cross-platform Rust foundation for Linden. It manages an isolated Gecko profile, Linden settings, URL/search input resolution and the local search service.

## Build locally

Install stable Rust, then run from `desktop-rust`:

```sh
cargo test --all-targets
cargo clippy --all-targets
cargo build --release --bins
```

Run `target/release/linden` on macOS/Linux or `target/release/linden.exe` on Windows. Pass a URL to open a page, use `--search` to force a search, or run `--help`, `--version` and `--print-config`. The first `--print-config` call creates the default settings file.

## Windows installer

The `Linden-Setup-x64.exe` installer places the Rust launcher, Linden Search companion, app icon and matching Gecko runtime in the same per-user application directory. The default homepage and address-bar search use Linden Pages and its first-party static index. A fresh installation opens the Linden GitHub Pages start screen inside the bundled Gecko browser. It registers Linden as an available HTTP/HTTPS and HTML handler and creates a Start menu shortcut. It does not silently change the default browser.

After installation, opening the Linden shortcut or choosing Linden as the default browser starts the bundled Gecko executable at `gecko/linden.exe`. The Rust launcher selects that packaged runtime explicitly; it does not search for, require, or launch an independently installed Firefox. The Gecko process is the rendering/browser runtime inside Linden, not an external Firefox application. The GitHub Pages site itself remains static and uses Gecko because Linden opens it in its own bundled engine; opening that URL in another browser naturally uses that browser’s engine.

## macOS and Linux packages

GitHub Actions creates:

- macOS: `Linden-macos-universal.dmg` and `.zip` (Apple Silicon + Intel; unsigned and not notarized).
- Debian/Ubuntu: `.deb`.
- Fedora/RHEL: `.rpm`.
- Other Linux distributions: portable `.tar.gz`.

The packages include the matching Gecko runtime and Linden's Rust launcher. Default free-text searches open Linden Pages with the query; the optional local Rust gateway remains available for the desktop extension and local index experiments. The Linux packages register Linden as an available handler without silently replacing the user's default browser.

## Build boundary

The build pins Mozilla Firefox 162.0 as the upstream Gecko source. Mozilla Artifact Mode supplies matching prebuilt native Gecko components; the build compiles Linden's browser frontend, branding, application resources and packaging against that pinned revision. The complete native Gecko engine is not claimed to have been compiled from source. The packaged runtime is renamed and branded as Linden and is launched directly by Linden's Rust controller.

Linden-owned desktop logic and services are Rust. Gecko remains Mozilla's C++/JavaScript codebase; Firefox WebExtensions use JavaScript because that is their extension API. No Electron, Chromium, CEF or WebView2 fallback is part of this project.

## Release status

CI artifacts are test packages, not public releases. Public desktop release requires successful Windows/macOS/Linux package and runtime smoke tests, followed by manual clean-machine navigation QA. Windows signing and macOS signing/notarization remain separate release requirements.
