# Linden Mobile

Android and iOS share a Rust core for address resolution, safe result parsing and Linden's native **Search** page. Search submissions use the virtual route `https://example.org/search?q=...`, intercepted by the application; it is not a request to the example.org website.

## Search

- Typing ordinary text resolves in Rust to Linden's virtual route `/search?q=...`.
- Mobile clients now send general web searches to Mojeek using its public web results page at `https://www.mojeek.com/search?q=...`; the results are actual web pages, not encyclopedia articles.
- Android loads the results page and every destination in Mozilla GeckoView. iOS loads the same search page in WKWebView because Apple does not currently authorize Linden to embed Gecko in an iOS IPA distributed in Mexico.
- The Rust core still owns address resolution, the virtual `/search?q=` route, safe HTML for Linden's start page, history and bookmarks. It no longer parses Wikipedia API responses or generates encyclopedia article links.
- Linden's desktop Search gateway continues to use its own `/api/search` backend; it is separate from the mobile provider route.

Mojeek's web search URL supports the `q` query parameter. Its Search API is a separate paid/keyed product and is not used by the mobile app. See [Mojeek Search](https://www.mojeek.com/) and [Mojeek API documentation](https://www.mojeek.com/support/api/search/request_parameters.html).

### Browser engine by platform

Android embeds Mozilla GeckoView 159 and uses a native Kotlin UI plus the shared Rust core through JNI. GeckoView renders actual webpages and search results.

Desktop Linden embeds Mozilla Gecko in its own application package.

iOS/iPadOS in the current Mexico distribution uses Apple's WKWebView. This is a platform restriction, not a missing Rust feature: Apple only permits alternative engines in eligible regions after granting a specific entitlement and requiring BrowserEngineKit, dedicated web-content/network/rendering processes, high web-platform test scores, and ongoing security/privacy compliance. Apple's programs currently cover eligible EU distribution (iOS/iPadOS) and Japan (iOS 26.2+, iPhone only); Mexico is not an eligible region, and Linden does not hold either entitlement. Therefore the Mexico IPA must not claim to use Gecko. See [Apple BrowserEngineKit](https://developer.apple.com/documentation/browserenginekit), [EU alternative browser engine requirements](https://developer.apple.com/support/alternative-browser-engines/), and [Japan alternative browser engine requirements](https://developer.apple.com/support/alternative-browser-engines-jp/).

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
