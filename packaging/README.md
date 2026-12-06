# Linden platform packages

The latest CI packages are available in the [successful cross-platform run](https://github.com/ftrevino739-ctrl/Linden/actions/runs/47681183868). Download the artifact for your operating system and extract it first.

All formats below install the Rust launcher, not a bundled Gecko engine. Install Mozilla Firefox separately before starting Linden. The launcher creates and uses a separate Linden profile.

## Windows

Download the `linden-windows-x64` artifact from the successful GitHub Actions run and extract it. Run `Linden-Setup-x64.exe`. It installs for the current Windows account and adds a Start menu shortcut. The desktop shortcut is optional in the installer.

The CI installer is unsigned. Windows SmartScreen may show a warning because this is a development build.

## macOS

Download and extract the `linden-macos-universal` artifact. Open `Linden-macos-universal.dmg`, then move `Linden.app` to Applications.

The app contains both Apple Silicon and Intel executable slices. It is unsigned and not notarized, so it is a development artifact rather than a public-ready macOS release. Public distribution requires an Apple Developer ID signature and notarization.

## Debian and Ubuntu

Download and extract the `linden-linux-x64` artifact, then install its `.deb` file:

```sh
sudo apt install ./linden_0.2.0_amd64.deb
```

## Fedora and RPM-based systems

Install the `.rpm` file using DNF:

```sh
sudo dnf install ./linden-*.rpm
```

## Other Linux distributions

Extract `linden-0.2.0-linux-x86_64.tar.gz`, enter the `linden-linux-x64` directory, and run:

```sh
./install.sh
```

This installs Linden under `~/.local` for the current user. The installer quotes the executable path so home directories containing spaces work correctly. To remove the launcher:

```sh
./uninstall.sh
```

Both Linux removal options leave the user's Linden profile and browsing data in place. CI validates DEB/RPM metadata and contents, exercises portable install/launch/uninstall in an isolated temporary home, installs and uninstalls the Windows installer while checking that settings survive, and validates the macOS app bundle, universal architectures and disk image. These are package smoke tests, not graphical browser tests.

## What these packages do not contain

Firefox still supplies the browser window, tabs, address bar, rendering engine, downloads and extension host. These packages are not standalone Linden browser releases. The macOS package is unsigned, the Windows installer is unsigned, and Linux packages are not delivered through a signed repository. A bundled branded Gecko runtime, a native Linden browser UI, signing/notarization and interactive platform QA remain release requirements.
