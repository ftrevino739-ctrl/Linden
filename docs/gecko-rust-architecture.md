# Linden desktop and Gecko architecture

Linden is being developed as a desktop browser around Mozilla Gecko. The current desktop packages contain the Rust launcher, its local `linden-search` service and OS integration; they still use a separately installed Firefox runtime. The application logic around Gecko belongs to Linden, while the rendering engine remains Mozilla Gecko.

## Ownership boundary

| Part | Owner and implementation |
|---|---|
| Desktop launch, runtime discovery, profile lifecycle, settings and platform integration | Linden, Rust |
| Local BM25 ranking and browser-local HTTP gateway | Linden, Rust. The `linden-search` companion serves local BM25, web search, maps, shopping and index-stat routes. |
| Web rendering, JavaScript execution, browser networking and the Firefox browser shell | Mozilla Gecko/Firefox |
| Start page and Firefox sidebar extension APIs | Linden WebExtension, JavaScript where Firefox requires it |
| Remote search providers and crawler ingestion | SearXNG/provider adapters and crawler/index ingestion remain migration and hardening targets. |

"Internal Gecko" means the Gecko runtime is built from Mozilla source, branded for Linden, shipped with the application and launched from Linden's own bundle path. It does not mean rewriting Mozilla's rendering engine in Rust.

## Runtime discovery in Rust

`desktop-rust/src/gecko.rs` owns runtime lookup and profile startup.

Lookup order:

1. `LINDEN_GECKO_BIN`: an explicit executable path.
2. `LINDEN_GECKO_DIR`: a directory containing `linden` or `firefox`.
3. A runtime placed beside Linden by its platform package.
4. `LINDEN_FIREFOX_BIN`: compatibility override during migration.
5. A system Firefox installation, also a temporary compatibility fallback.

The launcher creates a separate Linden profile and starts Gecko with `-profile`. It does not use or change the user's normal Firefox profile. Gecko is started as a detached child process with standard streams disconnected, so URL launches return control to the calling OS application immediately. The `-no-remote` flag is intentionally omitted: Gecko can forward later URL launches to the already-running Linden instance that owns this dedicated profile. The profile and application data directories are restricted to the current user on Unix systems.

### Bundle layout

The package scripts now accept an optional Gecko payload. These are the intended locations:

| Platform | Runtime location |
|---|---|
| Windows | `<install-dir>\gecko\` |
| macOS | `Linden.app/Contents/Resources/Gecko/` |
| Debian/RPM | `/usr/lib/linden/gecko/` |
| Linux portable install | `~/.local/share/linden/gecko/` |

The runtime directory must contain the complete application build, not only the main executable. Gecko needs its libraries, resources, manifests, defaults and support files. A folder that happens to contain `firefox` is not proof that the browser can start in that location.

macOS needs a real, launch-tested Gecko application layout before the optional bundle path is used in a release. The current macOS packaging helper can copy a runtime directory, but the resulting application has not yet been validated with a bundled Firefox.app.

## Build the Gecko runtime

The source preparation steps are in [firefox/build/README.md](../firefox/build/README.md). They use Mozilla's source bootstrap, create `browser/branding/linden`, and configure Firefox Desktop with Linden's branding and application identity.

The source input is pinned by `firefox/build/source-lock.json` to official Firefox release 162.0 at commit `cfabd7d1dce32dfd3e36eb09027f2d5d311e852f`. Both the shell and PowerShell synchronizers fetch and verify that exact commit and the version file. They refuse to check out over tracked local modifications. The source-lock update is the explicit point for adopting a newer upstream release.

Use `build-gecko.sh --prepare-only` to synchronize and prepare a checkout, and `build-gecko.sh` to run a local build on Linux/macOS. Its `obj-linden` object directory and two-job setting keep output isolated and reduce build pressure on 8 GB systems. Start with Mozilla Artifact Mode while integrating the Linden extension, browser chrome, CSS and assets. Artifact Mode supplies prebuilt native components. It is not suitable for work that changes compiled Gecko C/C++/Rust code. Build those native components from source when needed.

The intended staging sequence is:

1. Prepare the Mozilla source checkout and Linden branding.
2. Run `./mach build`.
3. Package the Linden Start WebExtension and obtain Mozilla's signed XPI.
4. Stage the signed XPI and Linden defaults into the build's application staging directory.
5. Run `./mach package`.
6. Put the platform's complete Gecko application payload into the Linden package.
7. Launch the packaged Linden app on a clean machine using only the bundled runtime, with no system Firefox fallback.
8. Test upgrades, profiles, downloads, networking, permissions and uninstall behavior.

Do not label a launcher-only installer as a standalone browser. The build and the bundle must pass launch tests on the target platform before the Gecko payload is enabled in its public release.

Mozilla build references:
- [Firefox source setup](https://firefox-source-docs.mozilla.org/setup/)
- [Build configuration](https://firefox-source-docs.mozilla.org/setup/configuring_build_options.html)
- [Windows build guide](https://firefox-source-docs.mozilla.org/setup/windows_build.html)
- [Linux build guide](https://firefox-source-docs.mozilla.org/setup/linux_build.html)
- [macOS build guide](https://firefox-source-docs.mozilla.org/setup/macos_build.html)

## Move Linden-owned code to Rust

The migration should preserve current behavior and fixtures at each boundary.

### Search

`desktop-rust/src/search.rs` contains Linden's Rust implementation of local BM25 ranking. It preserves title/description/content weights, phrase boosts, relevance floor, image-label matching, Spanish accent folding and canonical URL de-duplication. The `linden-search` Rust companion exposes the search, shopping, maps and index-stat routes through the browser-facing HTTP contract. The desktop launcher starts this service on loopback when its health endpoint is not already available.

The companion defaults its index and crawl-queue files to Linden's private per-user data directory, while `LINDEN_INDEX_PATH` and `LINDEN_QUEUE_PATH` remain explicit overrides. This is a local gateway and data-path integration step, not a claim that the full crawler or all remote providers have migrated: crawler scheduling, robots policy, sitemap processing, DNS pinning and broader index ingestion remain separate work.

### Crawler and index

The crawler, sitemap queue, robots policy and DNS pinning are still in Node.js. Port those modules separately with the existing fixture tests as the compatibility contract. Do not enable a Rust or Node crawl against the existing `linden-index` volume until a disposable copy has been validated, the queue size has been compared and a rollback copy has been preserved.

### Operating-system registration

The Windows installer adds per-user HTTP/HTTPS and HTML/XHTML ProgIDs and registers the corresponding Default Apps capabilities. It never writes Windows' protected user-choice defaults. The macOS app bundle declares HTTP/HTTPS URL schemes and HTML/XHTML document types for Launch Services, with a universal Swift/AppKit delegate that forwards open events to the Rust core. Linux desktop entries declare the equivalent MIME and URL handlers. In each case the user remains in control of choosing Linden as the default browser.

### Browser chrome

Keep Gecko's browser window and WebExtension boundary intact while moving Linden-owned process control, settings, profile management, persistence and native platform behavior into Rust. Do not create a second embedded web view or add Chromium, Electron, CEF or WebView2.

## Release gate

A standalone Linden browser release requires all of the following:

- a reproducible branded Gecko build for each supported platform;
- a complete Gecko runtime included in the installer;
- a working Linden browser window that does not launch system Firefox;
- separate Linden profile and data paths;
- signed extension integration, updater and migration behavior;
- installer, update and uninstall tests on clean Windows, macOS and Linux systems;
- visual and interaction QA with keyboard access, screen readers and ordinary display scaling.

Until those checks pass, releases must be named and described as launcher releases.
