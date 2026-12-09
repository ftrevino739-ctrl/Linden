# Linden desktop packages

The desktop Rust crate and current CI packages are version `0.3.0`. These packages provide Linden's Rust launcher, the local `linden-search` companion service and operating-system registration. The search service starts automatically when Linden opens and binds to loopback (127.0.0.1:8787); a fresh profile opens Linden QSearch. Its index and crawl queue default to the private Linden user-data directory. The packages currently ship the Linden mark as Windows ICO, macOS ICNS, and scalable Linux SVG assets.

**Important desktop runtime limitation:** the current packaged launcher still locates and starts a Gecko/Firefox executable as a separate process. The packages do not yet bundle an independently built, Linden-branded Gecko runtime; on Windows, macOS and Fedora a compatible Firefox/Gecko installation is still required. Do not describe the desktop builds as standalone until a bundled Gecko runtime has been built and tested on clean systems. This is the remaining desktop release blocker.

## Packages

- Windows: Linden-Setup-x64.exe
- macOS: Linden-macos-universal.dmg and Linden-macos-universal.zip
- Debian/Ubuntu: Linden-linux-x86_64.deb
- Fedora/RHEL: Linden-linux-x86_64.rpm
- Other Linux distributions: Linden-linux-x86_64.tar.gz

## Local build

From desktop-rust, run `cargo test --all-targets`, `cargo clippy --all-targets` and `cargo build --release --bins`. The build produces both `linden` and `linden-search`; package both binaries together.

For Windows, pass `BinaryPath` and `SearchBinaryPath` to Inno Setup, plus the full staged Firefox directory using the optional `GeckoDirectory` define. On macOS, set `LINDEN_SEARCH_BINARY` when running `build-app.sh`; the script places it beside the Rust core in `Linden.app/Contents/MacOS`. On Linux, set `LINDEN_SEARCH_BINARY` when running `build-packages.sh`; DEB, RPM and portable packages install the companion beside the launcher. Optional Gecko payloads remain supported on all platforms.

The launcher checks explicit Gecko runtime overrides first, then a packaged Gecko runtime when one is supplied, then the compatibility override and system Firefox. It starts the adjacent `linden-search` companion only when the health endpoint is not already responding. Uninstalling Linden removes application files but preserves the user's profile, search index and settings.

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
