# Building Linden's Gecko base

Linden uses Mozilla Firefox as its browser application and Gecko as its page engine. The files in this directory prepare a Mozilla source checkout; they do not contain a forked Gecko engine or a compiled Linden browser.

Use Mozilla's official bootstrap process to obtain the source and host-specific dependencies. The scripts here then copy Linden's small release configuration into that checkout.

## Build requirements

Mozilla currently documents these minimum host requirements:

| Host | Free disk space | Memory |
|---|---:|---:|
| Windows 10 or later | 40 GB | 8 GB recommended |
| 64-bit Linux | 30 GB | 8 GB recommended |
| Recent macOS | 30 GB | 8 GB recommended |

A full source build downloads and compiles a large codebase. The first build can take hours. Keep the source checkout and build output on a local disk with enough free space.

Official guides:
- [Windows build guide](https://firefox-source-docs.mozilla.org/setup/windows_build.html)
- [Linux build guide](https://firefox-source-docs.mozilla.org/setup/linux_build.html)
- [macOS build guide](https://firefox-source-docs.mozilla.org/setup/macos_build.html)
- [Mozilla build options](https://firefox-source-docs.mozilla.org/setup/configuring_build_options.html)

## Windows

1. Install MozillaBuild using the [Mozilla Windows guide](https://firefox-source-docs.mozilla.org/setup/windows_build.html).
2. Start the MozillaBuild shell with `C:\\mozilla-build\\start-shell.bat`.
3. In the MozillaBuild shell, run the following command, replacing the repository path:

   ```sh
   powershell -NoProfile -ExecutionPolicy Bypass -File "C:/path/to/Linden/firefox/build/prepare-source.ps1"
   ```

   The script opens PowerShell, downloads Mozilla's current `bootstrap.py`, and starts the interactive bootstrap. When it asks for the source destination, use the path printed by the script, normally `C:\\Users\\<user>\\mozilla-source\\firefox`. It then copies `mozconfig.win` into that checkout.
4. When bootstrap asks for a build type, choose Artifact Mode while working on Linden's extension, browser chrome and defaults. Choose a full source build only when you need to change Gecko or Firefox's native C++ code.
5. Return to the MozillaBuild shell and build:

   ```sh
   cd ~/mozilla-source/firefox
   ./mach build
   ./mach run
   ./mach package
   ```

The bootstrap may ask Windows to add Mozilla's build directories to Microsoft Defender exclusions. Review that prompt and the [official Mozilla instructions](https://firefox-source-docs.mozilla.org/setup/windows_build.html). Do not disable antivirus globally. Keep the source path free of spaces and special characters.

## Fedora and other Linux distributions

On Fedora, install the base tools:

```sh
sudo dnf install python3 git curl
mkdir -p "$HOME/mozilla-source"
cd "$HOME/mozilla-source"
curl -LO https://raw.githubusercontent.com/mozilla-firefox/firefox/refs/heads/main/python/mozboot/bin/bootstrap.py
python3 bootstrap.py
```

Follow the bootstrap prompts and select `$HOME/mozilla-source/firefox` as the source directory. Choose Artifact Mode for browser-chrome and extension work; a full source build is only needed when changing native Gecko/Firefox code. Then copy Linden's configuration and build:

```sh
LINDEN_REPO="$HOME/Linden"
bash "$LINDEN_REPO/firefox/build/prepare-source.sh" "$HOME/mozilla-source/firefox"
cd "$HOME/mozilla-source/firefox"
./mach build
./mach run
./mach package
```

Replace `$HOME/Linden` with the location where you cloned this repository. Mozilla maintains the most complete Linux bootstrap support for Ubuntu; other distributions can need additional system packages.

## macOS

Install Homebrew and the Xcode command-line tools, then install Python 3.13 with uv as shown in Mozilla's [macOS guide](https://firefox-source-docs.mozilla.org/setup/macos_build.html):

```sh
xcode-select --install
curl -LsSf https://astral.sh/uv/install.sh | sh
uv python install 3.13 --default
# Open a new terminal so ~/.local/bin is added to PATH.
mkdir -p "$HOME/mozilla-source"
cd "$HOME/mozilla-source"
curl -LO https://raw.githubusercontent.com/mozilla-firefox/firefox/refs/heads/main/python/mozboot/bin/bootstrap.py
python3.13 bootstrap.py
```

Follow the bootstrap prompts and select `$HOME/mozilla-source/firefox` as the source directory. Choose Artifact Mode for browser-chrome and extension work. Use a full source build only when changing native Gecko/Firefox code.

After the bootstrap completes:

```sh
LINDEN_REPO="$HOME/Linden"
bash "$LINDEN_REPO/firefox/build/prepare-source.sh" "$HOME/mozilla-source/firefox"
cd "$HOME/mozilla-source/firefox"
./mach build
./mach run
./mach package
```

Replace `$HOME/Linden` with the repository location. Mozilla's release build configuration produces a DMG, but a downloaded macOS app still needs appropriate signing and notarization. Apple Silicon builds may also need signing to run outside the development environment.

## Build configuration

The platform mozconfig files use two explicit options:
- `--enable-project=browser` selects Firefox Desktop.
- `--enable-release` selects Mozilla's release build settings.

The configuration is intentionally short. Mozilla recommends using the default build options unless a build needs something specific. For a machine with 8 GB RAM, start with Artifact Mode. If a full local build is necessary, add `mk_add_options MOZ_PARALLEL_BUILD=2` to the local `mozconfig` to limit concurrent compilation. This trades build time for lower memory use. Mozilla notes that its build system normally guesses the number of parallel jobs automatically, so set this only if memory pressure makes the default unusable.

## What this does not install yet

A successful `./mach build` produces a Mozilla Firefox build with the Linden build configuration. It does not yet create a complete Linden browser distribution. The remaining integration work includes:

- installing the Linden Start extension under Firefox's distribution extensions directory;
- applying `distribution.ini` and Linden's browser-chrome stylesheet to the exact source revision;
- adding Linden's application icon, product identity and first-run defaults;
- verifying upgrades, profile isolation and clean uninstall;
- producing signed platform packages and completing interactive browser QA.

The existing Rust desktop packages are launcher packages and still require a separately installed Firefox. Do not describe them as the completed Gecko-based Linden browser.

## Gecko integration

Linden does not use a current, supported desktop Gecko embedding SDK. Mozilla's old embedding examples depend on legacy XPCOM interfaces. The near-term route is to build Firefox from Mozilla source and customize its browser chrome, while Rust owns Linden's desktop services and system integration. Gecko remains Mozilla's C++/JavaScript codebase, and Firefox WebExtensions use JavaScript because that is Firefox's extension API.
