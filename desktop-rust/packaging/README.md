# Linden desktop packages

Linden desktop packages contain a Rust launcher, the Rust Search service, Linden branding and a Linden-branded Gecko browser built from Mozilla source. The browser executable is named `linden` or `linden.exe`; the installer does not install, search for or launch a separate Firefox application.

The pinned source is prepared with Linden branding and the platform `mozconfig`, then built with Mozilla artifact mode for compatible native Gecko components. The build compiles the Linden product frontend and packages its own app identity, icon, profile and browser chrome.

## Runtime locations

- Windows: `{app}/gecko/linden.exe`
- macOS: `Linden.app/Contents/Resources/Gecko/MacOS/linden`
- Debian/Fedora: `/usr/lib/linden/gecko/linden`
- Portable Linux after installation: `~/.local/share/linden/gecko/linden`

## Runtime policy

The Rust launcher recognizes only source-built Linden executable names. It does not fall back to `firefox.exe`, `firefox`, `firefox-bin`, system Firefox locations or PATH. Without the bundled Linden Gecko runtime, it reports an error instead of opening another browser.

Run `linden --print-gecko` to show the executable selected from the package. The Rust Search companion starts on loopback and stores its index and settings in Linden's private user-data directory.

## Browser interface

Linden uses Mozilla's Gecko engine and a browser frontend compiled with Linden branding, application identity, icons and an isolated profile. Rust owns Linden's launcher, Search gateway, local index and application services. Gecko remains Mozilla's engine and contains C++ and JavaScript components; the browser engine itself is not written entirely in Rust.

## Build and verification

The desktop workflow checks out the exact Mozilla source revision, prepares Linden branding, runs `mach build` and `mach package`, extracts only the source-built `linden`/`linden.exe` runtime, and packages it inside Windows, macOS and Linux apps. CI verifies that no Firefox system fallback is accepted.

Desktop installers are unsigned. Windows signing and macOS signing/notarization remain release tasks. The signed Linden Start extension is optional for packaging.

## Operating-system integration

Linden registers HTTP/HTTPS and HTML/XHTML handling without silently taking over defaults. Windows registers per-user file/protocol associations; macOS registers URL schemes and document types; Linux installs desktop entries and MIME handlers.

Linden's profile and browsing data are separate from a user's regular Firefox profile. Uninstalling Linden removes application files but preserves Linden user data.
