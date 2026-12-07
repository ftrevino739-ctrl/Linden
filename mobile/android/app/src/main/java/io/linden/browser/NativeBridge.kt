package io.linden.browser

internal object NativeBridge {
    init {
        System.loadLibrary("linden_mobile_core")
    }

    external fun resolveInputNative(input: String): String
}
