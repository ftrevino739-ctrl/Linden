# Linden Desktop — Rust foundation

This crate is Linden's cross-platform Rust application foundation. It manages an isolated Gecko profile, Linden settings, URL/search input resolution and Firefox startup.

## Build locally

Install the current stable Rust toolchain, then run from `desktop-rust`:

**Windows (PowerShell):**
```powershell
cargo test --all-targets
cargo clippy --all-targets -- -D warnings
cargo build --release
.\target\release\linden.exe
```

**macOS and Linux:**
```sh
cargo test --all-targets
cargo clippy --all-targets -- -D warnings
cargo build --release
./target/release/linden
```

Pass a URL to open a page or use `--search` to search. Set `LINDEN_FIREFOX_BIN` when Firefox is installed outside the paths detected by Linden.

## Automated platform builds

The GitHub Actions workflow `.github/workflows/desktop-build.yml` builds and tests on Windows, macOS and Linux. Each successful run uploads a platform-specific archive. CI artifacts are temporary (14-day retention), not signed public releases.

## Current limitations

This executable is not yet the finished standalone browser UI. Firefox supplies Gecko, the actual window, tabs, address bar, web rendering, downloads and extension host. Linden creates a separate profile and does not alter the user's normal Firefox profile.

The current CI packages the Rust executable only. It does not bundle Firefox/Gecko, create a macOS `.app`/DMG, a Windows installer/MSIX, or Linux DEB/RPM/AppImage/Flatpak. Those require a reproducible branded Gecko build, platform-specific packaging, signing/notarization and update infrastructure.

## Architecture boundary

Linden-owned desktop logic and services are intended to be Rust. Gecko itself remains Mozilla's C++/JavaScript codebase; it is not being falsely described as Rust. Firefox WebExtensions use JavaScript because that is Firefox's extension API. No Electron, Chromium, CEF or WebView2 fallback is part of this project.
