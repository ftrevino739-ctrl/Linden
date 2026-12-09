package io.linden.browser

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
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
import android.widget.TextView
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
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : Activity() {
    private lateinit var session: GeckoSession
    private lateinit var runtime: GeckoRuntime
    private lateinit var geckoView: GeckoView
    private val sessions = mutableListOf<GeckoSession>()
    private val searchExecutor = Executors.newSingleThreadExecutor()
    private val searchRequestId = AtomicInteger(0)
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
        brandRow.addView(brandMark, LinearLayout.LayoutParams(dp(28), dp(34)).apply {
            marginEnd = dp(10)
        })
        val brandStack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val brand = TextView(this).apply {
            text = "LINDEN"
            textSize = 13f
            letterSpacing = 0.18f
            setTextColor(Color.rgb(231, 216, 183))
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        val brandSubtitle = TextView(this).apply {
            text = "QSEARCH  ·  BROWSER"
            textSize = 9f
            letterSpacing = 0.14f
            setTextColor(Color.rgb(151, 139, 115))
        }
        brandStack.addView(brand)
        brandStack.addView(brandSubtitle)
        brandRow.addView(brandStack)
        val addressRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        address = EditText(this).apply {
            isSingleLine = true
            hint = "Buscar o escribir dirección"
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
        controls.addView(goBack, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(goForward, LinearLayout.LayoutParams(0, dp(42), 1f))
        controls.addView(reload, LinearLayout.LayoutParams(0, dp(42), 1f))
        content.addView(controls)
        setContentView(root)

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
                if (url.isNullOrEmpty() || url.startsWith("data:") || currentUri?.let(::isQSearchUri) == true) return
                runOnUiThread {
                    if (this@MainActivity.session === session && !address.hasFocus()) {
                        address.setText(url)
                    }
                }
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest
            ): GeckoResult<AllowOrDeny> {
                val uri = Uri.parse(request.uri)
                if (isQSearchUri(uri)) {
                    if (this@MainActivity.session === session) {
                        startQSearch(uri.getQueryParameter("q").orEmpty())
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
        if (isQSearchUri(uri)) {
            startQSearch(uri.getQueryParameter("q").orEmpty())
            return
        }
        address.setText(destination)
        session.loadUri(destination)
    }

    private fun startQSearch(input: String) {
        val query = input.trim().take(MAX_QUERY_LENGTH)
        val requestId = searchRequestId.incrementAndGet()
        runOnUiThread {
            address.setText(query)
        }
        Log.i("LindenGecko", "QSEARCH_QUERY=$query")

        searchExecutor.execute {
            val providerHtml = try {
                if (query.isEmpty()) "" else fetchProviderResults(query)
            } catch (error: Exception) {
                Log.e("LindenGecko", "QSEARCH_NETWORK_ERROR=" + (error.message ?: "unknown"))
                ""
            }
            if (requestId != searchRequestId.get()) return@execute
            val html = NativeBridge.renderSearchResultsNative(query, providerHtml)
            val resultCount = Regex("class=\"search-result\"").findAll(html).count()
            runOnUiThread {
                if (isFinishing || isDestroyed || requestId != searchRequestId.get()) return@runOnUiThread
                Log.i("LindenGecko", "QSEARCH_RESULTS=$resultCount")
                Log.i("LindenGecko", "QSEARCH_RENDERED=$query")
                session.load(GeckoSession.Loader().data(html, "text/html"))
            }
        }
    }

    @Throws(IOException::class)
    private fun fetchProviderResults(query: String): String {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val connection = (URL("$SEARCH_PROVIDER_URL?q=$encoded")
            .openConnection() as HttpURLConnection)
        connection.requestMethod = "GET"
        connection.connectTimeout = 10_000
        connection.readTimeout = 15_000
        connection.instanceFollowRedirects = true
        connection.setRequestProperty(
            "User-Agent",
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Mobile Safari/537.36"
        )
        connection.setRequestProperty("Accept", "text/html,application/xhtml+xml")
        return try {
            val status = connection.responseCode
            if (status !in 200..299) throw IOException("Search provider returned HTTP " + status)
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

    private fun isQSearchUri(uri: Uri): Boolean =
        uri.scheme.equals("https", ignoreCase = true) &&
            uri.host.equals(QSEARCH_HOST, ignoreCase = true) &&
            uri.path == QSEARCH_PATH

    private fun navigate() {
        loadInput(address.text.toString())
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(address.windowToken, 0)
        address.clearFocus()
    }

    private fun controlButton(label: String, action: () -> Unit): Button =
        Button(this).apply {
            text = label
            textSize = 24f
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
        super.onDestroy()
    }

    companion object {
        private const val QSEARCH_HOST = "example.org"
        private const val QSEARCH_PATH = "/search"
        private const val SEARCH_PROVIDER_URL = "https://html.duckduckgo.com/html/"
        private const val MAX_QUERY_LENGTH = 200
        private const val MAX_PROVIDER_BYTES = 1_500_000

        @Volatile
        private var runtimeInstance: GeckoRuntime? = null
    }
}
