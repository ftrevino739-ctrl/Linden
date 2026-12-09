# Linden Mobile

Android and iOS use one shared Rust core for address resolution and rendering Linden's branded QSearch results page. Searches are intercepted by the browser app and rendered inside the current browser surface. Linden does not open a Brave, DuckDuckGo or other provider results website.

## QSearch

- Typing ordinary text in Linden's address bar resolves in Rust to the QSearch route `https://example.org/search?q=...`. The host and `/search` path are a virtual route intercepted by the mobile browser, not an external navigation to the reserved example.org website.
- The mobile browser fetches upstream search data as HTML in a background network task.
- Rust parses the result links and snippets, removes provider redirect wrappers, escapes page content and renders the QSearch HTML with Linden's gold drop logo and visual identity.
- Result links navigate in the current browser session. QSearch form submissions are intercepted and rendered again inside Linden.
- This is a Linden-owned search interface and result renderer, not yet a fully independent full-web index. The current mobile prototype uses DuckDuckGo's HTML search response as an upstream data source. The first-party Linden crawler/index remains small and is not yet a complete substitute for a global web index. Do not describe it as independent web-wide search until that index has meaningful coverage.

Android uses Mozilla GeckoView 159 with Kotlin browser UI and the Rust core through JNI. QSearch is loaded as generated HTML in the same GeckoSession. The Android layout centers its browser surface on wide screens and includes the Linden gold-drop launcher icon.

## Android

The Android app has a native address bar and navigation controls. URL parsing and QSearch rendering happen in Rust; Kotlin handles GeckoView, network fetching and the JNI bridge.

To build the debug APK locally, use JDK 17, Android SDK/NDK and Gradle 9.8.2. The same Rust core should be built before Gradle:

    cd mobile/rust
    cargo install cargo-ndk --locked
    cargo ndk -t arm64-v8a -t armeabi-v7a -t x86_64 -o ../android/app/src/main/jniLibs build --release
    cd ../android
    gradle --no-daemon :app:assembleDebug

The app pins Mozilla's stable `org.mozilla.geckoview:geckoview` artifact at `159.0.20261102144711`. The output is `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. The CI APK is signed with the Android debug key for testing; it is not a Play Store release.

## iOS

The app uses Apple's WKWebView and calls the same Rust address resolver and QSearch HTML renderer through a C interface. iOS browser-engine availability is subject to Apple's regional entitlement rules; this target uses WKWebView. QSearch results are rendered in the existing WKWebView and links remain inside Linden.

CI builds an unsigned arm64 iPhone/iPad IPA for Sideloadly, includes a generated Linden AppIcon and the gold-drop brand asset, supports portrait and landscape orientations, and uses a centered maximum-width browser surface on iPad. For a local iOS build on macOS, install XcodeGen and ImageMagick 7, then run `bash mobile/ios/generate-brand-assets.sh` before `xcodegen generate --spec mobile/ios/project.yml`. An Apple signing identity and provisioning profile are needed to install it on a physical iPhone or iPad.

## Rust core

The C/JNI bridge in `mobile/rust` owns shared URL resolution, safe result-link extraction and QSearch page rendering. Platform code performs the HTTPS request for upstream search data and passes the returned HTML to Rust. Keep page rendering and query handling shared; keep the platform network and browser surfaces native.
