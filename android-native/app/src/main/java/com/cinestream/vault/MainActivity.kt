package com.cinestream.vault

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.Dialog
import android.app.UiModeManager
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.os.SystemClock
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.ByteArrayInputStream

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var authPopupContainer: LinearLayout
    private lateinit var errorOverlay: LinearLayout

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var activePopupWebView: WebView? = null
    private var lastBackPressMs: Long = 0L

    private val isFireOrAndroidTv: Boolean by lazy {
        val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        val isTvMode = uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        val isAmazonFire = Build.MANUFACTURER.equals("Amazon", ignoreCase = true) &&
            Build.MODEL.startsWith("AFT", ignoreCase = true)
        isTvMode || isAmazonFire
    }

    companion object {
        private const val PREFS_NAME = "cinestream_native_prefs"
        private const val KEY_SERVER_URL = "server_url"

        // Native network-level Anti-Ad, Fake-VPN & Popup Blocker list (blocks across ALL nested iframes)
        private val BLOCKED_AD_HOSTS = listOf(
            "popads.net",
            "popcash.net",
            "popmyads.com",
            "adsterra.com",
            "highperformanceformat.com",
            "highrevenuegate.com",
            "effectivegatecpm.com",
            "profitablegatecpm.com",
            "topcreativeformat.com",
            "betteradsystem.com",
            "wayfarerorthodox.com",
            "propellerads.com",
            "monetag.com",
            "alwingulla.com",
            "exoclick.com",
            "exosrv.com",
            "juicyads.com",
            "doubleclick.net",
            "googlesyndication.com",
            "adservice.google.com",
            "imasdk.googleapis.com",
            "acscdn.com",
            "histats.com",
            "dtscout.com",
            "amung.us",
            "mc.yandex.ru",
            "onclickalgo.com",
            "onclickmax.com",
            "onclickperformance.com",
            "hilltopads.net",
            "trafficjunky.net",
            "trafficstars.com",
            "tapad.com",
            "outbrain.com",
            "taboola.com",
            "clickadu.com",
            "admaven.com",
            "adcash.com",
            "tsyndicate.com",
            "magsrv.com",
            "realsrv.com",
            "bidgear.com",
            "rtmark.net",
            "pushame.com",
            "pushengage.com",
            "adsco.re",
            "galaksion.com",
            "evadav.com",
            "richpush.co",
            "zeropark.com",
            "bidvertiser.com",
            "adskeeper.com",
            "mgid.com",
            "adspyglass.com",
            "springserve.com",
            "spotxchange.com",
            "criteo.com",
            "pubmatic.com",
            "adnxs.com",
            "adsrvr.org",
            "rubiconproject.com",
            "openx.net",
            "smartadserver.com",
            "revcontent.com",
            "a-ads.com",
            "stripchat.com",
            "chaturbate.com",
            "bongacams.com",
            "1xbet.com",
            "mostbet.com",
            "bet365.com",
            "stake.com"
        )

        // URL path fragments used by in-player fake-VPN modals & VAST/popunder scripts
        private val BLOCKED_URL_FRAGMENTS = listOf(
            "popunder",
            "/pop.js",
            "vast.xml",
            "/vpaid",
            "pagead/",
            "adserver",
            "fakevpn",
            "install-vpn",
            "antiadblock"
        )

        private val SAFE_MEDIA_EXTENSIONS = listOf(
            ".m3u8", ".ts", ".mp4", ".webm", ".vtt", ".srt", ".key", ".mpd", ".m4s"
        )

        // Trusted Google Auth / Firebase popup domains allowed inside OAuth overlay
        private val AUTH_POPUP_HOSTS = listOf(
            "accounts.google.com",
            "accounts.youtube.com",
            "apis.google.com",
            "firebaseapp.com",
            "web.app",
            "google.com",
            "googleusercontent.com",
            "gstatic.com",
            "googleapis.com",
            "firebase.google.com",
            "g.co",
            "run.app"
        )

        // Clean modern Chrome Mobile UA (matches Blink WebView engine without "; wv)" token)
        private const val GOOGLE_AUTH_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#090A0F"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#090A0F"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        fullscreenContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        authPopupContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#090A0F"))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        errorOverlay = buildErrorOverlay()

        rootContainer.addView(webView)
        rootContainer.addView(authPopupContainer)
        rootContainer.addView(errorOverlay)
        rootContainer.addView(fullscreenContainer)
        setContentView(rootContainer)

        // Keep dark obsidian system bars with crisp light icons on Android 10-15+
        val insetsController = WindowInsetsControllerCompat(window, rootContainer)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        // Strictly constrain WebView & Auth overlay between status bar (top) and navigation bar / keyboard (bottom)
        // so Samsung/Android < O ||| buttons NEVER overlap La App's bottom navigation tabs!
        if (!isFireOrAndroidTv) {
            ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { _, windowInsets ->
                val bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or
                        WindowInsetsCompat.Type.displayCutout() or
                        WindowInsetsCompat.Type.ime()
                )
                listOf(webView, authPopupContainer).forEach { targetView ->
                    val lp = (targetView.layoutParams as? FrameLayout.LayoutParams)
                        ?: FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT
                        )
                    if (lp.leftMargin != bars.left || lp.topMargin != bars.top ||
                        lp.rightMargin != bars.right || lp.bottomMargin != bars.bottom
                    ) {
                        lp.setMargins(bars.left, bars.top, bars.right, bars.bottom)
                        targetView.layoutParams = lp
                    }
                }
                WindowInsetsCompat.CONSUMED
            }
            rootContainer.post { ViewCompat.requestApplyInsets(rootContainer) }
        }

        configureWebView(webView)
        setupBackNavigation()

        if (isFireOrAndroidTv) {
            enterImmersiveMode()
        }

        webView.loadUrl(getConfiguredServerUrl())
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(target: WebView) {
        val settings = target.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.setSupportMultipleWindows(true)
        settings.loadWithOverviewMode = true
        settings.useWideViewPort = true
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE

        // Clean Chrome Mobile/Desktop User-Agent (removes "; wv)" so Google Sign-In works cleanly!)
        val defaultUa = settings.userAgentString
        settings.userAgentString = defaultUa
            .replace("; wv)", ")")
            .replace("Version/4.0 ", "")

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(target, true)

        target.addJavascriptInterface(NativeBridge(), "CineStreamNative")

        target.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                val host = uri.host?.lowercase() ?: return null
                val fullUrl = uri.toString().lowercase()
                val pathLower = uri.path?.lowercase() ?: ""

                // Never interfere with actual video/subtitle streams
                if (SAFE_MEDIA_EXTENSIONS.any { pathLower.endsWith(it) }) {
                    return super.shouldInterceptRequest(view, request)
                }

                val isBlockedHost = BLOCKED_AD_HOSTS.any { host == it || host.endsWith(".$it") }
                val isBlockedPattern = BLOCKED_URL_FRAGMENTS.any { fullUrl.contains(it) }

                if (isBlockedHost || isBlockedPattern) {
                    return WebResourceResponse(
                        "text/plain",
                        "utf-8",
                        204,
                        "Blocked",
                        emptyMap(),
                        ByteArrayInputStream(ByteArray(0))
                    )
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                val host = uri.host?.lowercase() ?: ""

                // Block non-HTTP ad intent traps
                if (scheme != "http" && scheme != "https") {
                    return true
                }
                // Block known ad/popup redirect hosts
                if (BLOCKED_AD_HOSTS.any { host == it || host.endsWith(".$it") }) {
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                errorOverlay.visibility = View.GONE
                val bridgeScript = """
                    (function() {
                      window.__CINESTREAM_NATIVE_ANDROID__ = {
                        isNativeApp: true,
                        isFireTv: ${if (isFireOrAndroidTv) "true" else "false"},
                        versionName: "${BuildConfig.VERSION_NAME}",
                        serverUrl: "${getConfiguredServerUrl()}"
                      };
                      window.dispatchEvent(new CustomEvent('cinestream:native-bridge-ready', {
                        detail: window.__CINESTREAM_NATIVE_ANDROID__
                      }));
                    })();
                """.trimIndent()
                view?.evaluateJavascript(bridgeScript, null)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    errorOverlay.visibility = View.VISIBLE
                }
            }
        }

        target.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                fullscreenContainer.addView(
                    view,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                    )
                )
                fullscreenContainer.visibility = View.VISIBLE
                webView.visibility = View.GONE
                if (!isFireOrAndroidTv) {
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                }
                enterImmersiveMode()
            }

            override fun onHideCustomView() {
                exitCustomFullscreen()
            }

            // Block fake VPN / ad JS alert/confirm/prompt dialogs injected by video iframes
            override fun onJsAlert(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?
            ): Boolean {
                result?.cancel()
                return true
            }

            override fun onJsConfirm(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?
            ): Boolean {
                result?.cancel()
                return true
            }

            override fun onJsPrompt(
                view: WebView?,
                url: String?,
                message: String?,
                defaultValue: String?,
                result: JsPromptResult?
            ): Boolean {
                result?.cancel()
                return true
            }

            // Support Google Sign-In / Firebase Auth popup windows natively inside Activity while silently blocking ad popups!
            @SuppressLint("SetJavaScriptEnabled")
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                closeAuthPopup()

                val popupWebView = WebView(this@MainActivity).apply {
                    setBackgroundColor(Color.parseColor("#FFFFFF"))
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        0,
                        1f
                    )
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.databaseEnabled = true
                    settings.javaScriptCanOpenWindowsAutomatically = true
                    settings.setSupportMultipleWindows(true)
                    settings.useWideViewPort = true
                    settings.loadWithOverviewMode = true
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    settings.userAgentString = GOOGLE_AUTH_USER_AGENT
                }
                val cookieManager = CookieManager.getInstance()
                cookieManager.setAcceptCookie(true)
                cookieManager.setAcceptThirdPartyCookies(popupWebView, true)

                val statusLabel = TextView(this@MainActivity).apply {
                    text = "Conectando con Google..."
                    textSize = 14f
                    setTextColor(Color.WHITE)
                    layoutParams = LinearLayout.LayoutParams(
                        0,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                        1f
                    )
                }

                val cancelBtn = Button(this@MainActivity).apply {
                    text = "Cancelar"
                    setTextColor(Color.parseColor("#090A0F"))
                    setBackgroundColor(Color.parseColor("#F59E0B"))
                    setPadding(28, 12, 28, 12)
                    setOnClickListener { closeAuthPopup() }
                }

                val headerBar = LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setBackgroundColor(Color.parseColor("#11141E"))
                    setPadding(32, 20, 24, 20)
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT
                    )
                    addView(statusLabel)
                    addView(cancelBtn)
                }

                fun isAllowedAuthUrl(rawUrl: String?): Boolean {
                    if (rawUrl.isNullOrBlank() || rawUrl.startsWith("about:")) return true
                    val parsed = Uri.parse(rawUrl)
                    val scheme = parsed.scheme?.lowercase() ?: ""
                    if (scheme != "http" && scheme != "https") return false
                    val host = parsed.host?.lowercase() ?: ""
                    if (host.isEmpty()) return true
                    if (BLOCKED_AD_HOSTS.any { host == it || host.endsWith(".$it") }) return false
                    val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                    return host == baseHost ||
                        AUTH_POPUP_HOSTS.any { host == it || host.endsWith(".$it") }
                }

                popupWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        v: WebView?,
                        req: WebResourceRequest?
                    ): Boolean {
                        val urlStr = req?.url?.toString()
                        if (!isAllowedAuthUrl(urlStr)) {
                            closeAuthPopup()
                            return true
                        }
                        if (!urlStr.isNullOrBlank() && !urlStr.startsWith("about:")) {
                            authPopupContainer.visibility = View.VISIBLE
                        }
                        return false
                    }

                    override fun onPageStarted(
                        v: WebView?,
                        url: String?,
                        favicon: android.graphics.Bitmap?
                    ) {
                        super.onPageStarted(v, url, favicon)
                        if (!isAllowedAuthUrl(url)) {
                            closeAuthPopup()
                            return
                        }
                        if (!url.isNullOrBlank() && !url.startsWith("about:")) {
                            authPopupContainer.visibility = View.VISIBLE
                            statusLabel.text = "Iniciar sesión con Google"
                        }
                    }

                    override fun onPageFinished(v: WebView?, url: String?) {
                        super.onPageFinished(v, url)
                        CookieManager.getInstance().flush()
                    }

                    override fun onReceivedError(
                        v: WebView?,
                        req: WebResourceRequest?,
                        error: WebResourceError?
                    ) {
                        super.onReceivedError(v, req, error)
                        if (req?.isForMainFrame == true) {
                            statusLabel.text = "Error de conexión (${error?.errorCode ?: 0})"
                        }
                    }
                }

                popupWebView.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView?) {
                        closeAuthPopup()
                    }
                }

                authPopupContainer.removeAllViews()
                authPopupContainer.addView(headerBar)
                authPopupContainer.addView(popupWebView)
                activePopupWebView = popupWebView
                // Only show immediately if the main page is on La App's own host (prevents white flash from video iframe ads)
                val currentMainHost = Uri.parse(webView.url ?: "").host?.lowercase() ?: ""
                val configuredHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                authPopupContainer.visibility =
                    if (currentMainHost == configuredHost || currentMainHost.endsWith(".run.app")) {
                        View.VISIBLE
                    } else {
                        View.GONE
                    }

                val transport = resultMsg?.obj as? WebView.WebViewTransport
                transport?.webView = popupWebView
                resultMsg?.sendToTarget()
                return true
            }
        }
    }

    private fun closeAuthPopup() {
        authPopupContainer.visibility = View.GONE
        authPopupContainer.removeAllViews()
        activePopupWebView?.apply {
            stopLoading()
            destroy()
        }
        activePopupWebView = null
        CookieManager.getInstance().flush()
    }

    private fun exitCustomFullscreen() {
        if (customView == null) return
        fullscreenContainer.removeAllViews()
        fullscreenContainer.visibility = View.GONE
        webView.visibility = View.VISIBLE
        customViewCallback?.onCustomViewHidden()
        customView = null
        customViewCallback = null
        if (!isFireOrAndroidTv) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            exitImmersiveMode()
            ViewCompat.requestApplyInsets(rootContainer)
        }
    }

    private fun enterImmersiveMode() {
        val controller = WindowInsetsControllerCompat(window, rootContainer)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    private fun exitImmersiveMode() {
        val controller = WindowInsetsControllerCompat(window, rootContainer)
        controller.show(WindowInsetsCompat.Type.systemBars())
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (customView != null) {
                    exitCustomFullscreen()
                    return
                }
                if (authPopupContainer.visibility == View.VISIBLE || activePopupWebView != null) {
                    val popup = activePopupWebView
                    if (popup != null && popup.canGoBack()) {
                        popup.goBack()
                    } else {
                        closeAuthPopup()
                    }
                    return
                }

                // First ask La App's React navigation to close open modals/players/sagas
                webView.evaluateJavascript(
                    """
                    (function() {
                      var ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
                      window.dispatchEvent(ev);
                      return document.querySelectorAll('.fixed.inset-0').length > 0 ? 'MODAL' : 'ROOT';
                    })();
                    """.trimIndent()
                ) { result ->
                    val hadModal = result?.contains("MODAL") == true
                    if (!hadModal) {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            val now = System.currentTimeMillis()
                            if (now - lastBackPressMs < 2200L) {
                                finish()
                            } else {
                                lastBackPressMs = now
                                Toast.makeText(
                                    this@MainActivity,
                                    "Presiona Atrás de nuevo para salir de La App",
                                    Toast.LENGTH_SHORT
                                ).show()
                            }
                        }
                    }
                }
            }
        })
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Long-press Menu button on Fire TV Stick opens native Server URL dialog
        if (event.keyCode == KeyEvent.KEYCODE_MENU && event.action == KeyEvent.ACTION_UP) {
            showServerUrlDialog()
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    private fun getConfiguredServerUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_SERVER_URL, null)?.trim()
        return if (!saved.isNullOrEmpty() && (saved.startsWith("https://") || saved.startsWith("http://"))) {
            saved
        } else {
            BuildConfig.APP_BASE_URL
        }
    }

    private fun saveServerUrl(url: String) {
        val clean = url.trim().trimEnd('/')
        if (!clean.startsWith("https://") && !clean.startsWith("http://")) return
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SERVER_URL, clean)
            .apply()
        errorOverlay.visibility = View.GONE
        webView.loadUrl(clean)
    }

    private fun showServerUrlDialog() {
        runOnUiThread {
            val input = EditText(this).apply {
                setText(getConfiguredServerUrl())
                hint = "https://tu-url-de-la-app.run.app"
                setSingleLine(true)
            }
            AlertDialog.Builder(this)
                .setTitle("Servidor de La App")
                .setMessage("Puedes cambiar la dirección si alojas La App en otro dominio:")
                .setView(input)
                .setPositiveButton("Guardar y Cargar") { _, _ ->
                    val entered = input.text.toString().trim()
                    if (entered.startsWith("https://") || entered.startsWith("http://")) {
                        saveServerUrl(entered)
                    } else {
                        Toast.makeText(this, "La URL debe empezar por https://", Toast.LENGTH_SHORT).show()
                    }
                }
                .setNeutralButton("Restablecer") { _, _ ->
                    saveServerUrl(BuildConfig.APP_BASE_URL)
                }
                .setNegativeButton("Cancelar", null)
                .show()
        }
    }

    private fun buildErrorOverlay(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#090A0F"))
            setPadding(64, 64, 64, 64)
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            addView(TextView(context).apply {
                text = "Sin conexión con La App"
                textSize = 20f
                setTextColor(Color.parseColor("#F59E0B"))
                gravity = Gravity.CENTER
            })

            addView(TextView(context).apply {
                text = "Verifica tu Wi-Fi o actualiza la dirección del servidor."
                textSize = 14f
                setTextColor(Color.parseColor("#CBD5E1"))
                gravity = Gravity.CENTER
                setPadding(0, 16, 0, 32)
            })

            addView(Button(context).apply {
                text = "Reintentar"
                setOnClickListener {
                    errorOverlay.visibility = View.GONE
                    webView.loadUrl(getConfiguredServerUrl())
                }
            })

            addView(Button(context).apply {
                text = "Cambiar URL del Servidor"
                setOnClickListener { showServerUrlDialog() }
            })
        }
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun isFireTv(): Boolean = isFireOrAndroidTv

        @JavascriptInterface
        fun getAppVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun openServerUrlDialog() {
            showServerUrlDialog()
        }

        @JavascriptInterface
        fun tapViewportPoint(xRatio: Float, yRatio: Float) {
            runOnUiThread {
                if (webView.width <= 0 || webView.height <= 0) return@runOnUiThread
                val xPx = xRatio.coerceIn(0.05f, 0.95f) * webView.width
                val yPx = yRatio.coerceIn(0.05f, 0.95f) * webView.height
                val downTime = SystemClock.uptimeMillis()
                val downEvent = MotionEvent.obtain(
                    downTime, downTime, MotionEvent.ACTION_DOWN, xPx, yPx, 0
                )
                val upEvent = MotionEvent.obtain(
                    downTime, downTime + 45L, MotionEvent.ACTION_UP, xPx, yPx, 0
                )
                webView.dispatchTouchEvent(downEvent)
                webView.postDelayed({
                    webView.dispatchTouchEvent(upEvent)
                    downEvent.recycle()
                    upEvent.recycle()
                }, 45L)
            }
        }
    }

    override fun onDestroy() {
        closeAuthPopup()
        webView.destroy()
        super.onDestroy()
    }
}
