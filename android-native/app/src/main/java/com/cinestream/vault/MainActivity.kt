package com.cinestream.vault

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.Dialog
import android.app.UiModeManager
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.os.SystemClock
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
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
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var authPopupContainer: LinearLayout
    private lateinit var errorOverlay: LinearLayout
    private var mobileFsOverlayCard: LinearLayout? = null
    private var mobileFsEyebrowView: TextView? = null
    private var mobileFsTitleView: TextView? = null
    private var mobileFsActionBtn: TextView? = null
    private var mobileFsDismissBtn: TextView? = null
    private var mobileFsSubtitleView: TextView? = null
    private var activeMobileFsSubtitleText: String = ""
    private var activeMobileFsSubtitleSize: String = "large"
    private var activeMobileFsSubColor: String = "white"
    private var activeMobileFsSubBg: String = "dark"
    private var activeMobileFsSubFont: String = "sans"
    private var activeMobileFsSubEdge: String = "shadow"
    private var activeMobileFsSubPos: String = "bottom"
    private var activeMobileFsPromptType: String = ""
    private var activeMobileFsTargetSec: Int = 0
    private var activeMobileFsImdbId: String = ""
    private val dynamicTrustedEmbedHosts: MutableSet<String> =
        Collections.newSetFromMap(ConcurrentHashMap())

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var isWebLandscapeFullscreen: Boolean = false
    private var mobileFsZoomBtn: TextView? = null
    private var mobileFsZoomMode: Int = 0
    private var activePopupWebView: WebView? = null
    private var nativeTvPlayer: NativeTvPlayerOverlay? = null
    private var appUpdateManager: AppUpdateManager? = null
    private var lastBackPressMs: Long = 0L
    @Volatile
    private var isTvPlayerOpen: Boolean = false
    @Volatile
    private var hasLaunchedNativeForCurrentLoad: Boolean = false
    @Volatile
    private var nativeBypassedForCurrentLoad: Boolean = false
    @Volatile
    private var pendingNativeStartSeconds: Int = 0
    @Volatile
    private var pendingNativeTitle: String = ""
    @Volatile
    private var capturedStreamHost: String = ""
    private var menuKeyDownAtMs: Long = 0L

    private val staticPlaylistPathRegex = Regex(
        "^.*/(?:pl|pla|plp|pls|plc|plac|pli|plai)/[a-z0-9_-]{24,}(?:/(?:master\\.m3u8|index\\.m3u8|[0-9a-f]{32}))?/?$",
        setOf(RegexOption.IGNORE_CASE)
    )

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

        // Live-updated OISD Small (63,000+ ad/popunder/fake-CAPTCHA/malware domains) + Peter Lowe adserver list
        private const val OISD_CACHE_FILE = "oisd_small_blocklist.txt"
        private const val OISD_REFRESH_INTERVAL_MS = 24L * 60L * 60L * 1000L
        private val LIVE_BLOCKLIST_URLS = listOf(
            "https://small.oisd.nl/domainswild2",
            "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=nohtml&showintro=0&mimetype=plaintext"
        )

        private val dynamicBlockedHosts: MutableSet<String> = ConcurrentHashMap.newKeySet()
        private val blocklistExecutor = Executors.newSingleThreadExecutor()

        // Built-in instant-start Anti-Ad, Fake-CAPTCHA QR, Fake-VPN & Popunder Blocker (active on ms 0 before network sync)
        private val BUILTIN_BLOCKED_AD_HOSTS = listOf(
            "popads.net",
            "popcash.net",
            "popmyads.com",
            "popunder.net",
            "popunderjs.com",
            "adsterra.com",
            "highperformanceformat.com",
            "highrevenuegate.com",
            "effectivegatecpm.com",
            "profitablegatecpm.com",
            "profitablecpmrate.com",
            "profitabledisplaynetwork.com",
            "topcreativeformat.com",
            "betteradsystem.com",
            "wayfarerorthodox.com",
            "propellerads.com",
            "propellerclick.com",
            "monetag.com",
            "alwingulla.com",
            "exoclick.com",
            "exosrv.com",
            "exdynsrv.com",
            "juicyads.com",
            "jads.co",
            "doubleclick.net",
            "googlesyndication.com",
            "googleadservices.com",
            "adservice.google.com",
            "imasdk.googleapis.com",
            "amazon-adsystem.com",
            "acscdn.com",
            "acint.net",
            "adtng.com",
            "histats.com",
            "dtscout.com",
            "amung.us",
            "mc.yandex.ru",
            "statcounter.com",
            "onclickalgo.com",
            "onclickmax.com",
            "onclickperformance.com",
            "onclickpredictiv.com",
            "onclicksuper.com",
            "onclasrv.com",
            "oclasrv.com",
            "onmarshtompor.com",
            "hilltopads.net",
            "trafficjunky.net",
            "trafficstars.com",
            "traffichunt.com",
            "tapad.com",
            "outbrain.com",
            "taboola.com",
            "clickadu.com",
            "clickadilla.com",
            "clickaine.com",
            "clksite.com",
            "admaven.com",
            "adcash.com",
            "tsyndicate.com",
            "magsrv.com",
            "realsrv.com",
            "pemsrv.com",
            "bidgear.com",
            "rtmark.net",
            "pushame.com",
            "pushengage.com",
            "pushwhy.com",
            "adsco.re",
            "galaksion.com",
            "evadav.com",
            "richpush.co",
            "richads.com",
            "rollerads.com",
            "zeropark.com",
            "bidvertiser.com",
            "adskeeper.com",
            "mgid.com",
            "adspyglass.com",
            "springserve.com",
            "spotxchange.com",
            "spotx.tv",
            "criteo.com",
            "pubmatic.com",
            "adnxs.com",
            "adsrvr.org",
            "rubiconproject.com",
            "openx.net",
            "smartadserver.com",
            "revcontent.com",
            "a-ads.com",
            "deloplen.com",
            "dolohen.com",
            "wpadmngr.com",
            "libtl.com",
            "kaprila.com",
            "o333o.com",
            "xlirdr.com",
            "cpx.to",
            "plugrush.com",
            "voluumtrk.com",
            "redirectvoluum.com",
            "vidazoo.com",
            "vdo.ai",
            "aniview.com",
            "connatix.com",
            "primis.tech",
            "teads.tv",
            "stickyadstv.com",
            "lkqd.net",
            "moatads.com",
            "doubleverify.com",
            "adsafeprotected.com",
            "integralads.com",
            "stripchat.com",
            "chaturbate.com",
            "bongacams.com",
            "livejasmin.com",
            "faphouse.com",
            "1xbet.com",
            "1win.pro",
            "melbet.com",
            "mostbet.com",
            "bet365.com",
            "betwinner.com",
            "stake.com",
            "roobet.com",
            "bc.game",
            "pin-up.bet",
            "lospollos.com",
            "linkvertise.com"
        )

        // Third-party ad subdomain prefixes (never applied to whitelisted app/media/auth hosts)
        private val AD_HOST_PREFIXES = listOf(
            "ad.",
            "ads.",
            "adserver.",
            "adservice.",
            "pop.",
            "pops.",
            "popup.",
            "popunder.",
            "vast.",
            "vpaid.",
            "banner.",
            "banners.",
            "click.",
            "clk.",
            "track.",
            "tracker.",
            "promo.",
            "syndication.",
            "exosrv.",
            "realsrv.",
            "magsrv.",
            "pemsrv.",
            "oclasrv.",
            "onclasrv.",
            "bet.",
            "casino."
        )

        // URL path fragments used by fake-CAPTCHA QR scams, fake-VPN modals & VAST/popunder scripts
        private val BLOCKED_URL_FRAGMENTS = listOf(
            "popunder",
            "/pop.js",
            "/pops/",
            "/ads/",
            "/adserver",
            "vast.xml",
            "/vast.xml",
            "/vast/",
            "/vast?",
            "/vmap",
            "vmap.xml",
            "/vpaid",
            "ima3.js",
            "preroll",
            "midroll",
            "ad_tag",
            "adtag",
            "adunit",
            "adframe",
            "adslot",
            "pagead/",
            "fakevpn",
            "install-vpn",
            "antiadblock",
            "blockadblock",
            "fuckadblock",
            "disable-devtool",
            "devtools-detector",
            "not-a-robot",
            "notarobot",
            "verify-human",
            "human-verify",
            "humanverify",
            "qr-verify",
            "qrcode-verify",
            "doubleclick",
            "adclick",
            "adnetwork",
            "clk.tradedoubler",
            "betting",
            "casino",
            "gambling",
            "sportsbook",
            "1xbet",
            "mostbet"
        )

        private val VAST_URL_FRAGMENTS = listOf(
            "vast.xml",
            "/vast.xml",
            "/vast/",
            "/vast?",
            "/vmap",
            "vmap.xml",
            "/vpaid",
            "preroll",
            "midroll",
            "adtag",
            "ad_tag"
        )

        private val SAFE_MEDIA_EXTENSIONS = listOf(
            ".m3u8", ".m3u", ".ts", ".mp4", ".webm", ".vtt", ".srt", ".key", ".mpd", ".m4s", ".aac", ".m4a"
        )

        // Core first-party, player library & metadata hosts that MUST NEVER be blocked by any ad list
        private val SAFE_WHITELIST_HOSTS = listOf(
            "run.app",
            "localhost",
            "127.0.0.1",
            "accounts.google.com",
            "accounts.youtube.com",
            "apis.google.com",
            "firebaseapp.com",
            "web.app",
            "firebaseio.com",
            "firestore.googleapis.com",
            "identitytoolkit.googleapis.com",
            "securetoken.googleapis.com",
            "googleusercontent.com",
            "gstatic.com",
            "googleapis.com",
            "firebase.google.com",
            "google.com",
            "g.co",
            "imdb.com",
            "media-amazon.com",
            "metahub.space",
            "strem.io",
            "stremio.com",
            "themoviedb.org",
            "tmdb.org",
            "wikipedia.org",
            "wikimedia.org",
            "youtube.com",
            "youtube-nocookie.com",
            "ytimg.com",
            "googlevideo.com",
            "opensubtitles.org",
            "opensubtitles.com",
            "jikan.moe",
            "myanimelist.net",
            "anilist.co",
            "github.com",
            "githubusercontent.com",
            "cdnjs.cloudflare.com",
            "cdn.jsdelivr.net",
            "unpkg.com",
            "jwpcdn.com",
            "jwpsrv.com",
            "vidsrc.sh",
            "vidsrc2.ru",
            "vidsrc.ir",
            "vidsrc.icu",
            "vidsrc.cc",
            "vidsrc.xyz",
            "vidsrc.to",
            "vidsrc.me",
            "vidsrc.in",
            "vidsrc.pm",
            "vidsrc.net",
            "vidsrc.pro",
            "vidsrc.vip",
            "vidsrc.nl",
            "vidsrc.dev",
            "vidsrc.stream",
            "vidsrcto.com",
            "vidsrc-embed.ru",
            "vidsrc-embed.su",
            "cloudnestra.com",
            "2embed.cc",
            "autoembed.cc",
            "embed.su",
            "vidlink.pro",
            "multiembed.mov",
            "superembed.stream",
            "moviesapi.club",
            "vk.com",
            "vkvideo.ru",
            "vk.ru",
            "vk-cdn.net",
            "vkuservideo.net",
            "vkuservideo.com",
            "userapi.com",
            "mycdn.me",
            "pandrama.com",
            "pandrama.tv",
            "ok.ru",
            "odnoklassniki.ru"
        )

        // Trusted Google Auth / Firebase / Trakt popup domains allowed inside OAuth overlay (Android Mobile)
        private val AUTH_POPUP_HOSTS = listOf(
            "accounts.google.com",
            "accounts.youtube.com",
            "apis.google.com",
            "myaccount.google.com",
            "play.google.com",
            "firebaseapp.com",
            "web.app",
            "google.com",
            "googleusercontent.com",
            "gstatic.com",
            "googleapis.com",
            "firebase.google.com",
            "g.co",
            "run.app",
            "trakt.tv",
            "auth.trakt.tv",
            "cloudflare.com",
            "challenges.cloudflare.com",
            "hcaptcha.com",
            "recaptcha.net",
            "appleid.apple.com",
            "id.apple.com"
        )

        // Clean modern Chrome Mobile UA (matches Blink WebView engine without "; wv)" token)
        private const val GOOGLE_AUTH_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Screen wake-lock is dynamically toggled ONLY during active video playback so Android/Fire TV can sleep & turn off the TV on inactivity
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        if (isFireOrAndroidTv) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        }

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
            isClickable = true
            clipChildren = true
            clipToPadding = true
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

        appUpdateManager = AppUpdateManager(this) { payload ->
            val safeJson = payload.toString()
            runOnUiThread {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('cinestream:app-update-status', { detail: $safeJson }));",
                    null
                )
            }
        }

        if (isFireOrAndroidTv) {
            nativeTvPlayer = NativeTvPlayerOverlay(this, object : NativeTvPlayerOverlay.Callbacks {
                override fun onProgressUpdate(currentSeconds: Int, durationSeconds: Int, isPlaying: Boolean) {
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-player-progress', { detail: { currentTime: $currentSeconds, duration: $durationSeconds, playing: ${if (isPlaying) "true" else "false"} } }));",
                            null
                        )
                    }
                }

                override fun onRequestNextServer() {
                    hasLaunchedNativeForCurrentLoad = false
                    nativeBypassedForCurrentLoad = false
                    capturedStreamHost = ""
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-player-next-server'));",
                            null
                        )
                    }
                }

                override fun onSelectEpisode(season: Int, episode: Int) {
                    hasLaunchedNativeForCurrentLoad = false
                    nativeBypassedForCurrentLoad = false
                    capturedStreamHost = ""
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-player-select-episode', { detail: { season: $season, episode: $episode } }));",
                            null
                        )
                    }
                }

                override fun onSelectSimilarMovie(imdbId: String) {
                    hasLaunchedNativeForCurrentLoad = false
                    nativeBypassedForCurrentLoad = false
                    capturedStreamHost = ""
                    val safeId = imdbId.replace("'", "").replace("\"", "").trim()
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-player-play-similar', { detail: { imdbId: '$safeId' } }));",
                            null
                        )
                    }
                }

                override fun onRequestClosePlayer(finalSeconds: Int, durationSeconds: Int) {
                    hasLaunchedNativeForCurrentLoad = false
                    nativeBypassedForCurrentLoad = false
                    capturedStreamHost = ""
                    isTvPlayerOpen = false
                    setScreenWakeLock(false)
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-player-closed', { detail: { currentTime: $finalSeconds, duration: $durationSeconds } }));",
                            null
                        )
                    }
                }

                override fun onPlaybackWakeLockChanged(keepScreenOn: Boolean) {
                    setScreenWakeLock(keepScreenOn)
                }

                override fun onFallbackToWebView(reason: String) {
                    nativeBypassedForCurrentLoad = true
                    hasLaunchedNativeForCurrentLoad = false
                    capturedStreamHost = ""
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-player-fallback'));",
                            null
                        )
                        Toast.makeText(
                            this@MainActivity,
                            "Usando modo reproductor web...",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }

                override fun onSelectSubtitleOption(optionId: String) {
                    val quotedId = JSONObject.quote(optionId)
                    runOnUiThread {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('cinestream:native-select-subtitle', { detail: { id: $quotedId } }));",
                            null
                        )
                    }
                }
            })
            rootContainer.addView(nativeTvPlayer!!.container)
        }

        rootContainer.addView(fullscreenContainer)
        if (!isFireOrAndroidTv) {
            val fsSubtitle = buildMobileFullscreenSubtitleView()
            mobileFsSubtitleView = fsSubtitle
            rootContainer.addView(fsSubtitle)

            val fsOverlay = buildMobileFullscreenPromptOverlay()
            mobileFsOverlayCard = fsOverlay
            rootContainer.addView(fsOverlay)

            val fsZoomBtn = buildMobileFullscreenZoomButton()
            mobileFsZoomBtn = fsZoomBtn
            rootContainer.addView(fsZoomBtn)
        }
        setContentView(rootContainer)

        // Keep dark obsidian system bars with crisp light icons on Android 10-15+
        val insetsController = WindowInsetsControllerCompat(window, rootContainer)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        // Strictly constrain WebView & Auth overlay between status bar (top) and navigation bar / keyboard (bottom)
        // so Samsung/Android < O ||| buttons NEVER overlap La App's bottom navigation tabs —
        // while allowing true edge-to-edge full-screen when isWebLandscapeFullscreen is active!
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
                    val targetLeft = if (targetView === webView && isWebLandscapeFullscreen) 0 else bars.left
                    val targetTop = if (targetView === webView && isWebLandscapeFullscreen) 0 else bars.top
                    val targetRight = if (targetView === webView && isWebLandscapeFullscreen) 0 else bars.right
                    val targetBottom = if (targetView === webView && isWebLandscapeFullscreen) 0 else bars.bottom
                    if (lp.leftMargin != targetLeft || lp.topMargin != targetTop ||
                        lp.rightMargin != targetRight || lp.bottomMargin != targetBottom
                    ) {
                        lp.setMargins(targetLeft, targetTop, targetRight, targetBottom)
                        targetView.layoutParams = lp
                    }
                }
                WindowInsetsCompat.CONSUMED
            }
            rootContainer.post { ViewCompat.requestApplyInsets(rootContainer) }
        }

        initAdBlockEngine()
        configureWebView(webView)
        setupBackNavigation()

        if (isFireOrAndroidTv) {
            enterImmersiveMode()
        }

        webView.loadUrl(getConfiguredServerUrl())
    }

    private fun initAdBlockEngine() {
        dynamicBlockedHosts.addAll(BUILTIN_BLOCKED_AD_HOSTS)
        blocklistExecutor.execute {
            val cacheFile = File(filesDir, OISD_CACHE_FILE)
            if (cacheFile.exists() && cacheFile.length() > 1024L) {
                try {
                    cacheFile.bufferedReader().useLines { lines ->
                        lines.forEach { line ->
                            val clean = line.trim().lowercase()
                            if (clean.isNotEmpty() && !clean.startsWith("#") && clean.contains(".")) {
                                dynamicBlockedHosts.add(clean)
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }

            val isStale = !cacheFile.exists() ||
                cacheFile.length() < 1024L ||
                (System.currentTimeMillis() - cacheFile.lastModified() > OISD_REFRESH_INTERVAL_MS)

            if (isStale) {
                val downloaded = HashSet<String>(70000)
                downloaded.addAll(BUILTIN_BLOCKED_AD_HOSTS)
                for (listUrl in LIVE_BLOCKLIST_URLS) {
                    var conn: HttpURLConnection? = null
                    try {
                        conn = (URL(listUrl).openConnection() as HttpURLConnection).apply {
                            connectTimeout = 8000
                            readTimeout = 15000
                            requestMethod = "GET"
                            setRequestProperty("User-Agent", GOOGLE_AUTH_USER_AGENT)
                        }
                        if (conn.responseCode in 200..299) {
                            BufferedReader(InputStreamReader(conn.inputStream)).useLines { lines ->
                                lines.forEach { raw ->
                                    val trimmed = raw.trim().lowercase()
                                    if (trimmed.isNotEmpty() && !trimmed.startsWith("#")) {
                                        val token = trimmed
                                            .substringAfterLast(' ')
                                            .substringAfterLast('\t')
                                            .removePrefix("*.")
                                            .removePrefix(".")
                                        if (token.contains(".") && !token.contains("/") && !token.startsWith("0.0.0.0") && !token.startsWith("127.0.0.1")) {
                                            downloaded.add(token)
                                        }
                                    }
                                }
                            }
                        }
                    } catch (_: Exception) {
                    } finally {
                        conn?.disconnect()
                    }
                }
                if (downloaded.size > 1000) {
                    dynamicBlockedHosts.addAll(downloaded)
                    try {
                        cacheFile.bufferedWriter().use { writer ->
                            downloaded.forEach { domain ->
                                writer.write(domain)
                                writer.newLine()
                            }
                        }
                    } catch (_: Exception) {
                    }
                }
            }
        }
    }

    private fun isWhitelistedHost(host: String): Boolean {
        val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
        if (baseHost.isNotEmpty() && (host == baseHost || host.endsWith(".$baseHost"))) {
            return true
        }
        return SAFE_WHITELIST_HOSTS.any { host == it || host.endsWith(".$it") } ||
            dynamicTrustedEmbedHosts.any { host == it || host.endsWith(".$it") }
    }

    private fun isBlockedAdHost(host: String): Boolean {
        if (host.isEmpty() || isWhitelistedHost(host)) return false
        if (AD_HOST_PREFIXES.any { host.startsWith(it) }) return true
        var candidate = host
        while (true) {
            if (dynamicBlockedHosts.contains(candidate)) return true
            val dot = candidate.indexOf('.')
            if (dot < 0 || dot == candidate.length - 1) return false
            candidate = candidate.substring(dot + 1)
        }
    }

    private val scriptTagRegex = Regex(
        "<script\\b([^>]*)>([\\s\\S]*?)</script>",
        setOf(RegexOption.IGNORE_CASE)
    )

    private val headTagRegex = Regex(
        "<head[^>]*>",
        setOf(RegexOption.IGNORE_CASE)
    )

    private fun buildEmbedShieldSnippet(): String {
        val isTvJs = if (isFireOrAndroidTv) "true" else "false"
        return """
        <style id="cs-tv-fix">
        html,body{width:100%!important;height:100%!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#000!important;}
        video{width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;transform:none!important;-webkit-transform:none!important;filter:none!important;-webkit-filter:none!important;}
        </style>
        <script>
        (function(){
          var IS_TV = $isTvJs;
          try{ window.open = function(){ return null; }; }catch(e){}

          // On Fire TV, capture loaded WebVTT/SRT subtitles from El Sitio and relay to Native ExoPlayer
          if(IS_TV && typeof window.fetch === 'function'){
            try{
              var origFetch = window.fetch.bind(window);
              var emitVtt = function(txt){
                if(!txt || typeof txt !== 'string') return;
                if(txt.indexOf('WEBVTT') !== -1 || /\d{2}:\d{2}[.,]\d{3}\s*-->\s*\d{2}:\d{2}/.test(txt)){
                  try{ window.top.postMessage({ type: 'CS_NATIVE_VTT', vtt: txt }, '*'); }catch(e){}
                }
              };
              window.fetch = function(input, init){
                var reqUrl = '';
                try{ reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : ''); }catch(e){}
                var p = origFetch(input, init);
                var lower = String(reqUrl || '').toLowerCase();
                if(lower.indexOf('cache.php') !== -1 || lower.indexOf('.vtt') !== -1 || lower.indexOf('.srt') !== -1 || lower.indexOf('wyzie') !== -1 || lower.indexOf('sub') !== -1){
                  p.then(function(resp){
                    try{
                      if(!resp || !resp.ok) return;
                      resp.clone().text().then(function(body){
                        if(!body) return;
                        if(body.trim().charAt(0) === '{'){
                          try{
                            var j = JSON.parse(body);
                            if(typeof j.vtt === 'string') emitVtt(j.vtt);
                            else if(typeof j.content === 'string') emitVtt(j.content);
                            else if(typeof j.subtitle === 'string') emitVtt(j.subtitle);
                          }catch(e){}
                        } else {
                          emitVtt(body);
                        }
                      }).catch(function(){});
                    }catch(e){}
                  }).catch(function(){});
                }
                return p;
              };
            }catch(e){}
          }

          function isWhiteBg(bg){
            if(!bg) return false;
            var s = bg.replace(/\s+/g,'').toLowerCase();
            return s.indexOf('rgb(255,255,255)') !== -1 || s.indexOf('rgba(255,255,255,1)') !== -1 || s.indexOf('rgb(24') !== -1 || s.indexOf('rgb(25') !== -1;
          }

          function purgeScamQr(root){
            try{
              var nodes = (root || document).querySelectorAll('div,section,aside,iframe,a');
              var vw = window.innerWidth || 960;
              var vh = window.innerHeight || 540;
              for(var i=0;i<nodes.length;i++){
                var el = nodes[i];
                if(!el || !el.parentNode) continue;
                if(el.id === 'tsGate' || el.id === 'tsWidget' || el.id === 'player' || el.id === 'player_iframe' || el.id === 'player_frame' || el.id === 'vs-bar' || el.id === 'vs-load') continue;
                if(el.querySelector && el.querySelector('video, #player_iframe, #player_frame, #tsWidget')) continue;
                var txt = (el.textContent || '').toLowerCase();
                if(txt.indexOf('not a robot') !== -1 || txt.indexOf('confirm you') !== -1 || txt.indexOf('verify you are human') !== -1 || txt.indexOf('scan qr') !== -1 || txt.indexOf('scan the qr') !== -1){
                  el.remove();
                  continue;
                }
                var cs = window.getComputedStyle(el);
                var z = parseInt(cs.zIndex || '0', 10) || 0;
                if(el.tagName === 'IFRAME'){
                  var s = (el.getAttribute('src') || '').toLowerCase();
                  if((s === '' || s === 'about:blank') && z > 100000){
                    el.remove();
                    continue;
                  }
                }
                if((cs.position === 'fixed' || cs.position === 'absolute') && z >= 999){
                  var r = el.getBoundingClientRect();
                  if(r.width > vw * 0.45 && r.height > vh * 0.45 && isWhiteBg(cs.backgroundColor)){
                    el.remove();
                    continue;
                  }
                }
              }
            }catch(e){}
          }

          // Auto-hide El Sitio's own JW controls bar (.show-ui) on Fire TV once video is playing so it never stays stuck on screen
          var lastPointerAt = 0;
          if(IS_TV){
            var markTouch = function(){ lastPointerAt = Date.now(); };
            document.addEventListener('pointerdown', markTouch, true);
            document.addEventListener('touchstart', markTouch, true);
            setInterval(function(){
              try{
                var v = document.getElementById('video') || document.querySelector('video');
                var wrap = document.getElementById('player');
                if(!v || !wrap) return;
                if(!v.paused && !v.ended && v.readyState >= 2){
                  var menuOpen = wrap.querySelector('.jw-menu.open, .jw-menu[style*="display: block"], .jw-menu:not([hidden])');
                  if(!menuOpen && Date.now() - lastPointerAt > 3000){
                    wrap.classList.remove('show-ui');
                    wrap.classList.add('mouse-idle');
                  }
                }
              }catch(e){}
            }, 900);
          }

          // Allow La App's Fire TV HUD to trigger native Android fullscreen or hide El Sitio UI cleanly
          var pendingFsUntil = 0;
          function tryEnterFs(){
            var target = document.getElementById('player') || document.getElementById('video') || document.querySelector('video');
            if(!target) return false;
            try{
              if(document.fullscreenElement || document.webkitFullscreenElement) return true;
              if(target.requestFullscreen){
                var p = target.requestFullscreen();
                if(p && p.catch) p.catch(function(){});
              } else if(target.webkitRequestFullscreen){
                target.webkitRequestFullscreen();
              }
            }catch(e){}
            return true;
          }
          document.addEventListener('click', function(ev){
            if(pendingFsUntil > Date.now() && !document.fullscreenElement && !document.webkitFullscreenElement){
              pendingFsUntil = 0;
              try{ ev.stopImmediatePropagation(); ev.stopPropagation(); ev.preventDefault(); }catch(e){}
              tryEnterFs();
            }
          }, true);
          window.addEventListener('message', function(ev){
            try{
              var d = ev && ev.data;
              if(!d || typeof d !== 'object') return;
              if(d.action === 'cs_hide_ui'){
                var w = document.getElementById('player');
                if(w){ w.classList.remove('show-ui'); w.classList.add('mouse-idle'); }
                var frames = document.querySelectorAll('iframe');
                for(var i=0;i<frames.length;i++){
                  try{ frames[i].contentWindow.postMessage(d, '*'); }catch(e){}
                }
              } else if(d.action === 'cs_pause_webview_video'){
                window.__csNativeMuted = true;
                var vPause = document.getElementById('video') || document.querySelector('video');
                if(vPause){
                  try{ vPause.muted = true; vPause.volume = 0; vPause.preload = 'none'; vPause.pause(); }catch(e){}
                  if(!vPause.__csMuteBound){
                    vPause.__csMuteBound = true;
                    vPause.addEventListener('play', function(){
                      if(window.__csNativeMuted){
                        try{ vPause.muted = true; vPause.volume = 0; vPause.pause(); }catch(e){}
                      }
                    }, true);
                  }
                }
                var pFrames = document.querySelectorAll('iframe');
                for(var k=0;k<pFrames.length;k++){
                  try{ pFrames[k].contentWindow.postMessage(d, '*'); }catch(e){}
                }
              } else if(d.action === 'cs_resume_webview_video'){
                window.__csNativeMuted = false;
                var vRes = document.getElementById('video') || document.querySelector('video');
                if(vRes){
                  try{ vRes.muted = false; vRes.volume = 1; vRes.play(); }catch(e){}
                }
                var rFrames = document.querySelectorAll('iframe');
                for(var m=0;m<rFrames.length;m++){
                  try{ rFrames[m].contentWindow.postMessage(d, '*'); }catch(e){}
                }
              } else if(d.action === 'cs_native_fs'){
                if(tryEnterFs()){
                  pendingFsUntil = Date.now() + 1800;
                } else {
                  var fsFrames = document.querySelectorAll('iframe');
                  for(var j=0;j<fsFrames.length;j++){
                    try{ fsFrames[j].contentWindow.postMessage(d, '*'); }catch(e){}
                  }
                }
              }
            }catch(e){}
          });

          var qrTimer = null;
          var isVideoActivelyPlaying = function(){
            try{
              var v = document.getElementById('video') || document.querySelector('video');
              return Boolean(v && !v.paused && !v.ended && v.readyState >= 2);
            }catch(e){ return false; }
          };
          var scheduleQrPurge = function(){
            if(qrTimer || isVideoActivelyPlaying()) return;
            qrTimer = setTimeout(function(){
              qrTimer = null;
              if(!isVideoActivelyPlaying()) purgeScamQr(document);
            }, 350);
          };
          var obs = new MutationObserver(scheduleQrPurge);
          var startObs = function(){
            if(document.documentElement){
              obs.observe(document.documentElement, { childList: true, subtree: true });
              purgeScamQr(document);
            }
          };
          if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObs);
          else startObs();
          setInterval(function(){
            if(!isVideoActivelyPlaying()) purgeScamQr(document);
          }, 2500);
        })();
        </script>
        """.trimIndent()
    }

    private fun getHeaderIgnoreCase(headers: Map<String, String>?, name: String): String {
        if (headers == null) return ""
        headers[name]?.let { return it }
        for ((k, v) in headers) {
            if (k.equals(name, ignoreCase = true)) return v
        }
        return ""
    }

    private fun isStaticNonHtmlPath(pathLower: String): Boolean {
        val exts = listOf(
            ".js", ".mjs", ".css", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico",
            ".woff", ".woff2", ".ttf", ".otf", ".json", ".xml", ".txt", ".map", ".vtt", ".srt",
            ".m3u8", ".mpd", ".ts", ".mp4", ".webm", ".m4s", ".aac", ".mp3", ".wasm"
        )
        if (exts.any { pathLower.endsWith(it) }) return true
        if (pathLower.endsWith("/vs_src.php") || pathLower.endsWith("/api.php") || pathLower.endsWith("/ad_beacon.php")) {
            return true
        }
        return false
    }

    private fun scrubEmbedHtmlIfNeeded(
        uri: Uri,
        request: WebResourceRequest,
        host: String,
        pathLower: String,
        fetchDest: String,
        acceptHeader: String
    ): WebResourceResponse? {
        if (!request.method.equals("GET", ignoreCase = true)) return null
        if (isStaticNonHtmlPath(pathLower)) return null
        // Older Fire OS WebView often omits Sec-Fetch-Dest or sends lowercase keys; allow when empty + HTML accept
        if (fetchDest.isNotEmpty() && fetchDest != "iframe" && fetchDest != "document") return null
        if (
            fetchDest.isEmpty() &&
            acceptHeader.isNotEmpty() &&
            !acceptHeader.contains("text/html") &&
            !acceptHeader.contains("*/*")
        ) {
            return null
        }
        // Never touch YouTube, Cloudflare Turnstile, or auth/API hosts
        if (
            host.contains("youtube") ||
            host.contains("youtu.be") ||
            host.contains("cloudflare") ||
            host.contains("google") ||
            host.contains("firebase") ||
            host.startsWith("data.")
        ) {
            return null
        }
        val looksLikeEmbed = pathLower.contains("/embed/") ||
            host.contains("vidsrc") ||
            host.contains("vsrc.") ||
            host.contains("cloudnestra") ||
            host.contains("2embed") ||
            host.contains("autoembed") ||
            host.contains("multiembed") ||
            host.contains("superembed") ||
            host.contains("vidlink") ||
            dynamicTrustedEmbedHosts.any { host == it || host.endsWith(".$it") }
        if (!looksLikeEmbed) return null

        var conn: HttpURLConnection? = null
        return try {
            val urlStr = uri.toString()
            val connection = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 8000
                readTimeout = 10000
                requestMethod = "GET"
                setRequestProperty("Accept-Encoding", "identity")
                val accept = getHeaderIgnoreCase(request.requestHeaders, "Accept")
                setRequestProperty(
                    "Accept",
                    if (accept.isNotEmpty()) accept
                    else "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
                )
                request.requestHeaders?.forEach { (k, v) ->
                    val kl = k.lowercase()
                    if (kl == "referer" || kl == "user-agent" || kl == "accept-language" || kl == "origin") {
                        setRequestProperty(k, v)
                    }
                }
                val cookies = CookieManager.getInstance().getCookie(urlStr)
                if (!cookies.isNullOrBlank()) {
                    setRequestProperty("Cookie", cookies)
                }
            }
            conn = connection
            val code = connection.responseCode
            val contentType = connection.contentType?.lowercase() ?: ""
            if (code !in 200..299 || !contentType.contains("text/html")) {
                return null
            }
            connection.headerFields?.forEach { (headerKey, values) ->
                if (headerKey.equals("Set-Cookie", ignoreCase = true)) {
                    values?.forEach { cookieVal ->
                        if (!cookieVal.isNullOrBlank()) {
                            CookieManager.getInstance().setCookie(urlStr, cookieVal)
                        }
                    }
                }
            }
            val rawHtml = connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            if (rawHtml.length < 100 || rawHtml.length > 1_500_000) return null

            val cleanedHtml = scriptTagRegex.replace(rawHtml) { match ->
                val attrsLower = match.groupValues[1].lowercase()
                val body = match.groupValues[2]
                val bodyLower = body.lowercase()
                val isExternalAdScript = attrsLower.contains("src=") && (
                    attrsLower.contains("adcheck") ||
                        attrsLower.contains("disable-devtool") ||
                        attrsLower.contains("histats") ||
                        attrsLower.contains("aclib") ||
                        attrsLower.contains("acscdn") ||
                        attrsLower.contains("popads") ||
                        attrsLower.contains("popcash") ||
                        attrsLower.contains("monetag") ||
                        attrsLower.contains("adsterra")
                    )
                val isInlineAdOrDgaScript =
                    bodyLower.contains("ad_slot") ||
                        bodyLower.contains("bcefghijklmnopqrtuvwxyz") ||
                        (bodyLower.contains("unloaded_at") && bodyLower.contains("shown_at")) ||
                        bodyLower.contains("aclib") ||
                        bodyLower.contains("acscdn.com") ||
                        bodyLower.contains("runpop(") ||
                        bodyLower.contains("histats") ||
                        bodyLower.contains("disabledevtool") ||
                        bodyLower.contains("confirm you're not a robot") ||
                        (attrsLower.contains("application/javascript") && !attrsLower.contains("src=") && body.length > 25000)
                if (isExternalAdScript || isInlineAdOrDgaScript) "" else match.value
            }

            val snippet = buildEmbedShieldSnippet()
            val headMatch = headTagRegex.find(cleanedHtml)
            val finalHtml = if (headMatch != null) {
                val insertAt = headMatch.range.last + 1
                cleanedHtml.substring(0, insertAt) + snippet + cleanedHtml.substring(insertAt)
            } else {
                "$snippet$cleanedHtml"
            }

            WebResourceResponse(
                "text/html",
                "utf-8",
                200,
                "OK",
                mapOf("Cache-Control" to "no-store"),
                ByteArrayInputStream(finalHtml.toByteArray(Charsets.UTF_8))
            )
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(target: WebView) {
        val settings = target.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        // Keep setSupportMultipleWindows(true) so target="_blank" ad clicks go to onCreateWindow (which returns false
        // on Fire TV / while player is open) and get discarded cleanly without hijacking the video iframe!
        settings.javaScriptCanOpenWindowsAutomatically = !isFireOrAndroidTv
        settings.setSupportMultipleWindows(true)
        settings.loadWithOverviewMode = !isFireOrAndroidTv
        settings.useWideViewPort = true
        settings.textZoom = 100
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW

        // Always derive User-Agent from the device's OWN native Android WebView UA (removing only "; wv)" and "Version/4.0 ").
        // Spoofing Desktop Linux Chrome 131 on Fire TV breaks Fire OS hardware video decoding (black video with audio/subtitles).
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
                val req = request ?: return null
                val uri = req.url ?: return null
                val host = uri.host?.lowercase() ?: return null
                val fullUrl = uri.toString().lowercase()
                val pathLower = uri.path?.lowercase() ?: ""
                val fetchDest = getHeaderIgnoreCase(req.requestHeaders, "Sec-Fetch-Dest").lowercase()
                val acceptHeader = getHeaderIgnoreCase(req.requestHeaders, "Accept").lowercase()

                // FIRE TV NATIVE EXOPLAYER INTERCEPTOR:
                // Capture the first live HLS playlist (.m3u8 or static /pl/ master) from El Sitio and hand it off
                // directly to NativeTvPlayerOverlay (Media3 ExoPlayer hardware SurfaceView) — eliminating Fire OS
                // WebView's black-video and half-screen cropping bugs completely!
                if (isFireOrAndroidTv && isTvPlayerOpen) {
                    val isSubtitleOrMeta = pathLower.endsWith(".vtt") ||
                        pathLower.endsWith(".srt") ||
                        pathLower.endsWith(".ass") ||
                        pathLower.endsWith(".ssa") ||
                        pathLower.contains("cache.php") ||
                        pathLower.contains("/subtitles/") ||
                        pathLower.contains("/subs/") ||
                        fullUrl.contains("subtitle=") ||
                        pathLower.contains("thumbnail")
                    val streamHostParts = capturedStreamHost.lowercase().split(".")
                    val streamRootDomain = if (streamHostParts.size >= 2) {
                        "${streamHostParts[streamHostParts.size - 2]}.${streamHostParts.last()}"
                    } else {
                        capturedStreamHost.lowercase()
                    }
                    val hostMatchesStreamCdn = capturedStreamHost.isNotEmpty() && (
                        host.equals(capturedStreamHost, ignoreCase = true) ||
                            (streamRootDomain.isNotEmpty() && host.endsWith(".$streamRootDomain"))
                    )
                    if (
                        !isSubtitleOrMeta &&
                        nativeTvPlayer?.isVisible == true &&
                        hostMatchesStreamCdn &&
                        fetchDest != "document" &&
                        fetchDest != "iframe" &&
                        fetchDest != "script" &&
                        fetchDest != "style" &&
                        (pathLower.endsWith(".ts") ||
                            pathLower.endsWith(".m4s") ||
                            pathLower.endsWith(".aac") ||
                            pathLower.endsWith(".m3u8") ||
                            pathLower.contains("/seg") ||
                            pathLower.contains("/chunk") ||
                            pathLower.contains("/hls/") ||
                            pathLower.contains("/pl/") ||
                            pathLower.contains("/pla/") ||
                            pathLower.contains("/plp/") ||
                            pathLower.contains("/pls/") ||
                            pathLower.contains("/plc/") ||
                            pathLower.contains("/plac/") ||
                            pathLower.contains("/pli/") ||
                            pathLower.contains("/plai/") ||
                            pathLower.contains("/staticp/") ||
                            pathLower.contains("/sa/"))
                    ) {
                        // Silence redundant WebView CDN downloads while Native ExoPlayer owns the stream
                        return WebResourceResponse(
                            "application/octet-stream",
                            "utf-8",
                            204,
                            "Native ExoPlayer Active",
                            mapOf("Access-Control-Allow-Origin" to "*"),
                            ByteArrayInputStream(ByteArray(0))
                        )
                    }

                    val looksLikeDirectMp4 = !isSubtitleOrMeta &&
                        (pathLower.endsWith(".mp4") || (fetchDest == "video" && !pathLower.endsWith(".webm"))) &&
                        !pathLower.contains("preview") &&
                        !pathLower.contains("trailer") &&
                        !pathLower.contains("intro") &&
                        !isBlockedAdHost(host)

                    val looksLikeHlsPlaylist = !isSubtitleOrMeta &&
                        (fullUrl.contains(".m3u8") ||
                            acceptHeader.contains("mpegurl") ||
                            staticPlaylistPathRegex.matches(pathLower) ||
                            looksLikeDirectMp4) &&
                        !pathLower.endsWith(".ts") &&
                        !pathLower.endsWith(".m4s") &&
                        !pathLower.endsWith(".js") &&
                        !pathLower.endsWith(".css") &&
                        !pathLower.endsWith(".png") &&
                        !pathLower.endsWith(".jpg") &&
                        fetchDest != "document" &&
                        fetchDest != "iframe" &&
                        fetchDest != "script" &&
                        fetchDest != "style" &&
                        fetchDest != "image"

                    if (looksLikeHlsPlaylist && !hasLaunchedNativeForCurrentLoad && !nativeBypassedForCurrentLoad) {
                        hasLaunchedNativeForCurrentLoad = true
                        capturedStreamHost = host
                        val streamUrl = uri.toString()
                        val referer = getHeaderIgnoreCase(req.requestHeaders, "Referer")
                        val origin = getHeaderIgnoreCase(req.requestHeaders, "Origin")
                        val reqUa = getHeaderIgnoreCase(req.requestHeaders, "User-Agent")
                        val cookie = CookieManager.getInstance().getCookie(streamUrl) ?: ""
                        val castTok = uri.getQueryParameter("cast_token") ?: ""
                        val stdTok = uri.getQueryParameter("token") ?: ""
                        val tokenName = if (castTok.isNotEmpty()) "cast_token" else "token"
                        val tokenValue = castTok.ifEmpty { stdTok }
                        val streamOrigin = "${uri.scheme ?: "https"}://${uri.authority ?: host}"

                        runOnUiThread {
                            if (!isTvPlayerOpen) return@runOnUiThread
                            webView.evaluateJavascript(
                                "window.dispatchEvent(new CustomEvent('cinestream:native-player-started'));",
                                null
                            )
                            nativeTvPlayer?.setMetadata(pendingNativeTitle)
                            nativeTvPlayer?.playStream(
                                streamUrl = streamUrl,
                                referer = referer,
                                origin = origin,
                                userAgent = reqUa.ifEmpty { webView.settings.userAgentString },
                                cookie = cookie,
                                tokenName = tokenName,
                                tokenValue = tokenValue,
                                streamOrigin = streamOrigin,
                                startPositionSeconds = pendingNativeStartSeconds
                            )
                        }
                    }
                }

                // Never interfere with actual video/audio/subtitle streams or HLS/DASH chunks (even with disguised extensions)
                if (
                    fetchDest == "video" ||
                    fetchDest == "audio" ||
                    fetchDest == "track" ||
                    acceptHeader.contains("video/") ||
                    acceptHeader.contains("audio/") ||
                    acceptHeader.contains("mpegurl") ||
                    SAFE_MEDIA_EXTENSIONS.any { pathLower.endsWith(it) } ||
                    fullUrl.contains(".m3u8") ||
                    fullUrl.contains(".mpd") ||
                    pathLower.contains("/hls/") ||
                    pathLower.contains("/pl/") ||
                    pathLower.contains("/pla/") ||
                    pathLower.contains("/plp/") ||
                    pathLower.contains("/pls/") ||
                    pathLower.contains("/plc/") ||
                    pathLower.contains("/plac/") ||
                    pathLower.contains("/pli/") ||
                    pathLower.contains("/plai/") ||
                    pathLower.contains("/staticp/") ||
                    pathLower.contains("/sa/") ||
                    pathLower.contains("/seg") ||
                    pathLower.contains("/chunk")
                ) {
                    return super.shouldInterceptRequest(view, request)
                }

                // Never interfere with La App itself or Google/Firebase authentication
                val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                val isAppOrAuth = (baseHost.isNotEmpty() && (host == baseHost || host.endsWith(".$baseHost"))) ||
                    AUTH_POPUP_HOSTS.any { host == it || host.endsWith(".$it") }
                if (isAppOrAuth) {
                    return super.shouldInterceptRequest(view, request)
                }

                val isBlockedHost = isBlockedAdHost(host)
                val isBlockedPattern = BLOCKED_URL_FRAGMENTS.any { fullUrl.contains(it) }

                if (isBlockedHost || isBlockedPattern) {
                    // VAST/VMAP pre-roll requests get a valid empty VAST XML so the video starts instantly instead of stalling
                    if (VAST_URL_FRAGMENTS.any { fullUrl.contains(it) }) {
                        val emptyVast = "<VAST version=\"3.0\"></VAST>".toByteArray(Charsets.UTF_8)
                        return WebResourceResponse(
                            "application/xml",
                            "utf-8",
                            200,
                            "OK",
                            mapOf("Access-Control-Allow-Origin" to "*"),
                            ByteArrayInputStream(emptyVast)
                        )
                    }
                    // Blocked JS ad/anti-adblock loaders get a harmless 200 OK empty script so players never trigger anti-adblock walls
                    if (pathLower.endsWith(".js") || fetchDest == "script") {
                        val noopJs = "/* blocked */".toByteArray(Charsets.UTF_8)
                        return WebResourceResponse(
                            "application/javascript",
                            "utf-8",
                            200,
                            "OK",
                            mapOf("Access-Control-Allow-Origin" to "*"),
                            ByteArrayInputStream(noopJs)
                        )
                    }
                    return WebResourceResponse(
                        "text/plain",
                        "utf-8",
                        204,
                        "Blocked",
                        emptyMap(),
                        ByteArrayInputStream(ByteArray(0))
                    )
                }

                // Scrub embedded player HTML to remove inline SHA-256 DGA ad loaders, Adcash aclib & Fake-CAPTCHA QR scripts
                val scrubbedResponse = scrubEmbedHtmlIfNeeded(uri, req, host, pathLower, fetchDest, acceptHeader)
                if (scrubbedResponse != null) {
                    return scrubbedResponse
                }

                return super.shouldInterceptRequest(view, req)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                val host = uri.host?.lowercase() ?: ""
                val fullUrl = uri.toString().lowercase()

                // Block non-HTTP ad intent traps (intent://, market://, tel://, tg://)
                if (scheme != "http" && scheme != "https") {
                    return true
                }

                // Lockdown main frame: embedded video iframes may NEVER hijack the main WebView to an external ad domain
                if (request.isForMainFrame) {
                    val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                    val isTrustedMain = host == baseHost ||
                        host == "localhost" ||
                        host == "127.0.0.1" ||
                        AUTH_POPUP_HOSTS.any { host == it || host.endsWith(".$it") }
                    if (!isTrustedMain) {
                        return true
                    }
                }

                // Block known ad/popup/fake-CAPTCHA redirect hosts & patterns in subframes
                if (isBlockedAdHost(host) || BLOCKED_URL_FRAGMENTS.any { fullUrl.contains(it) }) {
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
                        versionCode: ${BuildConfig.VERSION_CODE},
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
                // Keep WebView INVISIBLE (not GONE) on Android mobile/tablet so postMessage progress & React prompts
                // stay live in real time behind the opaque black fullscreen container!
                webView.visibility = if (isFireOrAndroidTv) View.GONE else View.INVISIBLE
                setScreenWakeLock(true)
                if (!isFireOrAndroidTv) {
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    mobileFsZoomMode = 0
                    applyMobileFsZoomMode()
                    mobileFsZoomBtn?.apply {
                        visibility = View.VISIBLE
                        bringToFront()
                    }
                    refreshMobileFsSubtitleVisibility()
                    refreshMobileFsOverlayVisibility()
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
                // Never allow popup windows on Fire TV or while the video player is open
                if (isFireOrAndroidTv || isTvPlayerOpen) {
                    return false
                }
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
                    // Keep false inside auth popup so child OAuth flows (e.g. Trakt -> Sign in with Google)
                    // load seamlessly in the same WebView instead of dropping unhandled child windows!
                    settings.setSupportMultipleWindows(false)
                    settings.useWideViewPort = true
                    settings.loadWithOverviewMode = true
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    settings.userAgentString = GOOGLE_AUTH_USER_AGENT
                }
                val cookieManager = CookieManager.getInstance()
                cookieManager.setAcceptCookie(true)
                cookieManager.setAcceptThirdPartyCookies(popupWebView, true)

                val statusLabel = TextView(this@MainActivity).apply {
                    text = "Conectando..."
                    textSize = 14f
                    setTextColor(Color.WHITE)
                    layoutParams = LinearLayout.LayoutParams(
                        0,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                        1f
                    )
                }

                val cancelBtn = Button(this@MainActivity).apply {
                    text = "Cerrar"
                    setTextColor(Color.parseColor("#090A0F"))
                    setBackgroundColor(Color.parseColor("#F59E0B"))
                    setPadding(28, 12, 28, 12)
                    setOnClickListener {
                        closeAuthPopup()
                        notifyWebViewTraktOAuthDone()
                    }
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
                    if (isBlockedAdHost(host)) return false
                    val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                    return host == baseHost ||
                        host.startsWith("accounts.google.") ||
                        AUTH_POPUP_HOSTS.any { host == it || host.endsWith(".$it") }
                }

                fun isTraktCallbackUrl(rawUrl: String?): Boolean {
                    if (rawUrl.isNullOrBlank()) return false
                    val parsed = Uri.parse(rawUrl)
                    val host = parsed.host?.lowercase() ?: ""
                    val path = parsed.path?.lowercase() ?: ""
                    val baseHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase() ?: ""
                    return host == baseHost && path.startsWith("/auth/callback")
                }

                popupWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        v: WebView?,
                        req: WebResourceRequest?
                    ): Boolean {
                        // Never close or block subframe captcha / Google iframe navigations
                        if (req?.isForMainFrame != true) {
                            return false
                        }
                        val urlStr = req.url?.toString() ?: return false
                        val scheme = req.url?.scheme?.lowercase() ?: ""
                        // Ignore Android passkey/app intents cleanly without closing the active login window
                        if (scheme != "http" && scheme != "https" && scheme != "about") {
                            return true
                        }
                        if (!isAllowedAuthUrl(urlStr)) {
                            // Only auto-close if popup hasn't even appeared yet (blocks accidental ad popups)
                            if (authPopupContainer.visibility != View.VISIBLE) {
                                closeAuthPopup()
                            }
                            return true
                        }
                        if (!urlStr.startsWith("about:")) {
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
                            if (authPopupContainer.visibility != View.VISIBLE) {
                                closeAuthPopup()
                            }
                            return
                        }
                        if (!url.isNullOrBlank() && !url.startsWith("about:")) {
                            authPopupContainer.visibility = View.VISIBLE
                            statusLabel.text = when {
                                isTraktCallbackUrl(url) -> "Completando conexión con Trakt..."
                                url.contains("trakt.tv", ignoreCase = true) -> "Iniciar sesión con Trakt"
                                else -> "Iniciar sesión con Google"
                            }
                        }
                    }

                    override fun onPageFinished(v: WebView?, url: String?) {
                        super.onPageFinished(v, url)
                        CookieManager.getInstance().flush()
                        if (isTraktCallbackUrl(url)) {
                            v?.postDelayed({
                                if (activePopupWebView == v) {
                                    closeAuthPopup()
                                    notifyWebViewTraktOAuthDone()
                                }
                            }, 450L)
                        }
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
                        notifyWebViewTraktOAuthDone()
                    }
                }

                authPopupContainer.removeAllViews()
                authPopupContainer.addView(headerBar)
                authPopupContainer.addView(popupWebView)
                activePopupWebView = popupWebView
                // Keep hidden until onPageStarted/shouldOverrideUrlLoading verifies a trusted Google/Firebase/Trakt auth URL
                authPopupContainer.visibility = View.GONE

                val transport = resultMsg?.obj as? WebView.WebViewTransport
                transport?.webView = popupWebView
                resultMsg?.sendToTarget()
                return true
            }
        }
    }

    private fun notifyWebViewTraktOAuthDone() {
        runOnUiThread {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('cinestream:trakt-oauth-done'));",
                null
            )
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
        mobileFsSubtitleView?.visibility = View.GONE
        mobileFsOverlayCard?.visibility = View.GONE
        mobileFsZoomBtn?.visibility = View.GONE
        mobileFsZoomMode = 0
        customView?.apply {
            scaleX = 1.0f
            scaleY = 1.0f
        }
        fullscreenContainer.removeAllViews()
        fullscreenContainer.visibility = View.GONE
        webView.visibility = View.VISIBLE
        customViewCallback?.onCustomViewHidden()
        customView = null
        customViewCallback = null
        setScreenWakeLock(isWebLandscapeFullscreen)
        if (!isFireOrAndroidTv && !isWebLandscapeFullscreen) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            exitImmersiveMode()
            ViewCompat.requestApplyInsets(rootContainer)
        }
    }

    private fun buildMobileFullscreenZoomButton(): TextView {
        return TextView(this).apply {
            text = "Normal"
            visibility = View.GONE
            alpha = 0.72f
            elevation = dp(13).toFloat()
            setTextColor(Color.parseColor("#FBBF24"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(7), dp(12), dp(7))
            background = GradientDrawable().apply {
                setColor(Color.argb(190, 9, 10, 15))
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.argb(140, 245, 158, 11))
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.END
            ).apply {
                topMargin = dp(14)
                rightMargin = dp(16)
            }
            setOnClickListener {
                mobileFsZoomMode = (mobileFsZoomMode + 1) % 4
                applyMobileFsZoomMode()
            }
        }
    }

    private fun applyMobileFsZoomMode() {
        val target = customView
        val (sx, sy, label) = when (mobileFsZoomMode) {
            1 -> Triple(1.22f, 1.22f, "Zoom")
            2 -> Triple(1.42f, 1.42f, "Llenar")
            3 -> Triple(1.36f, 1.06f, "Estirar")
            else -> Triple(1.0f, 1.0f, "Normal")
        }
        target?.apply {
            scaleX = sx
            scaleY = sy
        }
        mobileFsZoomBtn?.text = label
    }

    private fun setWebLandscapeFullscreen(enabled: Boolean) {
        if (isFireOrAndroidTv) {
            setScreenWakeLock(enabled)
            return
        }
        isWebLandscapeFullscreen = enabled
        if (enabled) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            setScreenWakeLock(true)
            enterImmersiveMode()
            (webView.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
                if (lp.leftMargin != 0 || lp.topMargin != 0 || lp.rightMargin != 0 || lp.bottomMargin != 0) {
                    lp.setMargins(0, 0, 0, 0)
                    webView.layoutParams = lp
                }
            }
        } else {
            if (customView == null) {
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                setScreenWakeLock(false)
                exitImmersiveMode()
            }
        }
        ViewCompat.requestApplyInsets(rootContainer)
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun buildMobileFullscreenPromptOverlay(): LinearLayout {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            isClickable = true
            elevation = dp(12).toFloat()
            setPadding(dp(14), dp(10), dp(14), dp(10))
            background = GradientDrawable().apply {
                setColor(Color.argb(236, 11, 14, 23))
                cornerRadius = dp(14).toFloat()
                setStroke(dp(1), Color.argb(180, 245, 158, 11))
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.END
            ).apply {
                rightMargin = dp(20)
                bottomMargin = dp(76)
            }
        }

        val eyebrow = TextView(this).apply {
            setTextColor(Color.parseColor("#FBBF24"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            visibility = View.GONE
        }
        mobileFsEyebrowView = eyebrow

        val title = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
            maxWidth = dp(260)
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, dp(2), 0, dp(8))
            visibility = View.GONE
        }
        mobileFsTitleView = title

        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val primaryBtn = TextView(this).apply {
            text = "Saltar Intro"
            setTextColor(Color.parseColor("#090A0F"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(14), dp(8), dp(14), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F59E0B"))
                cornerRadius = dp(10).toFloat()
            }
            setOnClickListener { handleMobileFsPrimaryAction() }
        }
        mobileFsActionBtn = primaryBtn

        val dismissBtn = TextView(this).apply {
            text = "✕"
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(11), dp(8), dp(11), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.argb(190, 30, 41, 59))
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.argb(70, 255, 255, 255))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                leftMargin = dp(8)
            }
            setOnClickListener { handleMobileFsDismiss() }
        }
        mobileFsDismissBtn = dismissBtn

        actionsRow.addView(primaryBtn)
        actionsRow.addView(dismissBtn)

        card.addView(eyebrow)
        card.addView(title)
        card.addView(actionsRow)
        return card
    }

    private fun buildMobileFullscreenSubtitleView(): TextView {
        return TextView(this).apply {
            visibility = View.GONE
            isClickable = false
            isFocusable = false
            elevation = dp(11).toFloat()
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                leftMargin = dp(28)
                rightMargin = dp(28)
                bottomMargin = dp(24)
            }
        }.also {
            applyMobileFsSubtitleStyleToView(it)
        }
    }

    private fun applyMobileFsSubtitleStyleToView(view: TextView) {
        val colorHex = when (activeMobileFsSubColor) {
            "yellow" -> "#FDE047"
            "amber" -> "#FBBF24"
            "cyan" -> "#67E8F9"
            "green" -> "#86EFAC"
            else -> "#FFFFFF"
        }
        view.setTextColor(Color.parseColor(colorHex))

        val spSize = when (activeMobileFsSubtitleSize) {
            "normal" -> 15f
            "tv" -> 22f
            else -> 18f
        }
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, spSize)

        view.typeface = when (activeMobileFsSubFont) {
            "serif" -> Typeface.create(Typeface.SERIF, Typeface.BOLD)
            "mono" -> Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            else -> Typeface.DEFAULT_BOLD
        }

        when (activeMobileFsSubEdge) {
            "outline" -> view.setShadowLayer(8f, 0f, 0f, Color.BLACK)
            "none" -> view.setShadowLayer(0f, 0f, 0f, Color.TRANSPARENT)
            else -> view.setShadowLayer(4f, 0f, 2f, Color.BLACK)
        }

        val bgColor = when (activeMobileFsSubBg) {
            "solid" -> Color.argb(245, 0, 0, 0)
            "subtle" -> Color.argb(115, 0, 0, 0)
            "none" -> Color.TRANSPARENT
            else -> Color.argb(215, 0, 0, 0)
        }
        if (activeMobileFsSubBg == "none") {
            view.background = null
            view.setPadding(dp(8), dp(4), dp(8), dp(4))
        } else {
            view.background = GradientDrawable().apply {
                setColor(bgColor)
                cornerRadius = dp(10).toFloat()
            }
            view.setPadding(dp(16), dp(8), dp(16), dp(8))
        }

        val lp = view.layoutParams as? FrameLayout.LayoutParams
        if (lp != null) {
            when (activeMobileFsSubPos) {
                "top" -> {
                    lp.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
                    lp.topMargin = dp(22)
                    lp.bottomMargin = 0
                }
                "raised" -> {
                    lp.gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                    lp.topMargin = 0
                    lp.bottomMargin = dp(68)
                }
                else -> {
                    lp.gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                    lp.topMargin = 0
                    lp.bottomMargin = dp(24)
                }
            }
            view.layoutParams = lp
        }
    }

    private fun refreshMobileFsSubtitleVisibility() {
        val view = mobileFsSubtitleView ?: return
        if (!isFireOrAndroidTv && customView != null && activeMobileFsSubtitleText.isNotBlank()) {
            view.visibility = View.VISIBLE
            view.bringToFront()
            mobileFsOverlayCard?.takeIf { it.visibility == View.VISIBLE }?.bringToFront()
        } else {
            view.visibility = View.GONE
        }
    }

    private fun updateMobileFsSubtitle(text: String, sizeMode: String) {
        if (isFireOrAndroidTv) return
        val cleanText = text.trim()
        activeMobileFsSubtitleText = cleanText
        val cleanSize = sizeMode.trim().lowercase()
        if (cleanSize == "normal" || cleanSize == "large" || cleanSize == "tv") {
            activeMobileFsSubtitleSize = cleanSize
        }
        val view = mobileFsSubtitleView ?: return
        applyMobileFsSubtitleStyleToView(view)
        view.text = cleanText
        refreshMobileFsSubtitleVisibility()
    }

    private fun updateSubtitleStyleFromJson(styleJson: String) {
        val trimmed = styleJson.trim()
        if (trimmed.isEmpty()) return
        try {
            val obj = JSONObject(trimmed)
            val fontSize = obj.optString("fontSize", "").trim().lowercase()
            if (fontSize == "normal" || fontSize == "large" || fontSize == "tv") {
                activeMobileFsSubtitleSize = fontSize
            }
            val textColor = obj.optString("textColor", "").trim().lowercase()
            if (textColor in listOf("white", "yellow", "amber", "cyan", "green")) {
                activeMobileFsSubColor = textColor
            }
            val bgStyle = obj.optString("bgStyle", "").trim().lowercase()
            if (bgStyle in listOf("dark", "solid", "subtle", "none")) {
                activeMobileFsSubBg = bgStyle
            }
            val fontFamily = obj.optString("fontFamily", "").trim().lowercase()
            if (fontFamily in listOf("sans", "serif", "mono")) {
                activeMobileFsSubFont = fontFamily
            }
            val edgeStyle = obj.optString("edgeStyle", "").trim().lowercase()
            if (edgeStyle in listOf("shadow", "outline", "none")) {
                activeMobileFsSubEdge = edgeStyle
            }
            val position = obj.optString("position", "").trim().lowercase()
            if (position in listOf("bottom", "raised", "top")) {
                activeMobileFsSubPos = position
            }
            mobileFsSubtitleView?.let { applyMobileFsSubtitleStyleToView(it) }
            nativeTvPlayer?.applySubtitleStyleJson(trimmed)
        } catch (_: Exception) {
            // Keep existing subtitle style on malformed JSON
        }
    }

    private fun updateDynamicAllowedDomains(domainsJson: String) {
        val trimmed = domainsJson.trim()
        if (trimmed.isEmpty()) return
        try {
            val arr = JSONArray(trimmed)
            val parsed = HashSet<String>()
            val domainRegex = Regex("^[a-z0-9.-]+\\.[a-z]{2,}$")
            val maxItems = minOf(arr.length(), 40)
            for (i in 0 until maxItems) {
                val host = arr.optString(i, "")
                    .trim()
                    .lowercase()
                    .removePrefix("https://")
                    .removePrefix("http://")
                    .substringBefore("/")
                    .substringBefore(":")
                if (host.length in 4..90 && domainRegex.matches(host)) {
                    parsed.add(host)
                }
            }
            if (parsed.isNotEmpty()) {
                dynamicTrustedEmbedHosts.clear()
                dynamicTrustedEmbedHosts.addAll(parsed)
            }
        } catch (_: Exception) {
            // Keep existing allowlist on malformed payload
        }
    }

    private fun refreshMobileFsOverlayVisibility() {
        val card = mobileFsOverlayCard ?: return
        if (!isFireOrAndroidTv && customView != null && activeMobileFsPromptType.isNotEmpty()) {
            card.visibility = View.VISIBLE
            card.bringToFront()
        } else {
            card.visibility = View.GONE
        }
    }

    private fun updateMobileFsPromptFromJson(promptJson: String) {
        if (isFireOrAndroidTv) return
        val trimmed = promptJson.trim()
        if (trimmed.isEmpty() || trimmed == "null" || trimmed == "{}") {
            activeMobileFsPromptType = ""
            activeMobileFsTargetSec = 0
            activeMobileFsImdbId = ""
            refreshMobileFsOverlayVisibility()
            return
        }
        try {
            val obj = JSONObject(trimmed)
            val type = obj.optString("type", "").trim()
            if (type.isEmpty()) {
                activeMobileFsPromptType = ""
                refreshMobileFsOverlayVisibility()
                return
            }
            val eyebrow = obj.optString("eyebrow", "").trim()
            val title = obj.optString("title", "").trim()
            val cta = obj.optString("cta", "").trim()
            activeMobileFsPromptType = type
            activeMobileFsTargetSec = obj.optInt("targetSec", 0)
            activeMobileFsImdbId = obj.optString("imdbId", "").trim()

            mobileFsEyebrowView?.apply {
                text = eyebrow
                visibility = if (eyebrow.isNotEmpty()) View.VISIBLE else View.GONE
            }
            mobileFsTitleView?.apply {
                text = title
                visibility = if (title.isNotEmpty()) View.VISIBLE else View.GONE
            }
            mobileFsActionBtn?.text = when {
                cta.isNotEmpty() -> cta
                type == "intro" -> "⏭ Saltar Intro"
                type == "next_episode" -> "▶ Siguiente capítulo"
                else -> "▶ Ver ahora"
            }
            refreshMobileFsOverlayVisibility()
        } catch (_: Exception) {
            activeMobileFsPromptType = ""
            refreshMobileFsOverlayVisibility()
        }
    }

    private fun handleMobileFsPrimaryAction() {
        val type = activeMobileFsPromptType
        val targetSec = activeMobileFsTargetSec
        val safeImdb = activeMobileFsImdbId.replace("'", "").replace("\"", "").trim()
        activeMobileFsPromptType = ""
        mobileFsOverlayCard?.visibility = View.GONE

        when (type) {
            "intro" -> {
                // Keep fullscreen open and jump past intro right inside the player!
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('cinestream:mobile-fs-action', { detail: { action: 'skip_intro', targetSec: $targetSec } }));",
                    null
                )
            }
            "next_episode" -> {
                exitCustomFullscreen()
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('cinestream:mobile-fs-action', { detail: { action: 'next_episode' } }));",
                    null
                )
            }
            "next_movie" -> {
                exitCustomFullscreen()
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('cinestream:mobile-fs-action', { detail: { action: 'play_similar', imdbId: '$safeImdb' } }));",
                    null
                )
            }
        }
    }

    private fun handleMobileFsDismiss() {
        val type = activeMobileFsPromptType.replace("'", "").replace("\"", "").trim()
        activeMobileFsPromptType = ""
        mobileFsOverlayCard?.visibility = View.GONE
        if (type.isNotEmpty()) {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('cinestream:mobile-fs-action', { detail: { action: 'dismiss', promptType: '$type' } }));",
                null
            )
        }
    }

    private fun setScreenWakeLock(keepOn: Boolean) {
        runOnUiThread {
            try {
                // Never drop screen wake lock while Android native or web landscape fullscreen video is active
                val effectiveKeepOn = keepOn || customView != null || isWebLandscapeFullscreen
                if (effectiveKeepOn) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            } catch (_: Throwable) {
            }
        }
    }

    private fun enterImmersiveMode() {
        val controller = WindowInsetsControllerCompat(window, rootContainer)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                )
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && (isFireOrAndroidTv || customView != null || isWebLandscapeFullscreen)) {
            enterImmersiveMode()
        }
    }

    private fun exitImmersiveMode() {
        val controller = WindowInsetsControllerCompat(window, rootContainer)
        controller.show(WindowInsetsCompat.Type.systemBars())
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (nativeTvPlayer?.isVisible == true) {
                    val backEvent = KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_BACK)
                    nativeTvPlayer?.handleKeyEvent(backEvent)
                    return
                }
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

                // First ask La App's React navigation to close open modals/players/sagas/confirmations
                webView.evaluateJavascript(
                    """
                    (function() {
                      window.__cinestreamBackHandled = false;
                      window.dispatchEvent(new CustomEvent('cinestream:tv-back'));
                      if (!window.__cinestreamBackHandled) {
                        var ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
                        window.dispatchEvent(ev);
                      }
                      return (window.__cinestreamBackHandled || document.querySelectorAll('[role="dialog"], .fixed.inset-0').length > 0) ? 'HANDLED' : 'ROOT';
                    })();
                    """.trimIndent()
                ) { result ->
                    val handled = result?.contains("HANDLED") == true
                    if (!handled) {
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

    private fun dispatchJsKeyToWindow(jsKey: String) {
        val safeKey = jsKey.replace("'", "")
        webView.evaluateJavascript(
            """
            (function() {
              var active = document.activeElement;
              if (active && active.tagName === 'IFRAME') {
                active.blur();
                document.body.focus();
                active = document.body;
              }
              var isInput = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
              if ('$safeKey' === 'Enter') {
                if (isInput) return;
                if (active && active !== document.body && typeof active.click === 'function') {
                  active.click();
                  return;
                }
              }
              var ev = new KeyboardEvent('keydown', { key: '$safeKey', code: '$safeKey', bubbles: true, cancelable: true });
              window.dispatchEvent(ev);
            })();
            """.trimIndent(),
            null
        )
    }

    private fun dispatchTvMediaAction(action: String) {
        val safeAction = action.replace("'", "")
        webView.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('cinestream:tv-media-key', { detail: { action: '$safeAction' } }));",
            null
        )
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (nativeTvPlayer?.isVisible == true) {
            if (nativeTvPlayer!!.handleKeyEvent(event)) {
                return true
            }
        }

        val code = event.keyCode

        // Physical Fire Stick Remote media buttons (Play/Pause, Rewind, Fast-Forward)
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (code) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    dispatchTvMediaAction("play_pause")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY -> {
                    dispatchTvMediaAction("play")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    dispatchTvMediaAction("pause")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    dispatchTvMediaAction("rewind")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    dispatchTvMediaAction("fast_forward")
                    return true
                }
            }
        }

        // Fire Stick Remote Menu button (≡): short press opens TV Quick Actions, long press (>700ms) opens Server URL dialog
        if (code == KeyEvent.KEYCODE_MENU) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                menuKeyDownAtMs = SystemClock.uptimeMillis()
                return true
            }
            if (event.action == KeyEvent.ACTION_UP) {
                val heldMs = SystemClock.uptimeMillis() - menuKeyDownAtMs
                if (heldMs >= 700L) {
                    showServerUrlDialog()
                } else {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('cinestream:tv-menu-key'));",
                        null
                    )
                }
                return true
            }
        }

        // Native fullscreen video controls on Fire TV Stick
        if (isFireOrAndroidTv && customView != null) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                when (code) {
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                        dispatchTvMediaAction("play_pause")
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT -> {
                        dispatchTvMediaAction("rewind")
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        dispatchTvMediaAction("fast_forward")
                        return true
                    }
                }
            }
        }

        // CRITICAL FIRE TV NAVIGATION ENGINE:
        // Route ALL D-Pad arrows directly to La App's exact row-based TV navigation engine so
        // Android WebView's erratic C++ spatial focus NEVER fights JS or falls into El Sitio's iframe!
        // Keep DPAD_CENTER passing natively when an input is focused so Fire OS keyboard opens cleanly.
        if (isFireOrAndroidTv && customView == null && authPopupContainer.visibility != View.VISIBLE && errorOverlay.visibility != View.VISIBLE) {
            val mappedArrow = when (code) {
                KeyEvent.KEYCODE_DPAD_UP -> "ArrowUp"
                KeyEvent.KEYCODE_DPAD_DOWN -> "ArrowDown"
                KeyEvent.KEYCODE_DPAD_LEFT -> "ArrowLeft"
                KeyEvent.KEYCODE_DPAD_RIGHT -> "ArrowRight"
                else -> null
            }
            if (mappedArrow != null) {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    dispatchJsKeyToWindow(mappedArrow)
                }
                return true
            }
            if (isTvPlayerOpen && (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER)) {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    dispatchJsKeyToWindow("Enter")
                }
                return true
            }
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

    private fun isTrustedCurrentWebPage(): Boolean {
        val current = webView.url?.trim().orEmpty()
        if (current.isEmpty()) return false
        return try {
            val currentUri = Uri.parse(current)
            val currentHost = currentUri.host?.lowercase() ?: return false
            val configuredHost = Uri.parse(getConfiguredServerUrl()).host?.lowercase()
            val defaultHost = Uri.parse(BuildConfig.APP_BASE_URL).host?.lowercase()
            val validScheme = currentUri.scheme.equals("https", ignoreCase = true) ||
                currentUri.scheme.equals(Uri.parse(getConfiguredServerUrl()).scheme, ignoreCase = true)
            validScheme && (currentHost == configuredHost || currentHost == defaultHost)
        } catch (_: Exception) {
            false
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
        fun getVersionCode(): Int = BuildConfig.VERSION_CODE

        @JavascriptInterface
        fun getGithubRepo(): String = BuildConfig.GITHUB_REPO

        @JavascriptInterface
        fun openServerUrlDialog() {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                showServerUrlDialog()
            }
        }

        @JavascriptInterface
        fun checkForAppUpdate() {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                appUpdateManager?.checkForUpdate()
            }
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(downloadUrl: String) {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                appUpdateManager?.downloadAndInstall(downloadUrl)
            }
        }

        @JavascriptInterface
        fun setTvPlayerOpen(open: Boolean) {
            isTvPlayerOpen = open
            if (open) {
                hasLaunchedNativeForCurrentLoad = false
                nativeBypassedForCurrentLoad = false
                capturedStreamHost = ""
            } else {
                hasLaunchedNativeForCurrentLoad = false
                nativeBypassedForCurrentLoad = false
                capturedStreamHost = ""
                nativeTvPlayer?.stopAndHide(clearSubtitles = true)
                setScreenWakeLock(false)
            }
        }

        @JavascriptInterface
        fun setKeepScreenOn(keepOn: Boolean) {
            setScreenWakeLock(keepOn)
        }

        @JavascriptInterface
        fun setLandscapeFullscreen(enabled: Boolean) {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                setWebLandscapeFullscreen(enabled)
            }
        }

        @JavascriptInterface
        fun setTvPlayerMeta(title: String, startSeconds: Int) {
            pendingNativeTitle = title
            pendingNativeStartSeconds = startSeconds.coerceAtLeast(0)
            hasLaunchedNativeForCurrentLoad = false
            nativeBypassedForCurrentLoad = false
            capturedStreamHost = ""
            nativeTvPlayer?.setMetadata(title)
        }

        @JavascriptInterface
        fun setTvSeriesData(isSeries: Boolean, season: Int, episode: Int, seasonsJson: String) {
            nativeTvPlayer?.setSeriesData(isSeries, season, episode, seasonsJson)
        }

        @JavascriptInterface
        fun setTvSkipSegments(introStartSec: Int, introEndSec: Int, creditsStartSec: Int) {
            nativeTvPlayer?.setSkipSegments(introStartSec, introEndSec, creditsStartSec)
        }

        @JavascriptInterface
        fun setTvPostCreditsInfo(hasPostCredits: Boolean, postCreditsStartSec: Int, summary: String) {
            nativeTvPlayer?.setPostCreditsInfo(hasPostCredits, postCreditsStartSec, summary)
        }

        @JavascriptInterface
        fun setTvEndCreditsSimilars(similarsJson: String) {
            nativeTvPlayer?.setEndCreditsSimilars(similarsJson)
        }

        @JavascriptInterface
        fun setMobileFullscreenPrompt(promptJson: String) {
            if (isFireOrAndroidTv) return
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                updateMobileFsPromptFromJson(promptJson)
            }
        }

        @JavascriptInterface
        fun setMobileFullscreenSubtitle(text: String, sizeMode: String) {
            if (isFireOrAndroidTv) return
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                updateMobileFsSubtitle(text, sizeMode)
            }
        }

        @JavascriptInterface
        fun setSubtitleStyle(styleJson: String) {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                updateSubtitleStyleFromJson(styleJson)
            }
        }

        @JavascriptInterface
        fun setDynamicAllowedDomains(domainsJson: String) {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
                updateDynamicAllowedDomains(domainsJson)
            }
        }

        @JavascriptInterface
        fun resetNativePlayerSession() {
            hasLaunchedNativeForCurrentLoad = false
            nativeBypassedForCurrentLoad = false
            capturedStreamHost = ""
            nativeTvPlayer?.stopAndHide(clearSubtitles = true)
        }

        @JavascriptInterface
        fun onNativeSubtitleVtt(vttText: String) {
            if (vttText.isNotBlank()) {
                nativeTvPlayer?.updateSubtitlesFromVtt(vttText)
            }
        }

        @JavascriptInterface
        fun setTvSubtitleOptions(optionsJson: String) {
            nativeTvPlayer?.setSubtitleOptions(optionsJson)
        }

        @JavascriptInterface
        fun onNativeExternalSubtitleVtt(optionId: String, vttText: String) {
            if (optionId.isNotBlank()) {
                nativeTvPlayer?.applyExternalSubtitleVtt(optionId, vttText)
            }
        }

        @JavascriptInterface
        fun hideKeyboard() {
            runOnUiThread {
                val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                imm?.hideSoftInputFromWindow(webView.windowToken, 0)
            }
        }

        @JavascriptInterface
        fun tapViewportPoint(xRatio: Float, yRatio: Float) {
            runOnUiThread {
                if (!isTrustedCurrentWebPage()) return@runOnUiThread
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

    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= TRIM_MEMORY_RUNNING_LOW) {
            nativeTvPlayer?.trimMemoryCaches()
        }
        // Only trim WebView RAM cache when app is actually backgrounded and NOT playing video
        if (level >= TRIM_MEMORY_BACKGROUND && !isTvPlayerOpen && customView == null) {
            runOnUiThread {
                try {
                    if (::webView.isInitialized) {
                        webView.clearCache(false)
                    }
                } catch (_: Throwable) {
                }
            }
        }
    }

    override fun onLowMemory() {
        super.onLowMemory()
        nativeTvPlayer?.trimMemoryCaches()
        if (!isTvPlayerOpen && customView == null) {
            runOnUiThread {
                try {
                    if (::webView.isInitialized) {
                        webView.clearCache(false)
                    }
                } catch (_: Throwable) {
                }
            }
        }
    }

    override fun onStop() {
        nativeTvPlayer?.stopAndHide(clearSubtitles = false)
        setScreenWakeLock(false)
        super.onStop()
    }

    override fun onDestroy() {
        nativeTvPlayer?.stopAndHide(clearSubtitles = true)
        nativeTvPlayer?.trimMemoryCaches()
        closeAuthPopup()
        webView.destroy()
        super.onDestroy()
    }
}
