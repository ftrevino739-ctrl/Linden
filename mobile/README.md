# Linden Mobile

Linden Mobile shares address handling with the desktop project through a small Rust core.

## Android

Android embeds Mozilla GeckoView, a standalone Gecko engine intended for browser applications. It is not Android's system WebView.

The Android app has a native address bar and navigation controls. Free-text searches are resolved in Rust; GeckoView renders the resulting page. The debug APK produced by CI is signed with Android's debug key and can be installed for testing.

Build locally:

```sh
cd mobile
cargo install cargo-ndk --locked
cargo ndk -t arm64-v8a -t armeabi-v7a -o android/app/src/main/jniLibs build --manifest-path rust/Cargo.toml --release
cd android
gradle --no-daemon :app:assembleDebug
```

The GeckoView dependency is published by Mozilla from its Maven repository. Its Android library includes Gecko's native runtime.

## iOS

iOS uses Apple's WKWebView, which is the supported browser view available to third-party iOS apps. The URL/search decision is still made by the shared Rust core. iOS does not use GeckoView.

An unsigned simulator build can be produced in CI. An installable device IPA needs an Apple Development or Distribution certificate and a matching provisioning profile. The mobile workflow can export the signed IPA when the required repository secrets are configured.

## Rust core

The C ABI in `mobile/rust` is intentionally small so Swift and Kotlin use the same resolver. Add shared browser behavior here rather than reimplementing it independently in each platform UI.
