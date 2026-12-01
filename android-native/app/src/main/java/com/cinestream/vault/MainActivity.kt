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
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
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
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.ByteArrayInputStream

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var errorOverlay: LinearLayout

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var authPopupDialog: Dialog? = null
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

        // Native network-level Anti-Ad & Popup Blocker list
        private val BLOCKED_AD_HOSTS = listOf(
            "popads.net",
            "popcash.net",
            "adsterra.com",
            "highperformanceformat.com",
            "propellerads.com",
            "monetag.com",
            "alwingulla.com",
            "exoclick.com",
            "juicyads.com",
            "doubleclick.net",
            "googlesyndication.com",
            "adservice.google.com",
            "acscdn.com",
            "histats.com",
            "onclickalgo.com",
            "onclickmax.com",
            "hilltopads.net",
            "trafficjunky.net",
            "tapad.com",
            "outbrain.com",
            "taboola.com"
        )

        // Trusted Google Auth / Firebase popup domains allowed inside OAuth modal
        private val AUTH_POPUP_HOSTS = listOf(
            "accounts.google.com",
            "accounts.youtube.com",
            "apis.google.com",
            "firebaseapp.com",
            "google.com",
            "googleusercontent.com"
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, true)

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

        errorOverlay = buildErrorOverlay()

        rootContainer.addView(webView)
        rootContainer.addView(errorOverlay)
        rootContainer.addView(fullscreenContainer)
        setContentView(rootContainer)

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
                val host = request?.url?.host?.lowercase() ?: return null
                if (BLOCKED_AD_HOSTS.any { host == it || host.endsWith(".$it") }) {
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

            // Support Google Sign-In / Firebase Auth popup windows cleanly while blocking ad popups!
            @SuppressLint("SetJavaScriptEnabled")
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val popupWebView = WebView(this@MainActivity).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.javaScriptCanOpenWindowsAutomatically = true
                    settings.userAgentString = webView.settings.userAgentString
                }
                CookieManager.getInstance().setAcceptThirdPartyCookies(popupWebView, true)

                val dialog = Dialog(this@MainActivity, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
                dialog.setContentView(popupWebView)

                popupWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        v: WebView?,
                        req: WebResourceRequest?
                    ): Boolean {
                        val host = req?.url?.host?.lowercase() ?: ""
                        val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                        val allowed = host == baseHost ||
                            AUTH_POPUP_HOSTS.any { host == it || host.endsWith(".$it") }
                        if (!allowed) {
                            // Silently drop unwanted ad popups
                            dialog.dismiss()
                            return true
                        }
                        return false
                    }
                }

                popupWebView.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView?) {
                        dialog.dismiss()
                    }
                }

                dialog.setOnDismissListener {
                    popupWebView.destroy()
                    if (authPopupDialog === dialog) {
                        authPopupDialog = null
                    }
                }

                authPopupDialog = dialog
                dialog.show()

                val transport = resultMsg?.obj as? WebView.WebViewTransport
                transport?.webView = popupWebView
                resultMsg?.sendToTarget()
                return true
            }
        }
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
                if (authPopupDialog?.isShowing == true) {
                    authPopupDialog?.dismiss()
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
    }

    override fun onDestroy() {
        authPopupDialog?.dismiss()
        webView.destroy()
        super.onDestroy()
    }
}
