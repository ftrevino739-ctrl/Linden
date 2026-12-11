# Building Linden's Gecko base

Linden uses Mozilla Firefox as its browser application and Gecko as its page engine. The files in this directory prepare a Mozilla source checkout; they do not contain a forked Gecko engine or a compiled Linden browser.

The build input is pinned in `source-lock.json`: official Firefox release source, version `162.0`, commit `cfabd7d1dce32dfd3e36eb09027f2d5d311e852f`. The exact commit matters because Artifact Mode downloads native components intended for the source revision being built. Update this lock deliberately when Linden moves to another Mozilla release; do not use an unpinned branch head for release builds.

Use Mozilla's official bootstrap process to obtain the source and host-specific dependencies. The source-synchronization scripts verify that the checkout matches the pinned commit and version before preparation. They refuse to replace tracked local edits. The preparation scripts then create `browser/branding/linden` from Mozilla's unbranded branding directory, apply the Linden display name and bundle identifier, generate platform icons from the gold-drop SVG, and copy the Linden `mozconfig`.

## Build requirements

Mozilla currently documents these minimum host requirements:

| Host | Free disk space | Memory |
|---|---:|---:|
| Windows 10 or later | 40 GB | 8 GB recommended |
| 64-bit Linux | 30 GB | 8 GB recommended |
| Recent macOS | 30 GB | 8 GB recommended |

The normal desktop pipeline uses Mozilla Artifact Mode: it compiles Linden's browser chrome, branding, JavaScript, CSS and application resources from the pinned source, while downloading the matching native Gecko components built by Mozilla. This keeps the build practical on supported CI runners. A full source build is still required when changing compiled Gecko C, C++ or Rust code; it downloads and compiles a much larger codebase and can take hours. Keep the source checkout and build output on a local disk with enough free space. Install ImageMagick 7 and ensure its `magick` command is on `PATH`; the branding step uses it to generate PNG, ICO and ICNS assets. On macOS, the script also uses Xcode's `actool` to compile a Linden `Assets.car` from the same drop artwork instead of retaining Mozilla's upstream app-icon catalog.

