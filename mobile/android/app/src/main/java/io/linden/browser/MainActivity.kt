package io.linden.browser

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.content.Context
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.util.Log
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView

class MainActivity : Activity() {
    private lateinit var session: GeckoSession
    private lateinit var runtime: GeckoRuntime
    private lateinit var geckoView: GeckoView
    private val sessions = mutableListOf<GeckoSession>()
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

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16, 17, 19))
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(10))
            setBackgroundColor(Color.rgb(21, 22, 25))
        }

        val brand = TextView(this).apply {
            text = "LINDEN"
            textSize = 12f
            letterSpacing = 0.18f
            setTextColor(Color.rgb(214, 196, 155))
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }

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
        header.addView(brand, LinearLayout.LayoutParams(-1, dp(22)))
        header.addView(addressRow)

        geckoView = GeckoView(this)
        root.addView(header)
        root.addView(geckoView, LinearLayout.LayoutParams(-1, 0, 1f))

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
        root.addView(controls)
        setContentView(root)

        runtime = runtimeInstance ?: GeckoRuntime.create(this.applicationContext).also {
            runtimeInstance = it
        }
        session = createBrowserSession()
        sessions.add(session)
        session.open(runtime)
        geckoView.setSession(session)
        val initialInput = intent?.dataString ?: "https://search.brave.com/"
        loadInput(initialInput)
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
                runOnUiThread {
                    if (this@MainActivity.session === session && !address.hasFocus()) {
                        address.setText(url ?: "")
                    }
                }
            }

            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession> {
                val next = createBrowserSession()
                sessions.add(next)
                activeSessionCanGoBack = false
                activeSessionCanGoForward = false

                // GeckoView opens the returned new session itself. Detach the
                // current session first so it remains open in our session stack.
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
        address.setText(destination)
        session.loadUri(destination)
    }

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

    companion object {
        @Volatile
        private var runtimeInstance: GeckoRuntime? = null
    }
}
