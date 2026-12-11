package io.linden.browser

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.widget.FrameLayout
import android.widget.ImageView
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : Activity() {
    private lateinit var session: GeckoSession
    private lateinit var runtime: GeckoRuntime
    private lateinit var geckoView: GeckoView
    private val sessions = mutableListOf<GeckoSession>()
    private val searchExecutor = Executors.newSingleThreadExecutor()
    private val storageExecutor = Executors.newSingleThreadExecutor()
    private val searchRequestId = AtomicInteger(0)
    private lateinit var browserStorage: BrowserStorage
    private var activePageUrl = ""
    private var activePageTitle = ""
    private lateinit var address: EditText
    private var goBack: Button? = null
    private var goForward: Button? = null
    private var canGoBack = false
    private var canGoForward = false
    private var activeSessionCanGoBack = false
    private var activeSessionCanGoForward = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(21, 22, 25)
        window.navigationBarColor = Color.rgb(21, 22, 25)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.rgb(16, 17, 19))
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16, 17, 19))
        }
        val maxContentWidth = minOf(
            resources.displayMetrics.widthPixels - dp(28),
            dp(1120)
        )
        root.addView(
            content,
            FrameLayout.LayoutParams(maxContentWidth, FrameLayout.LayoutParams.MATCH_PARENT, Gravity.CENTER)
        )
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(10))
            setBackgroundColor(Color.rgb(21, 22, 25))
        }
        val brandRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val brandMark = ImageView(this).apply {
            setImageResource(R.drawable.linden_mark)
            contentDescription = "Linden"
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        brandRow.addView(brandMark, LinearLayout.LayoutParams(dp(28), dp(34)))
        val addressRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        address = EditText(this).apply {
            isSingleLine = true
            hint = "Buscar"
            setTextColor(Color.rgb(238, 238, 240))
            setHintTextColor(Color.rgb(139, 141, 147))
            textSize = 15f
            imeOptions = EditorInfo.IME_ACTION_GO
            setPadding(dp(14), 0, dp(10), 0)
            background = rounded(Color.rgb(34, 36, 39), dp(9), Color.rgb(59, 60, 63))
            setSelectAllOnFocus(true)
            setOnEditorActionListener { _, action, _ ->
                if (action == EditorInfo.IME_ACTION_GO) {
                    navigate()
                    true
                } else false
            }
        }
        val goButton = Button(this).apply {
            text = "Ir"
            isAllCaps = false
            setTextColor(Color.rgb(231, 216, 183))
            background = rounded(Color.rgb(57, 49, 35), dp(9), Color.rgb(111, 95, 65))
            setOnClickListener { navigate() }
        }
        addressRow.addView(address, LinearLayout.LayoutParams(0, dp(48), 1f).apply {
            marginEnd = dp(8)
        })
        addressRow.addView(goButton, LinearLayout.LayoutParams(dp(58), dp(48)))
        header.addView(brandRow, LinearLayout.LayoutParams(-1, dp(38)))
        header.addView(addressRow)

        geckoView = GeckoView(this)
        content.addView(header)
        content.addView(geckoView, LinearLayout.LayoutParams(-1, 0, 1f))

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(6), dp(12), dp(8))
            setBackgroundColor(Color.rgb(21, 22, 25))
        }
        goBack = controlButton("‹") { navigateBack() }.apply { isEnabled = false }
        goForward = controlButton("›") { if (canGoForward) session.goForward() }.apply { isEnabled = false }
        val reload = controlButton("↻") { session.reload() }
        val saveBookmark = controlButton("★") { saveCurrentBookmark() }
        val bookmarks = controlButton("Marc.") { showBookmarks() }
        val history = controlButton("Hist.") { showHistory() }
        controls.addView(goBack, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(goForward, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(reload, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(saveBookmark, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(bookmarks, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(history, LinearLayout.LayoutParams(0, dp(42), 1f))
        content.addView(controls)
        setContentView(root)
        browserStorage = BrowserStorage(this)

        runtime = runtimeInstance ?: GeckoRuntime.create(this.applicationContext).also {
            runtimeInstance = it
        }
        session = createBrowserSession()
        sessions.add(session)
        session.open(runtime)
        geckoView.setSession(session)
        loadInput(intent?.dataString ?: "")
    }

    private fun createBrowserSession(): GeckoSession {
        val created = GeckoSession()
        created.setContentDelegate(object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, title: String?) {
                Log.i("LindenGecko", "TITLE=$title")
                if (this@MainActivity.session === session && activePageUrl.isNotBlank() &&
                    !isSearchUri(Uri.parse(activePageUrl))
                ) {
                    val pageTitle = title?.trim().orEmpty().ifEmpty { activePageUrl }
                    activePageTitle = pageTitle
                    recordVisit(activePageUrl, pageTitle)
                }
            }
        })
        created.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
                if (this@MainActivity.session === session) {
                    activeSessionCanGoBack = canGoBack
                    runOnUiThread { updateHistoryControls() }
                }
            }

            override fun onCanGoForward(session: GeckoSession, canGoForward: Boolean) {
                if (this@MainActivity.session === session) {
                    activeSessionCanGoForward = canGoForward
                    runOnUiThread { updateHistoryControls() }
                }
            }

            override fun onLocationChange(
                session: GeckoSession,
                url: String?,
                perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>,
                hasUserGesture: Boolean
            ) {
                Log.i("LindenGecko", "LOCATION=$url")
                val currentUri = url?.let(Uri::parse)
                if (url.isNullOrEmpty() || url.startsWith("data:") || currentUri?.let(::isSearchUri) == true) return
                runOnUiThread {
                    if (this@MainActivity.session === session) {
                        activePageUrl = url
                        activePageTitle = url
                        if (!address.hasFocus()) address.setText(url)
                        recordVisit(url, url)
                    }
                }
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest
            ): GeckoResult<AllowOrDeny> {
                val uri = Uri.parse(request.uri)
                if (isSearchUri(uri)) {
                    if (this@MainActivity.session === session) {
                        startSearch(uri.getQueryParameter("q").orEmpty())
                    }
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                return GeckoResult.fromValue(AllowOrDeny.ALLOW)
            }

            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession> {
                val next = createBrowserSession()
                sessions.add(next)
                activeSessionCanGoBack = false
                activeSessionCanGoForward = false
                geckoView.releaseSession()
                this@MainActivity.session = next
                geckoView.setSession(next)
                activePageUrl = uri
                activePageTitle = uri
                if (uri.startsWith("http://", true) || uri.startsWith("https://", true)) {
                    recordVisit(uri, uri)
                }
                updateHistoryControls()
                Log.i("LindenGecko", "NEW_SESSION=$uri")
                return GeckoResult.fromValue(next)
            }
        }
        return created
    }

    private fun updateHistoryControls() {
        canGoBack = activeSessionCanGoBack || sessions.size > 1
        canGoForward = activeSessionCanGoForward
        goBack?.isEnabled = canGoBack
        goForward?.isEnabled = canGoForward
    }

    private fun navigateBack() {
        when {
            activeSessionCanGoBack -> session.goBack()
            sessions.size > 1 -> {
                val closing = sessions.removeAt(sessions.lastIndex)
                geckoView.releaseSession()
                closing.close()
                session = sessions.last()
                activeSessionCanGoBack = false
                activeSessionCanGoForward = false
                geckoView.setSession(session)
                updateHistoryControls()
            }
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.dataString?.let(::loadInput)
    }

    private fun loadInput(input: String) {
        val destination = NativeBridge.resolveInputNative(input)
        val uri = Uri.parse(destination)
        if (isSearchUri(uri)) {
            startSearch(uri.getQueryParameter("q").orEmpty())
            return
        }
        address.setText(destination)
        session.loadUri(destination)
    }

    private fun startSearch(input: String) {
        val query = input.trim().take(MAX_QUERY_LENGTH)
        val requestId = searchRequestId.incrementAndGet()
        runOnUiThread {
            address.setText(query)
            val searchUrl = Uri.parse("https://$SEARCH_HOST$SEARCH_PATH")
                .buildUpon()
                .appendQueryParameter("q", query)
                .build()
                .toString()
            activePageUrl = searchUrl
            activePageTitle = query.ifEmpty { "Linden" }
            recordVisit(searchUrl, activePageTitle)
        }
        Log.i("LindenGecko", "SEARCH_QUERY=$query")

        searchExecutor.execute {
            val providerJson = try {
                if (query.isEmpty()) "" else fetchSearchResults(query)
            } catch (error: Exception) {
                Log.e("LindenGecko", "SEARCH_NETWORK_ERROR=" + (error.message ?: "unknown"))
                ""
            }
            if (requestId != searchRequestId.get()) return@execute
            val html = NativeBridge.renderSearchResultsNative(query, providerJson)
            val resultCount = Regex("class=\"result\"").findAll(html).count()
            runOnUiThread {
                if (isFinishing || isDestroyed || requestId != searchRequestId.get()) return@runOnUiThread
                Log.i("LindenGecko", "SEARCH_RESULTS=$resultCount")
                Log.i("LindenGecko", "SEARCH_RENDERED=$query")
                session.load(GeckoSession.Loader().data(html, "text/html"))
            }
        }
    }

    @Throws(IOException::class)
    private fun fetchSearchResults(query: String): String {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val target = URL("$SEARCH_API_URL?action=query&list=search&srsearch=$encoded&srlimit=16&format=json&formatversion=2&utf8=1&origin=*")
        val connection = target.openConnection() as HttpURLConnection
        connection.requestMethod = "GET"
        connection.connectTimeout = 10_000
        connection.readTimeout = 15_000
        connection.instanceFollowRedirects = true
        connection.setRequestProperty("User-Agent", "LindenBrowser/0.3 (Android; GeckoView)")
        connection.setRequestProperty("Accept", "application/json")
        return try {
            val status = connection.responseCode
            if (status !in 200..299) throw IOException("Search API returned HTTP " + status)
            connection.inputStream.use { stream ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                var total = 0
                while (true) {
                    val count = stream.read(buffer)
                    if (count < 0) break
                    total += count
                    if (total > MAX_PROVIDER_BYTES) throw IOException("Search response exceeded size limit")
                    output.write(buffer, 0, count)
                }
                String(output.toByteArray(), Charsets.UTF_8)
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun recordVisit(url: String, title: String) {
        if (!url.startsWith("https://", ignoreCase = true) &&
            !url.startsWith("http://", ignoreCase = true)
        ) return
        try {
            storageExecutor.execute {
                val status = browserStorage.recordVisit(url, title)
                if (status != "ok") Log.w("LindenStorage", "History save failed: $status")
            }
        } catch (_: RejectedExecutionException) {
            // A late Gecko callback can arrive while the activity is closing.
        }
    }

    private fun saveCurrentBookmark() {
        val url = activePageUrl
        if (url.isBlank() || (!url.startsWith("https://", true) && !url.startsWith("http://", true))) {
            showStorageMessage("No hay una página para guardar", "Abre una página o realiza una búsqueda antes de añadir un marcador.")
            return
        }
        val title = activePageTitle.ifBlank { url }
        storageExecutor.execute {
            val status = browserStorage.addBookmark(url, title)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                showStorageMessage(
                    if (status == "ok") "Marcador guardado" else "No se pudo guardar",
                    if (status == "ok") title else status
                )
            }
        }
    }

    private fun showBookmarks() {
        storageExecutor.execute {
            val entries = browserStorage.bookmarks()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (entries == null) {
                    showStorageMessage(
                        "No se pudieron leer los marcadores",
                        "El archivo local está dañado o no se puede acceder. Linden no lo sobrescribió."
                    )
                    return@runOnUiThread
                }
                showStoredPages("Marcadores", entries, isHistory = false)
            }
        }
    }

    private fun showHistory() {
        storageExecutor.execute {
            val entries = browserStorage.history()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (entries == null) {
                    showStorageMessage(
                        "No se pudo leer el historial",
                        "El archivo local está dañado o no se puede acceder. Linden no lo sobrescribió."
                    )
                    return@runOnUiThread
                }
                showStoredPages("Historial", entries, isHistory = true)
            }
        }
    }

    private fun showStoredPages(title: String, entries: List<BrowserStoredPage>, isHistory: Boolean) {
        val visibleEntries = entries.take(12)
        val builder = AlertDialog.Builder(this).setTitle(title)
        if (visibleEntries.isEmpty()) {
            builder.setMessage(if (isHistory) "Todavía no hay páginas en el historial." else "Todavía no has guardado páginas.")
        } else {
            builder.setItems(visibleEntries.map { it.title }.toTypedArray()) { _, index ->
                val entry = visibleEntries[index]
                if (isHistory) {
                    openStoredPage(entry)
                } else {
                    AlertDialog.Builder(this)
                        .setTitle(entry.title)
                        .setMessage(entry.url)
                        .setPositiveButton("Abrir") { _, _ -> openStoredPage(entry) }
                        .setNeutralButton("Eliminar") { _, _ -> removeBookmark(entry.url) }
                        .setNegativeButton("Cerrar", null)
                        .show()
                }
            }
        }
        if (isHistory && entries.isNotEmpty()) {
            builder.setNeutralButton("Borrar historial") { _, _ -> clearHistory() }
        }
        builder.setNegativeButton("Cerrar", null).show()
    }

    private fun openStoredPage(entry: BrowserStoredPage) {
        address.setText(entry.url)
        loadInput(entry.url)
        address.clearFocus()
    }

    private fun removeBookmark(url: String) {
        storageExecutor.execute {
            val status = browserStorage.removeBookmark(url)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                showStorageMessage(
                    if (status == "ok") "Marcador eliminado" else "No se pudo eliminar",
                    if (status == "ok") "La página se quitó de tus marcadores." else status
                )
            }
        }
    }

    private fun clearHistory() {
        storageExecutor.execute {
            val status = browserStorage.clearHistory()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                showStorageMessage(
                    if (status == "ok") "Historial eliminado" else "No se pudo borrar",
                    if (status == "ok") "Los marcadores se conservaron." else status
                )
            }
        }
    }

    private fun showStorageMessage(title: String, message: String) {
        AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("Aceptar", null)
            .show()
    }

    private fun isSearchUri(uri: Uri): Boolean =
        uri.scheme.equals("https", ignoreCase = true) &&
            uri.host.equals(SEARCH_HOST, ignoreCase = true) &&
            uri.path == SEARCH_PATH

    private fun navigate() {
        loadInput(address.text.toString())
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(address.windowToken, 0)
        address.clearFocus()
    }

    private fun controlButton(label: String, action: () -> Unit): Button =
        Button(this).apply {
            text = label
            textSize = if (label.length > 2) 11f else 22f
            minWidth = 0
            minimumWidth = 0
            isAllCaps = false
            setTextColor(Color.rgb(215, 216, 219))
            background = rounded(Color.rgb(29, 31, 34), dp(8), Color.TRANSPARENT)
            setOnClickListener { action() }
        }

    private fun rounded(fill: Int, radius: Int, stroke: Int): GradientDrawable =
        GradientDrawable().apply {
            setColor(fill)
            cornerRadius = radius.toFloat()
            if (stroke != Color.TRANSPARENT) setStroke(dp(1), stroke)
        }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onBackPressed() {
        if (::session.isInitialized && canGoBack) {
            navigateBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        searchExecutor.shutdownNow()
        storageExecutor.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val SEARCH_HOST = "example.org"
        private const val SEARCH_PATH = "/search"
        private const val SEARCH_API_URL = "https://es.wikipedia.org/w/api.php"
        private const val MAX_QUERY_LENGTH = 200
        private const val MAX_PROVIDER_BYTES = 1_500_000

        @Volatile
        private var runtimeInstance: GeckoRuntime? = null
    }
}
