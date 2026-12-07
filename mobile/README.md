# Linden Mobile

The Android and iOS apps share URL resolution through the Rust library in mobile/rust. Android uses GeckoView; iOS uses WKWebView.

## Android

The Android app has a native address bar and navigation controls. URL parsing and free-text search resolution happen in Rust, called from Kotlin through JNI. GeckoView renders the pages.

To build the debug APK locally, use JDK 17, Android SDK/NDK and Gradle 9.8.2:

    cd mobile/rust
    cargo install cargo-ndk --locked
    cargo ndk -t arm64-v8a -t armeabi-v7a -o ../android/app/src/main/jniLibs build --release
    cd ../android
    gradle --no-daemon :app:assembleDebug

The app pins Mozilla's stable `org.mozilla.geckoview:geckoview` artifact at `161.0.20261130185826`; use a published stable coordinate rather than a timestamped Nightly version. Android Gradle Plugin 9.6.0 supplies Kotlin Gradle Plugin 2.4.20, compatible with the artifact's Kotlin 2.4 metadata, so no second Kotlin Android plugin is applied. The output is mobile/android/app/build/outputs/apk/debug/app-debug.apk. The CI APK is signed with the Android debug key and can be installed for testing. It is not a Play Store release.

## iOS

The app uses Apple's WKWebView and calls the same Rust resolver through a C interface. Generate the Xcode project with XcodeGen, then build for the simulator:

    cargo build --manifest-path mobile/rust/Cargo.toml --release --target aarch64-apple-ios-sim
    brew install xcodegen
    xcodegen generate --spec mobile/ios/project.yml
    xcodebuild -project mobile/ios/Linden.xcodeproj -scheme Linden -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build

CI publishes the simulator app as a ZIP. This is for the iOS Simulator, not an IPA for a physical iPhone.

A device IPA needs an Apple Developer signing certificate, matching provisioning profile and Team ID. The mobile workflow uses these GitHub Actions secrets:

- IOS_CERTIFICATE_P12_BASE64
- IOS_CERTIFICATE_PASSWORD
- IOS_PROVISIONING_PROFILE_BASE64
- IOS_TEAM_ID

When all four are configured, CI builds and exports Linden-iOS.ipa. Without them, the signing job is skipped rather than producing an IPA that cannot be installed.

## Rust core

The C/JNI bridge in mobile/rust is the shared place for URL handling and navigation rules. Keep the platform views native and keep shared behavior in Rust.
