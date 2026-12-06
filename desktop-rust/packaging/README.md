# Linden platform packages

These packages currently install the Rust launcher and its OS integration. They do not include Mozilla Firefox/Gecko.

- Windows: `Linden-Setup-x64.exe` (Inno Setup installer).
- macOS: `Linden.app` inside `Linden-macos-universal.dmg` (unsigned; not notarized).
- Debian/Ubuntu: `.deb` package.
- Fedora/RHEL: `.rpm` package.
- Other Linux distributions: portable `.tar.gz` archive.

## Runtime prerequisite

Install Mozilla Firefox before launching Linden. The launcher uses a separate Linden profile and starts the installed Gecko binary; it does not modify the ordinary Firefox profile. `LINDEN_FIREFOX_BIN` can point to a non-standard Firefox executable.

## Local package generation

Build the Rust executable first with `cargo build --release` from `desktop-rust`.

Windows: install Inno Setup 6, then run the `.iss` script with `BinaryPath` set to the full path of `target/release/linden.exe`.

macOS: run `packaging/macos/build-app.sh target/release/linden dist/Linden.app 0.2.0`, then create a DMG with `hdiutil`.

Linux: install `dpkg-deb` and `rpmbuild`, then run `packaging/linux/build-packages.sh target/release/linden dist 0.2.0`.

## Signing and release

CI packages are unsigned test artifacts. Public releases still need Windows code signing, an Apple Developer ID signature and notarization, and signed Linux repository metadata. The macOS app must be tested on both Apple Silicon and Intel before claiming universal coverage.
