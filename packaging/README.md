# Installing Linden packages

These packages currently install the Rust launcher and a separate Linden Gecko profile. They do not include Firefox/Gecko. Install Mozilla Firefox first; Linden does not modify its normal profile.

## Windows

1. Download and extract `linden-windows-x64.zip`.
2. Open the extracted folder in PowerShell.
3. Run `powershell -ExecutionPolicy Bypass -File .\install.ps1`.
4. Start Linden from the Start menu.

To remove the launcher, run `powershell -ExecutionPolicy Bypass -File .\uninstall.ps1`. The script leaves the Linden profile and browsing data in place.

## macOS

1. Download `linden-macos.zip` and extract it.
2. Move `Linden.app` to Applications.
3. Open Linden. If macOS blocks the unsigned app, do not bypass Gatekeeper for a build you do not trust. Official distribution requires Developer ID signing and notarization.

The current app bundle contains the Rust launcher only. Firefox must be installed separately.

## Linux

1. Extract `linden-linux-x64.tar.gz`.
2. Run `./install.sh` from the extracted directory.
3. Open Linden from the desktop application menu.

To remove the launcher, run `./uninstall.sh`. The script leaves the Linden profile and browsing data in place.

## Current release boundary

These are development packages for the launcher, not finished standalone browser installers. They are not code-signed, and the macOS bundle is not notarized. A full release must bundle a Linden-built Gecko runtime, provide platform signing, and pass interactive browser tests on each operating system.
