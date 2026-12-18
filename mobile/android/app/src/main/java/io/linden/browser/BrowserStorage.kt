package io.linden.browser

import android.content.Context
import android.util.Log
import org.json.JSONArray
import java.io.File

internal data class BrowserStoredPage(
    val title: String,
    val url: String,
    val timestamp: Long
)

internal class BrowserStorage(context: Context) {
    private val storeDirectory = File(context.filesDir, "Linden")

    private val historyPath: String
        get() = File(storeDirectory, "history.json").absolutePath

    private val bookmarksPath: String
        get() = File(storeDirectory, "bookmarks.json").absolutePath

    fun recordVisit(url: String, title: String): String =
        NativeBridge.historyRecordNative(historyPath, url, title)

    fun history(): List<BrowserStoredPage>? =
        decodePages(NativeBridge.historyListNative(historyPath), "history")

    fun clearHistory(): String =
        NativeBridge.historyClearNative(historyPath)

    fun addBookmark(url: String, title: String): String =
        NativeBridge.bookmarkAddNative(bookmarksPath, url, title)

    fun bookmarks(): List<BrowserStoredPage>? =
        decodePages(NativeBridge.bookmarkListNative(bookmarksPath), "bookmarks")

    fun removeBookmark(url: String): String =
        NativeBridge.bookmarkRemoveNative(bookmarksPath, url)

    private fun decodePages(encoded: String?, storeName: String): List<BrowserStoredPage>? {
        if (encoded == null) return null
        return try {
            val values = JSONArray(encoded)
            buildList {
                for (index in 0 until values.length()) {
                    val item = values.optJSONObject(index) ?: continue
                    val title = item.optString("title").trim()
                    val url = item.optString("url").trim()
                    if (url.isEmpty()) continue
                    add(
                        BrowserStoredPage(
                            title = title.ifEmpty { url },
                            url = url,
                            timestamp = item.optLong("timestamp", 0L)
                        )
                    )
                }
            }
        } catch (error: Exception) {
            Log.e("LindenStorage", "Could not decode $storeName; the original file was preserved.", error)
            null
        }
    }
}
