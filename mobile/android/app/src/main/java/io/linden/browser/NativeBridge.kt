package io.linden.browser

internal object NativeBridge {
    init {
        System.loadLibrary("linden_mobile_core")
    }

    @JvmStatic
    external fun resolveInputNative(input: String): String

    @JvmStatic
    external fun renderSearchResultsNative(query: String, providerJson: String): String

    @JvmStatic
    external fun historyRecordNative(path: String, url: String, title: String): String

    @JvmStatic
    external fun historyListNative(path: String): String?

    @JvmStatic
    external fun historyClearNative(path: String): String

    @JvmStatic
    external fun bookmarkAddNative(path: String, url: String, title: String): String

    @JvmStatic
    external fun bookmarkListNative(path: String): String?

    @JvmStatic
    external fun bookmarkRemoveNative(path: String, url: String): String
}
