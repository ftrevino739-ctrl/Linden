plugins {
    id("com.android.application")
}

android {
    namespace = "io.linden.browser"
    compileSdk = 37
    compileSdkMinor = 2

    defaultConfig {
        applicationId = "io.linden.browser"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
}

dependencies {
    implementation("org.mozilla.geckoview:geckoview:159.0.20261102144711")
}
