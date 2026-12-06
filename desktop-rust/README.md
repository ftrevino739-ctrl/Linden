# Linden Desktop — Rust foundation

This crate is the Rust-owned application foundation for Linden. It currently manages an isolated Gecko profile, Linden settings, URL/search input resolution and Firefox startup.

## Build on Windows

Install Rust stable, then:

```powershell
cd desktop-rust
cargo test
cargo build --release
```

Run the executable:

```powershell
.\target\release\linden.exe
.\target\release\linden.exe https://example.com
.\target\release\linden.exe --search "privacy browser"
.\target\release\linden.exe --print-config
```

Set `LINDEN_FIREFOX_BIN` if Firefox is installed outside its usual location.

## Important architecture boundary

This is not yet the finished desktop browser UI. Firefox supplies Gecko, the actual window, tabs, address bar, web rendering, downloads and extension host. Linden's own application logic is being moved into Rust. Gecko itself is Mozilla's C++/JavaScript codebase; it is not being falsely described as Rust. The Firefox WebExtension compatibility layer also uses JavaScript because that is Firefox's extension API.

The Rust launcher creates a separate Linden profile and does not alter the user's regular Firefox profile. The next milestones are a native Rust browser shell, reliable Gecko integration, Rust-owned history/bookmarks/settings/download management, provider sidebar integration, and a reproducible branded Gecko build and installer.
