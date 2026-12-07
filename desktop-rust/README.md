# Linden Desktop — Rust foundation

This crate is the cross-platform Rust foundation for Linden. It manages an isolated Gecko profile, Linden settings, URL/search input resolution and Firefox startup.

## Build locally

Install stable Rust, then run from `desktop-rust`:

```sh
cargo test --all-targets
cargo clippy --all-targets
cargo build --release
```

Run `target/release/linden` on macOS/Linux or `target/release/linden.exe` on Windows. Pass a URL to open a page, use `--search` to force a search, or run `--help`, `--version` and `--print-config`. The first `--print-config` call creates the default settings file. Set `LINDEN_FIREFOX_BIN` if Firefox is installed outside the default paths. Gecko starts as a detached process, so a caller such as a desktop launcher does not stay open until the browser exits.

## Platform packages

GitHub Actions creates:

- Windows: `Linden-Setup-x64.exe` (Inno Setup; per-user install).
- macOS: `Linden-macos-universal.dmg` and `.zip` (Apple Silicon + Intel; unsigned and not notarized).
- Debian/Ubuntu: `.deb`.
- Fedora/RHEL: `.rpm`.
- Other Linux distributions: portable `.tar.gz`.

To download them, open the latest successful **Linden desktop packages** run in GitHub Actions and use its Artifacts section. CI artifacts expire after 14 days. CI checks Linux package metadata and portable install/launch/uninstall, installs and uninstalls the Windows package while confirming user settings survive, and validates the macOS universal app and disk image. These tests do not replace manual GUI QA.

## Operating-system integration

The installers register Linden as an available handler for HTTP/HTTPS links and HTML documents. They do not silently replace the user's default browser. Choose Linden through the operating system's default-app settings. On Linux, the portable installer also refreshes the desktop-entry cache when the utility is installed.

## Runtime prerequisite and limitations

Install Mozilla Firefox before launching Linden. Firefox supplies Gecko, the actual window, tabs, address bar, web rendering, downloads and extension host. Linden creates a separate Firefox profile and does not alter the normal Firefox profile. The packages above install the Rust launcher and OS shortcuts; they do not bundle Gecko or create a standalone browser UI. Install Mozilla Firefox separately until a complete, launch-tested Gecko payload is included in each platform package.

Public releases still need Windows code signing, Apple Developer ID signing/notarization, and signed Linux repository metadata. Browser QA and a branded Gecko runtime are still release blockers.

## Architecture boundary

Linden-owned desktop logic and services are intended to be Rust. Gecko remains Mozilla's C++/JavaScript codebase; Firefox WebExtensions use JavaScript because that is Firefox's extension API. No Electron, Chromium, CEF or WebView2 fallback is part of this project.
