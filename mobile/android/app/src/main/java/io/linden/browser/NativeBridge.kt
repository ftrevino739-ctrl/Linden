package io.linden.browser

internal object NativeBridge {
    init {
        System.loadLibrary("linden_mobile_core")
    }

    @JvmStatic
    external fun resolveInputNative(input: String): String

    @JvmStatic
    external fun renderSearchResultsNative(query: String, providerHtml: String): String
}
