# Linden desktop packages

Linden desktop packages ship a Rust launcher, local Rust `linden-search` service, Linden branding and an included Mozilla Gecko browser runtime. The application is installed and launched as **Linden** with its own Gecko profile and user data. It does not search for or launch a separately installed Firefox. The included Gecko executable is currently taken from the official Mozilla binary distribution; it is not yet a custom Gecko binary compiled from Linden's modified Mozilla source tree.

## Packages

- Windows: `Linden-Setup-x64.exe`
- macOS: `Linden-macos-universal.dmg` and `Linden-macos-universal.zip`
- Debian/Ubuntu: `Linden-linux-x86_64.deb`
- Fedora/RHEL: `Linden-linux-x86_64.rpm`
- Portable Linux: `linden-*-linux-x86_64.tar.gz`

Bundled runtime locations:
- Windows: `{app}/gecko/firefox.exe`
- macOS: `Linden.app/Contents/Resources/Gecko/Firefox.app/Contents/MacOS/firefox`
- Debian/Fedora: `/usr/lib/linden/gecko/firefox`
- Portable Linux after installation: `~/.local/share/linden/gecko/firefox`

## Runtime policy

The launcher accepts explicit developer overrides `LINDEN_GECKO_BIN` and `LINDEN_GECKO_DIR`, then searches only Linden's own bundled runtime locations. It never falls back to `LINDEN_FIREFOX_BIN`, system Firefox locations or PATH. Without a bundled or explicit Gecko runtime, it reports an error instead of opening another browser.

Run `linden --print-gecko` to show the exact Gecko executable selected from Linden's bundle, or `linden --print-config` to print the current Rust configuration. The search companion starts on loopback when Linden opens and stores its data under Linden's private user-data directory.

## Build and verification

Run `cargo test --all-targets`, `cargo clippy --all-targets` and `cargo build --release --bins` from `desktop-rust`. Package both Rust binaries and the Gecko runtime for the target OS. CI inspects installer contents and runs the launcher with a test Gecko executable placed inside the bundle, without a system-browser fallback.

This creates an independently installed Linden application that includes Gecko, but Gecko itself remains Mozilla's browser runtime and browser chrome. The next stage is to complete the Mozilla source build pipeline and integrate Linden's changes into that source build. The current desktop release workflow does not yet sign Windows installers or notarize the macOS app.

## Operating-system integration

Linden registers HTTP/HTTPS and HTML/XHTML handling without silently taking over the user's defaults:

- Windows registers per-user protocol/file ProgIDs and browser capabilities; the user chooses Linden in Windows Settings.
- macOS declares HTTP/HTTPS URL schemes and HTML/XHTML document types; the native Launch Services bridge forwards open events to the Rust core.
- Linux desktop entries advertise MIME types and URL schemes. The portable installer registers desktop metadata when the relevant utilities are present.

On Linux, a user may explicitly select Linden with:

```sh
xdg-mime default linden.desktop x-scheme-handler/http
xdg-mime default linden.desktop x-scheme-handler/https
xdg-mime default linden.desktop text/html
```

Linden's Gecko profile, cookies, settings and browsing data are separate from a user's regular Firefox profile. Uninstalling Linden removes its application files but preserves Linden's user-data directory.
