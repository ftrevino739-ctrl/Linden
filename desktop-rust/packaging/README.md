# Linden desktop packages

The desktop Rust crate and current CI packages are version `0.3.0`. These packages provide Linden's Rust launcher and operating-system registration. **They do not currently bundle Gecko**, because the desktop build workflow does not yet pass a complete Mozilla Firefox runtime into the packaging scripts. Install Mozilla Firefox separately to use the current desktop packages.

The packaging helpers accept an optional complete Gecko runtime payload, but that path is not release-ready until the runtime is built/staged for each platform and the resulting application is launch-tested without a system Firefox installation. Do not describe a launcher-only package as a standalone Linden browser.

## Packages

- Windows: Linden-Setup-x64.exe
- macOS: Linden-macos-universal.dmg and Linden-macos-universal.zip
- Debian/Ubuntu: Linden-linux-x86_64.deb
- Fedora/RHEL: Linden-linux-x86_64.rpm
- Other Linux distributions: Linden-linux-x86_64.tar.gz

## Local build

From desktop-rust, run cargo test --all-targets, cargo clippy --all-targets and cargo build --release.

For Windows, pass the full staged Firefox directory to Inno Setup using the GeckoDirectory define. On macOS, build-app.sh copies the full Firefox.app bundle into Linden.app/Contents/Resources/Gecko. On Linux, build-packages.sh accepts the extracted Firefox directory as its fourth argument and installs it under /usr/lib/linden/gecko. The portable archive includes the runtime in gecko/.

The launcher checks explicit runtime overrides first, then a packaged Gecko runtime when one is supplied, then the compatibility override and system Firefox. Uninstalling Linden removes application files but preserves the user's profile and settings.

The desktop release workflow does not yet sign Windows installers or notarize the macOS app.


## Operating-system browser integration

Linden declares HTTP/HTTPS URL and HTML/XHTML document handling without silently taking over the user's defaults:

- Windows installs per-user protocol/file ProgIDs and registers its browser capabilities with Windows Default Apps. The user chooses Linden in Windows Settings.
- macOS declares HTTP/HTTPS URL schemes and HTML/XHTML document types in the app bundle. A small universal Swift/AppKit delegate receives Launch Services open events and forwards the targets to the Rust core; it contains no browser policy or navigation logic.
- Linux desktop entries advertise the MIME types and URL schemes. The portable installer refreshes the desktop application cache when `update-desktop-database` is available.

On Linux, a user may explicitly select Linden as the handler with:

```sh
xdg-mime default linden.desktop x-scheme-handler/http
xdg-mime default linden.desktop x-scheme-handler/https
xdg-mime default linden.desktop text/html
```

The Rust launcher starts Gecko without waiting for the browser window to close, which lets desktop environments return control to the calling application promptly. The user's normal browser remains the default until the user changes it.
