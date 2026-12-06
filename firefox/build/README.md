# Linden Windows Gecko build

This folder starts the reproducible Firefox-source build track.

## Important branding/licensing choice

The initial build configuration intentionally uses Mozilla's **unbranded** Firefox browser build. Do not enable official Firefox branding or redistribute Mozilla trademarks as if Linden were an official Mozilla product. Linden's own gold-drop identity and distribution defaults will be layered on top.

## Prepare

1. Read Mozilla's current Windows build prerequisites: https://firefox-source-docs.mozilla.org/setup/windows_build.html
2. Install MozillaBuild and the required Windows build tools exactly as Mozilla documents.
3. Open the MozillaBuild shell (not a regular PowerShell window for the actual build).
4. Run the preparation script from PowerShell after Mercurial is available:

   powershell -ExecutionPolicy Bypass -File firefox/build/prepare-source.ps1

   Or clone mozilla-central manually and copy mozconfig.win to the source root as .mozconfig.
5. In the MozillaBuild shell, enter the source checkout and run:

   ./mach build

The first build downloads and compiles a large toolchain and source tree. Do not expect a quick npm-style build.

## Next packaging milestone

The Gecko-source build track has not yet produced a standalone, branded Linden Gecko executable or browser installer. Separate Rust launcher installers already exist (see `packaging/README.md`), but they rely on an independently installed Firefox and are not a browser distribution. Before calling this Gecko build a browser distribution, we must:
- package the signed Linden Start extension into Firefox's distribution/extensions directory;
- install the distribution preferences and test the profile defaults;
- apply and verify browser chrome styling on the exact Firefox revision;
- build and test a Windows installer, upgrade path and clean uninstall;
- validate news source availability, extension permissions and startup performance.

No existing Firefox installation or user profile is modified by the preparation script.


## Gecko integration

Linden does not use a current, supported desktop Gecko embedding SDK. Mozilla's old embedding examples depend on legacy XPCOM interfaces; they are not a safe foundation for a new browser. The maintained Firefox desktop application already hosts Gecko and renders its browser chrome through Gecko. The viable near-term route is to build Firefox from Mozilla source and customize its chrome, while Rust owns Linden services and system integration. This keeps Gecko as the page engine without introducing Chromium, WebView2 or an unsupported window-reparenting bridge. A separate native Rust window embedding Gecko remains blocked until Mozilla provides a supported desktop embedder API or Linden maintains a substantial C++/XPCOM integration layer.
