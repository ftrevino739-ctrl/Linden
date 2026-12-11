# Linden Mobile

Android and iOS share a Rust core for address resolution, safe result parsing and Linden's native **Search** page. Search submissions use the virtual route `https://example.org/search?q=...`, intercepted by the application; it is not a request to the example.org website.

## Search

- Typing ordinary text resolves in Rust to `/search?q=...`.
- Android and iOS currently query the public Wikimedia Search API over HTTPS and pass its JSON response to the shared Rust renderer.
- Rust parses result titles and snippets, constructs safe Wikipedia article URLs, escapes content and renders the Linden Search page.
- Mobile clients no longer use DuckDuckGo or Brave as search-data sources.
- This is a working encyclopedia-search integration, not a full-web search engine. The first-party Linden crawler/index remains small and paused pending safe live-crawl validation.

Android embeds Mozilla GeckoView 159 and uses a native Kotlin UI plus the shared Rust core through JNI. GeckoView renders actual pages and Linden Search results.

iOS uses Apple's WKWebView with the same Rust core through a C interface. This iOS target is not Gecko; GeckoView is the Android embedding component, while iOS uses the platform WebKit engine. A normal device IPA must remain on WKWebView unless Apple grants the relevant alternative-browser-engine entitlement. Apple restricts alternative engine distribution by region and requires BrowserEngineKit, dedicated web-content/network/rendering processes and ongoing security/privacy compliance. Linden does not currently have that entitlement, so the iOS build must not be labelled as Gecko. See [Apple BrowserEngineKit](https://developer.apple.com/documentation/browserenginekit) and [Apple's alternative browser engine requirements](https://developer.apple.com/support/alternative-browser-engines/).

## Android

To build the debug APK locally, use JDK 17, Android SDK/NDK and Gradle 9.8.2:

    cd mobile/rust
    cargo install cargo-ndk --locked
    cargo ndk -t arm64-v8a -t armeabi-v7a -t x86_64 -o ../android/app/src/main/jniLibs build --release
    cd ../android
    gradle --no-daemon :app:assembleDebug

The app pins Mozilla's stable GeckoView artifact at `159.0.20261102144711`. The debug APK is for testing, not a Play Store release.

## iOS

The iOS target uses WKWebView and the shared Rust resolver/renderer. Its native browser menu reads and writes history and bookmarks through the Rust C interface. Android's GeckoView toolbar is also connected to the same Rust storage operations through JNI. Each platform keeps its data locally in its app-private storage: history is limited to 100 pages and bookmarks to 200. Clearing history does not delete bookmarks. There is no iCloud or cross-device sync.

CI generates the Linden gold-drop app icon and image asset from the source SVG, includes the AppIcon asset catalog in the Xcode build and produces an unsigned arm64 iPhone/iPad build. Physical device installation still requires signing/provisioning. For a local build on macOS, install XcodeGen and ImageMagick 7, then run:

    bash mobile/ios/generate-brand-assets.sh
    xcodegen generate --spec mobile/ios/project.yml

## Rust core

The shared Rust library owns address resolution, JSON result parsing, safe link construction and HTML rendering. It also exposes persistent history and bookmark operations through the C ABI. The on-device store uses bounded JSON files and atomic replacement; invalid or damaged files are reported instead of silently overwritten. Platform code retrieves the search JSON payload and passes it to Rust. Gecko rendering itself is provided by GeckoView on Android; iOS uses WKWebView.
