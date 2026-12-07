# Linden

Linden is an independent desktop browser project built around Mozilla Gecko. The desktop application and browser-owned services are written in Rust where they belong to Linden. Gecko remains Mozilla's rendering engine.

Linden's interface uses the existing gold-drop mark, dark graphite surfaces and restrained brass accents. The browser should feel like a working desktop application: clear navigation, useful controls, readable content and quiet visual effects. The Start page should feel like a browser: search and recent sites come first, with news below.

## Current state

The repository contains:

- `desktop-rust/`: Rust desktop controller, Gecko runtime discovery, isolated profile setup, settings and local search ranking.
- `firefox/build/`: Mozilla source preparation, Linden branding, extension packaging and Gecko distribution staging.
- `firefox/newtab/`: Firefox WebExtension for Linden Start and the provider sidebar. Firefox WebExtensions still use JavaScript for their extension API.
- `firefox/search-engine/`: the existing Node.js search gateway, crawler and SearXNG integration. This is still a migration target; the first local BM25 ranking implementation has been ported to Rust, but production search is not yet wired to that Rust module.
- `desktop-rust/packaging/`: Windows, macOS and Linux launcher packaging. The scripts can accept a future built Gecko directory, but the current release workflow does not supply one.

The Rust launcher now looks for a bundled runtime first. It supports `LINDEN_GECKO_BIN` and `LINDEN_GECKO_DIR`, then checks the platform's application bundle locations. During this transition it can still fall back to a separately installed Firefox. That fallback is temporary compatibility behavior, not the final distribution design.

**The current installer is a Linden launcher, not yet a self-contained Gecko browser.** It still needs a full branded Firefox build, signed Linden Start extension, browser UI integration and visual testing on Windows, macOS and Linux.

## Install a published build

