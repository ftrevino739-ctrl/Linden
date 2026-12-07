# Linden

Linden is a browser project built on Mozilla Gecko. The launcher, profile handling and search service are written in Rust. Gecko is still Mozilla's engine; this project does not reimplement it.

The interface keeps to charcoal, warm grey and a small brass accent. The gold drop is the mark. Most of the screen is for the page being viewed, not browser decoration.

## Where things stand

- `desktop-rust/` contains the desktop launcher, profile and settings code, address handling, local search ranking and the Rust search gateway.
- `firefox/newtab/` is Linden Start, loaded as a Firefox WebExtension. Its JavaScript is tied to Firefox's extension APIs.
- `firefox/search-engine/` contains the Rust gateway, SearXNG configuration and the crawler. The crawler and its safety checks are still JavaScript and need their own Rust port.
- `firefox/build/` contains the scripts for preparing a branded Mozilla source tree.

Linden is not yet a self-contained browser. The launcher currently opens an installed Firefox with a separate Linden profile. Tabs, rendering, downloads and the browser window still come from Firefox. A bundled, branded Gecko build and native browser chrome are not part of the installers yet.

## Get a build

Open [Linden Releases](https://github.com/ftrevino739-ctrl/Linden/releases). Windows setup files and Debian packages are attached to published releases. The latest release page will be empty until the first release has passed its build and package checks.

The Windows installer is per-user. On Debian or Ubuntu, install the `.deb` with:

```sh
sudo apt install ./Linden-Launcher-linux-x86_64.deb
```

Firefox must be installed separately until Linden ships its own Gecko runtime.

## Build the desktop app

Install stable Rust, then run these commands from the repository root:

```sh
cd desktop-rust
cargo test --all-targets
cargo clippy --all-targets
cargo build --release
```

The launcher is written to `target/release/linden` (or `linden.exe` on Windows).

To start it with an installed Firefox, run:

```sh
./target/release/linden
./target/release/linden https://example.com
./target/release/linden --search "privacy browser"
```

Set `LINDEN_GECKO_BIN` to use a Firefox or Gecko executable outside the usual install locations.

## Run Linden Search

The search gateway is a Rust binary. It serves the same routes used by Linden Start and talks to the configured SearXNG instance. The local index is read from `/data/index.json`.

Start the search services from the repository root:

```sh
docker compose -f firefox/search-engine/docker-compose.yml up -d --build
```

The compose file exposes the gateway on `127.0.0.1:8787`. Set `SEARXNG_SECRET` in the environment before starting the stack. The crawler is not started by this command.

## Make a release

The [Publish Linden Launcher](.github/workflows/publish-launcher.yml) workflow builds the Windows installer, universal macOS app and Linux packages. It attaches the files to a GitHub Release after all platform jobs pass.

A maintainer can start it from the Actions tab, or push a tag named `launcher-vX.Y.Z`. The release contains the launcher packages; it does not contain a bundled Gecko runtime.

## Notes

- Firefox WebExtensions use JavaScript because that is the extension API Firefox provides.
- The crawler remains separate from the Rust gateway while its URL validation, redirect handling and crawl limits are being ported and tested.
- The macOS app is not signed or notarized yet.
- Linden is an independent project, not an official Mozilla product.

The longer notes for the Mozilla source build are in [firefox/build/README.md](firefox/build/README.md). The desktop packaging details are in [desktop-rust/packaging/README.md](desktop-rust/packaging/README.md).

Design and code conventions live in the [Linden project notes](.agents/skills/linden-product/SKILL.md).
