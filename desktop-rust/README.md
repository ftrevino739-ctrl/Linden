# Linden Desktop — Rust bootstrap

This is the first Rust desktop milestone. It creates an isolated Linden Firefox profile and launches the installed Mozilla Firefox binary with that profile. It does not modify a user's normal Firefox profile.

## Build

Install Rust stable, then run:

```powershell
cd desktop-rust
cargo build --release
`  ```

The executable is `target/release/linden.exe` on Windows. Optional: set `LINDEN_FIREFOX_BIN` if Firefox is installed in a non-standard location. Pass a URL as the first argument to open it.

## Current boundary

This launcher is Rust, but page rendering and the browser's native tabs, address bar, settings, downloads, and extension system are still supplied by Mozilla Firefox/Gecko. This is deliberately not a WebView2, Electron, or Chromium wrapper. A standalone Linden-branded Gecko build still requires building and packaging Mozilla's source tree. The launcher is not being presented as that finished browser.

The dedicated profile lives under the operating system's Linden application-data directory. The user's default Firefox profile is not changed.