Releases are published from the [Linden Releases page](https://github.com/ftrevino739-ctrl/Linden/releases). The cross-platform release workflow is now in the repository, but the first release has not been published yet. The download commands below will work after a maintainer runs the workflow and the release assets appear.

### Windows 10/11

Open PowerShell:

```powershell
$installer = Join-Path $env:TEMP "Linden-Setup-x64.exe"
Invoke-WebRequest "https://github.com/ftrevino739-ctrl/Linden/releases/latest/download/Linden-Setup-x64.exe" -OutFile $installer
Start-Process -FilePath $installer
```

The setup is per-user and does not require administrator privileges. Until Linden ships its own Gecko build, install Mozilla Firefox separately.

### macOS

Open Terminal:

```sh
curl -fL "https://github.com/ftrevino739-ctrl/Linden/releases/latest/download/Linden-macos-universal.dmg" -o "$TMPDIR/Linden-macos-universal.dmg"
mkdir -p "$TMPDIR/linden-mount"
hdiutil attach "$TMPDIR/Linden-macos-universal.dmg" -mountpoint "$TMPDIR/linden-mount"
ditto "$TMPDIR/linden-mount/Linden.app" "/Applications/Linden.app"
hdiutil detach "$TMPDIR/linden-mount"
```

The initial package is unsigned and not notarized. macOS may block it until a signed and notarized release is available. The app still needs a separate Firefox installation until the branded Gecko runtime is included.

### Ubuntu and Debian

```sh
curl -fL "https://github.com/ftrevino739-ctrl/Linden/releases/latest/download/Linden-Launcher-linux-x86_64.deb" -o /tmp/Linden-Launcher-linux-x86_64.deb
sudo apt install /tmp/Linden-Launcher-linux-x86_64.deb
```

### Fedora

```sh
curl -fL "https://github.com/ftrevino739-ctrl/Linden/releases/latest/download/Linden-Launcher-linux-x86_64.rpm" -o /tmp/Linden-Launcher-linux-x86_64.rpm
sudo dnf install /tmp/Linden-Launcher-linux-x86_64.rpm
```

### Other Linux distributions

```sh
curl -fL "https://github.com/ftrevino739-ctrl/Linden/releases/latest/download/Linden-Launcher-linux-x86_64.tar.gz" -o /tmp/Linden-Launcher-linux-x86_64.tar.gz
mkdir -p "$HOME/Applications"
tar -xzf /tmp/Linden-Launcher-linux-x86_64.tar.gz -C "$HOME/Applications"
cd "$HOME/Applications/linden-linux-x64"
./install.sh
```

The portable install writes the launcher under `~/.local/bin`. It keeps Linden's browser profile and settings under the normal per-user data directory. The uninstaller leaves that personal data in place.

## Publish a release

The workflow is [Publish Linden Launcher](.github/workflows/publish-launcher.yml).

A maintainer can publish the first launcher release from GitHub:

1. Open the repository's Actions tab and select **Publish Linden Launcher**.
2. Select **Run workflow** on the `main` branch.
3. Enter a version such as `0.2.0`.
4. Wait for the Windows, macOS and Linux jobs to finish. The publish job creates a GitHub Release and uploads the installer files.

A release can also be started by pushing a tag in the form `launcher-v0.2.0`. The workflow builds the Rust launcher, not the standalone Gecko browser. Do not describe that release as the completed Linden browser.

The macOS package is currently unsigned and unnotarized. Windows code signing and signed Linux repository metadata are not configured yet.

The [Rust and Gecko architecture guide](docs/gecko-rust-architecture.md) records the runtime lookup order, bundle paths, source-build process and staged Rust migration.

## Test the Start page in Firefox

The browser UI tests open Linden Start in Firefox with local history, feed and search fixtures. They cover the desktop and mobile layouts, the history dialog, bookmarklet creation and rejected external links.

```sh
cd firefox/tests/ui
npm install
npx playwright install firefox
npx playwright test
```

GitHub Actions stores the screenshots and HTML report in the `linden-start-firefox-ui` artifact for 14 days. Firefox is used for UI verification; Playwright does not add a browser engine to Linden's installers.

## Build and test the Rust code

Install the stable Rust toolchain. From the repository root:

```sh
cd desktop-rust
cargo test
cargo build --release
```

The executable is written to:

- Windows: `desktop-rust/target/release/linden.exe`
- macOS/Linux: `desktop-rust/target/release/linden`

To point the launcher at a non-standard Gecko or Firefox executable:

PowerShell:

```powershell
$env:LINDEN_GECKO_BIN = "C:\path\to\gecko\firefox.exe"
```

macOS/Linux:

```sh
export LINDEN_GECKO_BIN="/path/to/gecko/firefox"
```

Alternatively, set `LINDEN_GECKO_DIR` to a directory containing `linden` or `firefox`. The current launcher retains `LINDEN_FIREFOX_BIN` as a compatibility override.

Run the launcher:

```sh
./target/release/linden
./target/release/linden https://example.com
./target/release/linden --search "privacy browser"
./target/release/linden --print-config
```

The desktop build tests also cover the Rust Gecko profile controller and the Rust BM25 ranking module. The production search gateway still uses Node.js, so the Rust ranking port is not yet the active search path.

## Build the Firefox/Gecko source

The cross-platform preparation scripts and Mozilla build notes are in [firefox/build/README.md](firefox/build/README.md). They bootstrap a Firefox source checkout, create the Linden branding directory and write the platform `mozconfig`.

Mozilla Artifact Mode is the intended first build for browser chrome, extension and asset integration. It uses prebuilt native components; it cannot validate changes to the compiled Gecko backend. A full Gecko source build is required when Linden changes native C/C++/Rust components. See [Mozilla's build configuration guide](https://firefox-source-docs.mozilla.org/setup/configuring_build_options.html). 

Do not copy a Gecko runtime into a release installer until the actual build has been packaged and launched successfully on that operating system. The packaging scripts accept an optional Gecko directory, but the release workflow currently omits it.

## Search service and crawler

The existing search service still uses Node.js, SearXNG and a local Docker setup. The Rust BM25 module is an initial migration step and does not replace the HTTP gateway, provider adapters or crawler.

The crawler remains paused. Do not start it against the existing `linden-index` Docker volume or delete that volume. The sitemap fixture tests do not replace checking a disposable copy of the current index and queue.

## Product and interface rules

The repository's Linden-specific design and engineering instructions are in [`.agents/skills/linden-product/SKILL.md`](.agents/skills/linden-product/SKILL.md). Read them before changing screens, UI copy, product naming, Rust desktop behavior or release packaging.

The skill keeps the original drop mark, graphite/brass palette, restrained use of glass and the browser's actual tasks at the center of design decisions. It also sets the Rust/Gecko boundary and requires tests plus real platform review before a change is called complete.

## Architecture boundary

Linden's own application logic, profile management, settings, local services and platform integration belong in Rust. Gecko itself is Mozilla's browser engine and is not being rewritten in Rust. Firefox WebExtensions continue to use JavaScript where their APIs require it.

Linden does not use Electron, Chromium, CEF or WebView2. The goal is a branded Gecko runtime with Linden's browser chrome and Rust-owned desktop services.

Linden is an independent project and is not an official Mozilla product.
