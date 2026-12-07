# Linden desktop packages

Desktop release 0.2.0 contains the Rust launcher only and still requires Firefox to be installed separately. The upcoming 0.3.0 release is being prepared with Mozilla's official Firefox runtime inside the Windows, macOS and Linux installers.

The bundled engine is Mozilla Firefox/Gecko with a Linden profile and browser defaults. It is not yet a Gecko fork fully built from Linden's own Mozilla source checkout; the source preparation work is documented in firefox/build.

## Packages

- Windows: Linden-Setup-x64.exe
- macOS: Linden-macos-universal.dmg and Linden-macos-universal.zip
- Debian/Ubuntu: Linden-linux-x86_64.deb
- Fedora/RHEL: Linden-linux-x86_64.rpm
- Other Linux distributions: Linden-linux-x86_64.tar.gz

## Local build

From desktop-rust, run cargo test --all-targets, cargo clippy --all-targets and cargo build --release.

For Windows, pass the full staged Firefox directory to Inno Setup using the GeckoDirectory define. On macOS, build-app.sh copies the full Firefox.app bundle into Linden.app/Contents/Resources/Gecko. On Linux, build-packages.sh accepts the extracted Firefox directory as its fourth argument and installs it under /usr/lib/linden/gecko. The portable archive includes the runtime in gecko/.

The launcher checks explicit runtime overrides first, then the packaged app runtime, then the compatibility override and system Firefox. Uninstalling Linden removes application files but preserves the user's profile and settings.

The desktop release workflow does not yet sign Windows installers or notarize the macOS app.