Official guides:
- [Windows build guide](https://firefox-source-docs.mozilla.org/setup/windows_build.html)
- [Linux build guide](https://firefox-source-docs.mozilla.org/setup/linux_build.html)
- [macOS build guide](https://firefox-source-docs.mozilla.org/setup/macos_build.html)
- [Mozilla build options](https://firefox-source-docs.mozilla.org/setup/configuring_build_options.html)

## Windows

1. Install MozillaBuild using the [Mozilla Windows guide](https://firefox-source-docs.mozilla.org/setup/windows_build.html).
2. Install [ImageMagick 7 for Windows](https://imagemagick.org/script/download.php#windows) and ensure `magick.exe` is on `PATH`.
3. Start the MozillaBuild shell with `C:\mozilla-build\start-shell.bat`.
4. In the MozillaBuild shell, run the following command, replacing the repository path. The preparation script synchronizes the checkout to the commit in `source-lock.json`; tracked local changes cause it to stop rather than overwrite them:

   ```sh
   powershell -NoProfile -ExecutionPolicy Bypass -File "C:/path/to/Linden/firefox/build/build-gecko.ps1"
   ```

   The script downloads Mozilla's current `bootstrap.py` and runs it non-interactively with `browser_artifact_mode`. It clones the source into `$HOME\mozilla-source\firefox`, prepares `browser/branding/linden`, renders Linden's drop into the app icons, and copies `mozconfig.win` into the source tree.
5. The source-preparation script copies a `mozconfig` that enables `--enable-artifact-builds`, writes to the separate `obj-linden` directory and limits build parallelism to two jobs. The build wrapper exports `MOZ_SOURCE_GIT_REPO` and `MOZ_SOURCE_GIT_CHANGESET` from the exact pinned checkout before running `mach build`. This lets Mozilla's artifact resolver deepen the Git checkout and locate matching Taskcluster binaries for the 162.0 source revision; see [Mozilla Bug 2095225](https://bugzilla.mozilla.org/show_bug.cgi?id=2095225). Mozilla supplies the prebuilt native Gecko components while Linden's browser chrome, JavaScript, CSS and branding are built from the pinned source. Artifact mode does not support edits to native C, C++ or Rust code.
6. The wrapper prepares the pinned source and runs `./mach build`. When it finishes, return to the MozillaBuild shell and start the browser:

   ```sh
   cd ~/mozilla-source/firefox
   ./mach run
   ```

The Windows source script passes `--no-system-changes`, so bootstrap does not request Defender exclusions or make system-level configuration changes. If Microsoft Defender slows the build substantially, consult Mozilla's [Windows build guidance](https://firefox-source-docs.mozilla.org/setup/windows_build.html) and decide separately whether to add a narrow exclusion. Do not disable antivirus globally. Keep the source path free of spaces and special characters.

## Fedora and other Linux distributions

On Fedora, install the base tools:

```sh
sudo dnf install python3 git curl ImageMagick
mkdir -p "$HOME/mozilla-source"
cd "$HOME/mozilla-source"
curl -LO https://raw.githubusercontent.com/mozilla-firefox/firefox/refs/heads/main/python/mozboot/bin/bootstrap.py
python3 bootstrap.py --no-interactive --application-choice browser_artifact_mode
```

Follow the bootstrap prompts and select `$HOME/mozilla-source/firefox` as the source directory. The preparation script copies Linden's `mozconfig` with `--enable-artifact-builds`, so a normal `./mach build` uses Mozilla's prebuilt native components while building local browser chrome, JavaScript, CSS and assets. Then build:

```sh
LINDEN_REPO="$HOME/Linden"
# Prepare only (syncs the pinned source, creates branding, writes mozconfig):
bash "$LINDEN_REPO/firefox/build/build-gecko.sh" --prepare-only "$HOME/mozilla-source/firefox"
# Build the local Linden-branded browser chrome:
bash "$LINDEN_REPO/firefox/build/build-gecko.sh" "$HOME/mozilla-source/firefox"
cd "$HOME/mozilla-source/firefox"
./mach run
```

Replace `$HOME/Linden` with the location where you cloned this repository. Mozilla maintains the most complete Linux bootstrap support for Ubuntu; other distributions can need additional system packages.

## macOS

Install Homebrew, ImageMagick 7 and the Xcode command-line tools, then install Python 3.13 with uv as shown in Mozilla's [macOS guide](https://firefox-source-docs.mozilla.org/setup/macos_build.html):

```sh
xcode-select --install
brew install imagemagick
curl -LsSf https://astral.sh/uv/install.sh | sh
uv python install 3.13 --default
# Open a new terminal so ~/.local/bin is added to PATH.
mkdir -p "$HOME/mozilla-source"
cd "$HOME/mozilla-source"
curl -LO https://raw.githubusercontent.com/mozilla-firefox/firefox/refs/heads/main/python/mozboot/bin/bootstrap.py
python3.13 bootstrap.py --no-interactive --application-choice browser_artifact_mode
```

Follow the bootstrap prompts and select `$HOME/mozilla-source/firefox` as the source directory. The preparation script copies Linden's `mozconfig` with `--enable-artifact-builds`, so a normal `./mach build` uses Mozilla's prebuilt native components while building local browser chrome, JavaScript, CSS and assets. Use a full source build only when changing native Gecko/Firefox code.

After the bootstrap completes:

```sh
LINDEN_REPO="$HOME/Linden"
bash "$LINDEN_REPO/firefox/build/prepare-source.sh" "$HOME/mozilla-source/firefox"
# Prepare only (syncs the pinned source, creates branding, writes mozconfig):
bash "$LINDEN_REPO/firefox/build/build-gecko.sh" --prepare-only "$HOME/mozilla-source/firefox"
# Build the local Linden-branded browser chrome:
bash "$LINDEN_REPO/firefox/build/build-gecko.sh" "$HOME/mozilla-source/firefox"
cd "$HOME/mozilla-source/firefox"
./mach run
```

Replace `$HOME/Linden` with the repository location. Mozilla's release build configuration produces a DMG, but a downloaded macOS app still needs appropriate signing and notarization. Apple Silicon builds may also need signing to run outside the development environment.

## Build configuration

The platform mozconfig files set:
- `--enable-project=browser` to select Firefox Desktop.
- `--enable-release` to use Mozilla's release build defaults.
- `--enable-artifact-builds` to download prebuilt native C++ components and build Linden's local browser chrome and assets.
- `--with-branding=browser/branding/linden` to select the generated Linden branding directory.
- `--with-app-name=firefox` to match the executable name of Mozilla's prebuilt Artifact Mode runtime.
- `--with-app-basename=Linden` for the application name used by system integration.

The branding preparation patch supplies Linden's `MOZ_APP_ID` and `MOZ_APP_VENDOR`. The unsupported `MOZ_APP_PROFILE` override is deliberately not set; the Rust launcher instead creates and selects an isolated per-user `GeckoProfile`. The runtime extractor renames the bundled platform launcher to `linden` / `linden.exe`, updates the Linux launcher target and macOS bundle metadata, and keeps the runtime inside the Linden installer. This is a bundled Gecko runtime, not a call to a separately installed Firefox application. Do not point the Linden profile at your everyday Firefox data.

On macOS, the branding script uses the installed Xcode command-line tools to compile the icon asset catalog; the Windows and Linux branding files do not depend on Xcode. Artifact mode is the default because Linden currently changes browser chrome, JavaScript, CSS and packaged assets, not Gecko's compiled C, C++ or Rust code. Mozilla's artifact system downloads and caches compatible native components. If Linden later changes compiled Gecko code, remove `--enable-artifact-builds` from the local `mozconfig` and perform a full source build. For that build on a machine with 8 GB RAM, add `mk_add_options MOZ_PARALLEL_BUILD=2` to limit concurrent compilation.

## Build the actual browser and create a package

For a local development build of Linden's browser frontend and branding on Linux or macOS, use:

```sh
bash "$LINDEN_REPO/firefox/build/build-gecko.sh" "$HOME/mozilla-source/firefox"
cd "$HOME/mozilla-source/firefox"
./mach run
```

The script runs `./mach build` with the pinned source revision and Linden `mozconfig`. With `--prepare-only`, it performs source synchronization, branding and configuration without compiling. The object directory is always `obj-linden`.

Release packaging is intentionally gated on a Mozilla-signed Linden Start extension. First create the unsigned XPI with `package-extension.py`, submit it to the Mozilla Add-ons Developer Hub for signing, and save the returned signed XPI. Then run:

```sh
LINDEN_SIGNED_XPI="$LINDEN_REPO/firefox/build/artifacts/linden-start-signed.xpi" \
  bash "$LINDEN_REPO/firefox/build/build-gecko.sh" --package "$HOME/mozilla-source/firefox"
```

This stages the signed XPI and Linden defaults into the isolated build's `dist/bin` tree before `./mach package`. The resulting Mozilla package is still a build artifact, not a signed public release. Installer signing, macOS notarization, bundled-runtime launch QA and update testing are separate release gates.

## Building and staging Linden Start

Build Firefox first, then stage Linden into the build's application directory before creating the platform package.

From the Firefox source root, run:

```sh
./mach build
./mach run
```

The build creates an application staging tree under `$OBJDIR/dist/bin`. Use that directory for Linden's extension and browser defaults. Do not run `./mach package` until after the staging step.

Set `LINDEN_REPO` to the cloned repository path in the shell you will use for packaging.

Windows, from PowerShell:

```powershell
$LINDEN_REPO = "C:\path\to\Linden"
py -3 "$LINDEN_REPO\firefox\build\package-extension.py"
```

Fedora, Linux and macOS:

```sh
export LINDEN_REPO="$HOME/Linden"
python3 "$LINDEN_REPO/firefox/build/package-extension.py"
```

The packer writes `firefox/build/artifacts/linden-start-unsigned.xpi`. It checks the Gecko add-on ID and archive integrity. Firefox Release and Beta will not install this unsigned file.

Upload the XPI through the [AMO Developer Hub](https://addons.mozilla.org/developers/) and choose **On your own** for self-distribution. Download Mozilla's signed XPI as `firefox/build/artifacts/linden-start-signed.xpi`. Do not edit or repackage the signed file.

The Linden mozconfig uses `obj-linden` as the object directory. Stage only into that build's `dist/bin` directory, never into your normal Firefox installation.

Windows, from the same PowerShell session:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$LINDEN_REPO\firefox\build\stage-distribution.ps1" -FirefoxInstallPath "$HOME\mozilla-source\firefox\obj-<target>\dist\bin" -SignedXpiPath "$LINDEN_REPO\firefox\build\artifacts\linden-start-signed.xpi"
```

Fedora and other Linux distributions, from the same shell:

```sh
bash "$LINDEN_REPO/firefox/build/stage-distribution.sh" "$HOME/mozilla-source/firefox/obj-<target>/dist/bin" "$LINDEN_REPO/firefox/build/artifacts/linden-start-signed.xpi"
```

macOS, from the same shell:

```sh
bash "$LINDEN_REPO/firefox/build/stage-distribution.sh" "$HOME/mozilla-source/firefox/obj-<target>/dist/bin" "$LINDEN_REPO/firefox/build/artifacts/linden-start-signed.xpi"
```

The staging scripts copy `distribution.ini`, place the signed XPI in `distribution/extensions/linden-start@linden.browser.xpi`, and copy the optional stylesheet into the default-profile template. They write only to the application directory. Firefox installs distribution extensions into profiles when those profiles first start with the build, so use a dedicated Linden profile instead of your everyday Firefox profile.

After staging, run `./mach package` from the Firefox source root. Mozilla's packaging step uses the staged application and writes the platform package under `$OBJDIR/dist`. On a release configuration, macOS packaging also creates a DMG. The macOS `dist/bin` tree is a staging directory, not necessarily a runnable app by itself.

On Windows, the equivalent release build and staging command is:

```powershell
$LINDEN_REPO = "C:\\path\\to\\Linden"
powershell -NoProfile -ExecutionPolicy Bypass -File "$LINDEN_REPO\\firefox\\build\\build-gecko.ps1" -Package -SignedXpiPath "$LINDEN_REPO\\firefox\\build\\artifacts\\linden-start-signed.xpi"
```


The stager checks the add-on ID and the presence of Mozilla signature metadata. It does not perform cryptographic signature verification; Firefox performs the final signature checks when it installs the extension. The `userChrome.css` customization is not an officially supported Firefox interface and can need changes after a Firefox update.

## Bundled Linden Gecko browser and packaging

The desktop workflow builds Linden's browser frontend and resources from the pinned Mozilla source revision in `source-lock.json` using Artifact Mode, then packages the matching native Gecko components from Mozilla's build system. The extractor normalizes the bundled platform launchers to `linden` / `linden.exe` and updates the macOS bundle identity. The resulting installer contains its own Gecko runtime; the Rust launcher never falls back to a system Firefox installation. This pipeline does not claim to compile Mozilla's native Gecko C/C++/Rust implementation from source.

Build locally without a signed Linden Start extension:

Linux or macOS:

```sh
bash "$LINDEN_REPO/firefox/build/build-gecko.sh" --package "$HOME/mozilla-source/firefox"
python3 "$LINDEN_REPO/firefox/build/extract-gecko-runtime.py" --source "$HOME/mozilla-source/firefox" --platform linux --output "$LINDEN_REPO/desktop-rust/dist/gecko"
```

Windows, from the MozillaBuild shell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$LINDEN_REPO/firefox/build/build-gecko.ps1" -SourceDirectory "C:\\mozilla-source\\firefox" -Package
python "$LINDEN_REPO/firefox/build/extract-gecko-runtime.py" --source "C:\\mozilla-source\\firefox" --platform windows --output "$LINDEN_REPO\\desktop-rust\\dist\\gecko"
```

The signed Linden Start extension is optional. When supplied through `LINDEN_SIGNED_XPI`, it is staged before `mach package`; without it, the browser still builds and launches.

The desktop frontend is Mozilla's browser frontend built from the pinned source with Linden's display name, branding, icon, application identity and isolated profile, paired with Mozilla's matching prebuilt native Gecko components. Rust owns Linden's launcher, Search gateway, local index and application services. Gecko remains Mozilla's engine and is not written exclusively in Rust.

iOS is a separate platform restriction: Apple's alternative-engine entitlement is limited to apps distributed solely in the European Union. The Mexico-distributed iOS IPA therefore uses WebKit/WKWebView; Android uses GeckoView. Desktop Windows, macOS and Linux use the bundled Linden-branded Gecko runtime.

Before a public release, complete signed Windows packaging, macOS signing/notarization, upgrade QA, security review and interactive physical-device tests.
