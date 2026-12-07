# Linden desktop packages

The release workflow currently builds **launcher packages**. They contain the Rust application and platform integration; they do not include a validated Firefox/Gecko runtime yet. Until a bundled Gecko build is supplied, install Mozilla Firefox separately.

## Release files

- Windows: `Linden-Setup-x64.exe` (per-user Inno Setup installer).
- macOS: `Linden-macos-universal.dmg` and `Linden-macos-universal.zip` (universal Rust launcher app; unsigned and not notarized).
- Debian/Ubuntu: `Linden-Launcher-linux-x86_64.deb`.
- Fedora/RHEL: `Linden-Launcher-linux-x86_64.rpm`.
- Other Linux distributions: `Linden-Launcher-linux-x86_64.tar.gz`.

The GitHub Release is created by `.github/workflows/publish-launcher.yml`. A maintainer runs the **Publish Linden Launcher** workflow with a version such as `0.2.0`, or pushes a tag such as `launcher-v0.2.0`. The workflow uploads installer files after all platform build jobs pass. No release asset should be linked as available before that workflow completes.

## Local build

From the repository root:

```sh
cd desktop-rust
cargo test
cargo build --release
```

### Windows

Install Inno Setup 6. Run the compiler from PowerShell with the executable path and version:

```powershell
$binary = (Resolve-Path ".\target\release\linden.exe").Path
$script = (Resolve-Path ".\packaging\windows\linden.iss").Path
$compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
& $compiler "/DMyAppVersion=0.2.0" "/DBinaryPath=$binary" $script
```

To include a future packaged Gecko runtime, also pass `/DGeckoDirectory=C:\path\to\gecko\dist\bin`. That folder must contain a working Firefox/Gecko application build, not just a single binary.

### macOS

Build a universal Rust binary with the two targets, then create an app:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
cargo build --release --target aarch64-apple-darwin
cargo build --release --target x86_64-apple-darwin
mkdir -p dist
lipo -create target/aarch64-apple-darwin/release/linden target/x86_64-apple-darwin/release/linden -output dist/linden
bash packaging/macos/build-app.sh dist/linden dist/Linden.app 0.2.0
```

To supply an icon, pass an `.icns` file as argument 4. To stage a built Gecko directory, pass the unpacked Firefox application files from `dist/bin` as argument 5. The macOS app packaging script copies that directory to `Contents/Resources/Gecko`; test the resulting application bundle before shipping it. A Firefox `dist/bin` directory is not automatically a runnable standalone macOS app bundle.

### Linux

Install `dpkg-deb` and `rpmbuild`, then run:

```sh
bash packaging/linux/build-packages.sh target/release/linden dist 0.2.0
```

To include a built Gecko directory:

```sh
bash packaging/linux/build-packages.sh target/release/linden dist 0.2.0 /path/to/firefox/obj-<target>/dist/bin
```

The Debian and RPM packages place it in `/usr/lib/linden/gecko`. The portable archive includes `gecko/`; its installer copies that runtime to `~/.local/share/linden/gecko`. Uninstall removes the installed runtime but keeps the user's Linden profile and settings.

## Runtime lookup

The Rust application checks these locations in order:

1. `LINDEN_GECKO_BIN`, when set to a specific executable.
2. `LINDEN_GECKO_DIR`, when set to a directory containing `linden` or `firefox`.
3. The runtime directory packaged beside Linden for the current operating system.
4. `LINDEN_FIREFOX_BIN`, retained as a temporary compatibility override.
5. A system Firefox installation.

The release workflow currently leaves the Gecko payload empty. This keeps the first launcher release honest; a browser installer must not be described as self-contained until the full Gecko payload is built, staged and tested on that operating system.

## Signing

The current workflow does not sign or notarize the installer files. Public Windows releases need code signing, macOS requires Developer ID signing and notarization, and Linux repository releases need signed repository metadata.
