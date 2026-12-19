package com.cinestream.vault

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.audiofx.LoudnessEnhancer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.TransferListener
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.AdaptiveTrackSelection
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.exoplayer.upstream.DefaultBandwidthMeter
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * 100% Native Android Hardware SurfaceView Cinema Player (Media3 ExoPlayer) for Amazon Fire TV.
 *
 * Features (v1.0.15):
 * - Direct native DefaultHttpDataSource (zero blocking disk-cache I/O, instant HLS startup)
 * - Lean Fire TV DefaultLoadControl (1.0s fast start, 15-30s RAM buffer, zero back-buffer bloat)
 * - Smart single-shot silent retry only on mid-playback Wi-Fi drops (instant fallback on dead links)
 * - High-bitrate initial bandwidth estimate (25 Mbps) so HLS starts on maximum HD quality immediately
 * - Interactive D-pad timeline scrubbing (press UP from controls to move freely anywhere on the bar)
 * - Sleek right-side "Ajustes" panel (Real HLS Quality tracks, Playback Speed, Aspect Ratio / Fill / Zoom,
 *   Hardware Audio+ Volume Booster via LoudnessEnhancer, Night Mode Dimmer, Live Subtitle Size & Sync Offset)
 * - Automatic "Saltar Intro (OK)" floating button powered by TheIntroDB & AniSkip
 * - Automatic "Siguiente episodio en 10s" floating countdown card for Series & Anime
 * - Automatic "A continuación · Películas similares" end-credits strip for Movies (Saga-next first!)
 * - Native Series Season & Episode picker drawer + crisp live WebVTT/SRT Spanish subtitles
 */
@OptIn(UnstableApi::class)
class NativeTvPlayerOverlay(
    private val context: Context,
    private val callbacks: Callbacks
) {
    interface Callbacks {
        fun onProgressUpdate(currentSeconds: Int, durationSeconds: Int, isPlaying: Boolean)
        fun onRequestNextServer()
        fun onSelectEpisode(season: Int, episode: Int)
        fun onSelectSimilarMovie(imdbId: String)
        fun onRequestClosePlayer(finalSeconds: Int, durationSeconds: Int)
        fun onPlaybackWakeLockChanged(keepScreenOn: Boolean)
        fun onFallbackToWebView(reason: String)
        fun onSelectSubtitleOption(optionId: String)
    }

    data class SubtitleCue(
        val startMs: Long,
        val endMs: Long,
        val text: String
    )

    private data class SubtitleTrackOption(
        val id: String,
        val label: String,
        val langCode: String
    )

    data class EpisodeEntry(
        val episode: Int,
        val title: String,
        val duration: String
    )

    private data class EndCreditMovie(
        val imdbId: String,
        val title: String,
        val year: String,
        val rating: String,
        val posterUrl: String,
        val badge: String
    )

    private data class StreamLaunchParams(
        val streamUrl: String,
        val referer: String,
        val origin: String,
        val userAgent: String,
        val cookie: String,
        val tokenName: String,
        val tokenValue: String,
        val streamOrigin: String
    )

    private data class HudAction(
        val id: String,
        val button: TextView
    )

    private data class SettingsRowViews(
        val id: String,
        val container: LinearLayout,
        val labelView: TextView,
        val valueView: TextView
    )

    companion object {
        private const val PREFS_NAME = "cinestream_native_player_prefs"
        private const val PREF_ASPECT_MODE = "aspect_mode"
        private const val PREF_AUDIO_BOOST = "audio_boost_level"
        private const val PREF_NIGHT_DIM = "night_dim_level"
        private const val PREF_SUBTITLE_SIZE = "subtitle_size_level"
        private const val PREF_SUBTITLE_COLOR = "subtitle_color_id"
        private const val PREF_SUBTITLE_BG = "subtitle_bg_id"
        private const val PREF_SUBTITLE_FONT = "subtitle_font_id"
        private const val PREF_SUBTITLE_EDGE = "subtitle_edge_id"
        private const val PREF_SUBTITLE_POS = "subtitle_pos_id"
        private const val PREF_STILL_WATCHING_LIMIT = "still_watching_limit"

        private const val QUALITY_AUTO_MAX = -1
        private const val QUALITY_AUTO_ADAPTIVE = 0
        private const val MAX_SILENT_RETRIES = 1

        private val SPEED_OPTIONS = listOf(0.5f, 0.75f, 1.0f, 1.25f, 1.5f, 2.0f)
        private val AUDIO_BOOST_MB = intArrayOf(0, 400, 800, 1200)
        private val NIGHT_DIM_ALPHAS = floatArrayOf(0f, 0.20f, 0.40f, 0.60f)
        private val SUBTITLE_SIZE_SP = floatArrayOf(18f, 22f, 28f)
        private val SUBTITLE_COLOR_IDS = listOf("white", "yellow", "amber", "cyan", "green")
        private val SUBTITLE_BG_IDS = listOf("dark", "solid", "subtle", "none")
        private val SUBTITLE_POS_IDS = listOf("bottom", "raised", "top")
        // Sleep timer modes: 0=Off, 1=30m, 2=60m, 3=90m, 4=End of current video
        private val SLEEP_TIMER_MINUTES = intArrayOf(0, 30, 60, 90, -1)
        // Auto-pause series after N unattended consecutive episodes: 0=Off, 2, 3 (default)
        private val STILL_WATCHING_OPTIONS = intArrayOf(0, 2, 3)

        private val posterExecutor = Executors.newFixedThreadPool(2)

        @Volatile
        private var legacyCacheCleaned = false

        private fun cleanupLegacyDiskCacheAsync(appContext: Context) {
            if (legacyCacheCleaned) return
            legacyCacheCleaned = true
            posterExecutor.execute {
                try {
                    val legacyDir = File(appContext.cacheDir, "exoplayer_hls_cache")
                    if (legacyDir.exists()) {
                        legacyDir.deleteRecursively()
                    }
                } catch (_: Throwable) {
                }
            }
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val posterBitmapCache = ConcurrentHashMap<String, Bitmap>()

    val container: FrameLayout = FrameLayout(context).apply {
        setBackgroundColor(Color.BLACK)
        visibility = View.GONE
        isFocusable = true
        isFocusableInTouchMode = true
        layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        )
    }

    private val playerView: PlayerView = PlayerView(context).apply {
        useController = false
        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
        setShutterBackgroundColor(Color.BLACK)
        keepScreenOn = false
        layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        )
    }

    // Non-interactive Night Mode brightness dimmer placed directly above video and below subtitles/HUD
    private val nightDimOverlay: View = View(context).apply {
        setBackgroundColor(Color.BLACK)
        alpha = 0f
        visibility = View.GONE
        isClickable = false
        isFocusable = false
        layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        )
    }

    private val loadingOverlay: LinearLayout
    private val loadingLabel: TextView
    private val subtitleView: TextView
    private val hudOverlay: FrameLayout
    private val titleTextView: TextView
    private val metaBadgeView: TextView
    private val scrubHintView: TextView
    private val timeTextView: TextView
    private val progressTrackFrame: FrameLayout
    private val progressTrackBg: View
    private val progressFill: View
    private val progressThumb: View
    private val buttonRow: LinearLayout

    // Floating "⏭ Saltar Intro (OK)" Button (TheIntroDB v2 + IntroDB + AniSkip)
    private val skipIntroButton: TextView

    // Floating "⏭ Saltar a escena post-créditos (OK)" / Stay Notice Pill for Movies
    private val skipToPostCreditsButton: TextView

    // Floating "Siguiente episodio en 10s" Card for Series & Anime
    private val nextEpisodeCard: LinearLayout
    private val nextEpisodeCountdownLabel: TextView
    private val nextEpisodeTitleLabel: TextView
    private val nextEpisodePlayBtn: TextView
    private val nextEpisodeCancelBtn: TextView

    // Floating End-Credits "A continuación · Películas similares" Strip (Saga-next first!)
    private val endCreditsPanel: LinearLayout
    private val endCreditsHeader: TextView
    private val endCreditsScroll: HorizontalScrollView
    private val endCreditsRow: LinearLayout
    private val endCreditsCardViews: MutableList<Pair<EndCreditMovie, LinearLayout>> = mutableListOf()

    // Native Series Episodes Drawer
    private val episodesDrawer: LinearLayout
    private val drawerHeaderTitle: TextView
    private val drawerSeasonScroll: HorizontalScrollView
    private val drawerSeasonRow: LinearLayout
    private val drawerEpisodeScroll: ScrollView
    private val drawerEpisodeList: LinearLayout

    // Sleek Right-Side Settings Panel (Quality, Speed, Aspect, Audio+, Night, Subtitles, Sleep Timer, Still Watching)
    private val settingsPanel: LinearLayout
    private val settingsScrollView: ScrollView
    private val settingsRowsContainer: LinearLayout
    private val settingsRows: MutableList<SettingsRowViews> = mutableListOf()

    // Centered "🌙 ¿Sigues viendo?" Auto-Sleep Prompt (Netflix-style inactivity guard)
    private val stillWatchingCard: LinearLayout
    private val stillWatchingSubtitle: TextView
    private val stillWatchingContinueBtn: TextView
    private val stillWatchingSleepBtn: TextView

    private val hudActions: MutableList<HudAction> = mutableListOf()
    private val seasonButtons: MutableList<Pair<Int, TextView>> = mutableListOf()
    private val episodeButtons: MutableList<Pair<Int, TextView>> = mutableListOf()

    private var exoPlayer: ExoPlayer? = null
    private var trackSelector: DefaultTrackSelector? = null
    private var loudnessEnhancer: LoudnessEnhancer? = null
    private var currentAudioSessionId: Int = C.AUDIO_SESSION_ID_UNSET

    // Stream retry state
    private var lastStreamParams: StreamLaunchParams? = null
    private var silentRetryCount: Int = 0
    private var lastKnownPositionMs: Long = 0L
    private var pendingRetryRunnable: Runnable? = null

    private var currentTitle: String = ""
    private var currentResolutionText: String = "HD Nativo"

    // Playback & Settings state (default to smart adaptive HD to prevent mid-stream stutters)
    private var availableVideoHeights: List<Int> = emptyList()
    private var selectedQualityHeight: Int = QUALITY_AUTO_ADAPTIVE
    private var playbackSpeed: Float = 1.0f
    private var aspectMode: Int = prefs.getInt(PREF_ASPECT_MODE, 0).coerceIn(0, 2)
    private var audioBoostLevel: Int = prefs.getInt(PREF_AUDIO_BOOST, 0).coerceIn(0, 3)
    private var nightDimLevel: Int = prefs.getInt(PREF_NIGHT_DIM, 0).coerceIn(0, 3)
    private var subtitlesEnabled: Boolean = true
    private var subtitleSizeLevel: Int = prefs.getInt(PREF_SUBTITLE_SIZE, 1).coerceIn(0, 2)
    private var subtitleColorId: String = prefs.getString(PREF_SUBTITLE_COLOR, "white") ?: "white"
    private var subtitleBgId: String = prefs.getString(PREF_SUBTITLE_BG, "dark") ?: "dark"
    private var subtitleFontId: String = prefs.getString(PREF_SUBTITLE_FONT, "sans") ?: "sans"
    private var subtitleEdgeId: String = prefs.getString(PREF_SUBTITLE_EDGE, "shadow") ?: "shadow"
    private var subtitlePosId: String = prefs.getString(PREF_SUBTITLE_POS, "bottom") ?: "bottom"
    private var subtitleOffsetMs: Long = 0L
    private var subtitleCues: List<SubtitleCue> = emptyList()
    private var elSitioSubtitleCues: List<SubtitleCue> = emptyList()
    private var externalSubtitleOptions: List<SubtitleTrackOption> = emptyList()
    private val cachedExternalSubCues = ConcurrentHashMap<String, List<SubtitleCue>>()
    private var selectedSubtitleIndex: Int = 0 // 0 = El Sitio (Auto), 1..N = externalSubtitleOptions[idx - 1]
    private var loadingSubtitleOptionId: String? = null
    private var failedSubtitleOptionId: String? = null

    // Skip Intro & Exact Credits markers (TheIntroDB v2 + IntroDB + AniSkip)
    private var introStartSec: Int = -1
    private var introEndSec: Int = -1
    private var creditsStartSec: Int = -1
    private var introDismissedForCurrent: Boolean = false
    private var isSkipIntroVisible: Boolean = false

    // Post-Credits scene detection & jump state (TheIntroDB v2 + IntroDB + IMDb)
    private var hasPostCreditsScene: Boolean = false
    private var postCreditsStartSec: Int = -1
    private var postCreditsSummary: String = ""
    private var postCreditsDismissedForCurrent: Boolean = false
    private var isPostCreditsPromptVisible: Boolean = false
    private var isPostCreditsJumpable: Boolean = false

    // Series metadata for native episode selector & auto-next countdown
    private var isSeriesContent: Boolean = false
    private var currentSeason: Int = 1
    private var currentEpisode: Int = 1
    private var seasonsMap: MutableMap<Int, List<EpisodeEntry>> = linkedMapOf()

    // Next Episode 10s countdown state
    private var isNextEpisodePromptVisible: Boolean = false
    private var nextEpisodeDismissedForCurrent: Boolean = false
    private var nextEpisodeCountdownSec: Int = 10
    private var nextEpisodeFocusedBtn: Int = 0 // 0 = Play now, 1 = Cancel

    // End-Credits Movie Recommendations state
    private var endCreditMovies: List<EndCreditMovie> = emptyList()
    private var isEndCreditsVisible: Boolean = false
    private var endCreditsDismissedForCurrent: Boolean = false
    private var focusedEndCreditIndex: Int = 0

    // HUD focus state: buttons row vs timeline scrub bar
    private var focusedHudIndex: Int = 1
    private var isTimelineFocused: Boolean = false
    private var scrubPreviewMs: Long = -1L
    private var isHudVisible: Boolean = false

    // Episodes drawer focus state
    private var isDrawerOpen: Boolean = false
    private var drawerBrowsingSeason: Int = 1
    private var drawerFocusOnSeasons: Boolean = false
    private var drawerFocusedSeasonIdx: Int = 0
    private var drawerFocusedEpisodeIdx: Int = 0

    // Sleep Timer & "¿Sigues viendo?" Inactivity Auto-Sleep state
    private var sleepTimerMode: Int = 0 // index into SLEEP_TIMER_MINUTES
    private var sleepTimerDeadlineMs: Long = 0L
    private var stillWatchingLimit: Int = prefs.getInt(PREF_STILL_WATCHING_LIMIT, 3)
        .let { if (it in STILL_WATCHING_OPTIONS) it else 3 }
    private var consecutiveAutoEpisodes: Int = 0
    private var isStillWatchingVisible: Boolean = false
    private var stillWatchingCountdownSec: Int = 30
    private var stillWatchingFocusedBtn: Int = 0 // 0 = Continue, 1 = Sleep now

    // Settings panel focus state
    private var isSettingsOpen: Boolean = false
    private var focusedSettingsIndex: Int = 0

    private var isActiveSession: Boolean = false
    private var hasRenderedFirstFrame: Boolean = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val hideHudRunnable = Runnable {
        if (!isDrawerOpen && !isSettingsOpen) {
            isTimelineFocused = false
            scrubPreviewMs = -1L
            setHudVisible(false)
        }
    }
    private val tickerRunnable = object : Runnable {
        override fun run() {
            if (!isActiveSession) return
            updateClockAndSubtitles()
            mainHandler.postDelayed(this, 250L)
        }
    }
    private val progressSyncRunnable = object : Runnable {
        override fun run() {
            if (!isActiveSession) return
            emitProgressNow()
            mainHandler.postDelayed(this, 15_000L)
        }
    }
    private val nextEpisodeCountdownRunnable = object : Runnable {
        override fun run() {
            if (!isActiveSession || !isNextEpisodePromptVisible) return
            nextEpisodeCountdownSec--
            if (nextEpisodeCountdownSec <= 0) {
                hideNextEpisodePrompt(markDismissed = false)
                consecutiveAutoEpisodes++
                if (stillWatchingLimit > 0 && consecutiveAutoEpisodes >= stillWatchingLimit) {
                    showStillWatchingPrompt()
                } else {
                    triggerNextEpisode(isAutoAdvance = true)
                }
                return
            }
            updateNextEpisodePromptUi()
            mainHandler.postDelayed(this, 1000L)
        }
    }
    private val stillWatchingCountdownRunnable = object : Runnable {
        override fun run() {
            if (!isActiveSession || !isStillWatchingVisible) return
            stillWatchingCountdownSec--
            if (stillWatchingCountdownSec <= 0) {
                executeSleepShutdown()
                return
            }
            updateStillWatchingUi()
            mainHandler.postDelayed(this, 1000L)
        }
    }
    private val endedIdleAutoCloseRunnable = Runnable {
        if (isActiveSession) {
            executeSleepShutdown()
        }
    }

    val isVisible: Boolean
        get() = isActiveSession && container.visibility == View.VISIBLE

    init {
        container.addView(playerView)
        container.addView(nightDimOverlay)

        // Centered loading indicator
        loadingLabel = TextView(context).apply {
            text = "Cargando video en alta definición..."
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            setPadding(0, dp(14), 0, 0)
            gravity = Gravity.CENTER
        }
        loadingOverlay = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            addView(ProgressBar(context).apply {
                isIndeterminate = true
            })
            addView(loadingLabel)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        }
        container.addView(loadingOverlay)

        // Crisp Fire TV Subtitle Overlay (styled dynamically by SubtitleAppearance)
        subtitleView = TextView(context).apply {
            gravity = Gravity.CENTER
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                leftMargin = dp(48)
                rightMargin = dp(48)
                bottomMargin = dp(38)
            }
        }
        container.addView(subtitleView)
        applySubtitleAppearance()

        // Auto-hiding Fire TV HUD overlay
        hudOverlay = FrameLayout(context).apply {
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        // Top gradient title bar
        val topBar = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(36), dp(24), dp(36), dp(24))
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(Color.argb(230, 4, 6, 10), Color.TRANSPARENT)
            )
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP
            )
        }
        titleTextView = TextView(context).apply {
            text = "Reproduciendo"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
        }
        metaBadgeView = TextView(context).apply {
            text = "Reproductor Nativo HD · ▲ Barra de tiempo · ◀ ▶ mover · OK aceptar"
            setTextColor(Color.parseColor("#FBBF24"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, dp(4), 0, 0)
        }
        topBar.addView(titleTextView)
        topBar.addView(metaBadgeView)
        hudOverlay.addView(topBar)

        // Bottom gradient controls bar
        val bottomBar = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(32), dp(20), dp(32), dp(22))
            background = GradientDrawable(
                GradientDrawable.Orientation.BOTTOM_TOP,
                intArrayOf(Color.argb(240, 4, 6, 10), Color.argb(185, 4, 6, 10), Color.TRANSPARENT)
            )
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            )
        }

        scrubHintView = TextView(context).apply {
            text = "◀ ▶ Mueve en la barra de duración · Pulsa OK para saltar · ▼ Volver a botones"
            setTextColor(Color.parseColor("#FDE68A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            visibility = View.GONE
            setPadding(0, 0, 0, dp(6))
        }
        bottomBar.addView(scrubHintView)

        val timeRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(26)
            ).apply {
                bottomMargin = dp(12)
            }
        }

        progressTrackFrame = FrameLayout(context).apply {
            clipChildren = false
            clipToPadding = false
            layoutParams = LinearLayout.LayoutParams(0, dp(24), 1f).apply {
                rightMargin = dp(16)
            }
        }

        progressTrackBg = View(context).apply {
            background = GradientDrawable().apply {
                setColor(Color.argb(95, 255, 255, 255))
                cornerRadius = dp(5).toFloat()
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(8),
                Gravity.CENTER_VERTICAL
            )
        }
        progressFill = View(context).apply {
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F59E0B"))
                cornerRadius = dp(5).toFloat()
            }
            layoutParams = FrameLayout.LayoutParams(
                0,
                dp(8),
                Gravity.CENTER_VERTICAL or Gravity.START
            )
        }
        progressThumb = View(context).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#F59E0B"))
                setStroke(dp(3), Color.WHITE)
            }
            visibility = View.INVISIBLE
            layoutParams = FrameLayout.LayoutParams(
                dp(20),
                dp(20),
                Gravity.CENTER_VERTICAL or Gravity.START
            )
        }
        progressTrackFrame.addView(progressTrackBg)
        progressTrackFrame.addView(progressFill)
        progressTrackFrame.addView(progressThumb)

        timeTextView = TextView(context).apply {
            text = "00:00 / 00:00"
            setTextColor(Color.parseColor("#F1F5F9"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.MONOSPACE
        }
        timeRow.addView(progressTrackFrame)
        timeRow.addView(timeTextView)
        bottomBar.addView(timeRow)

        buttonRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        bottomBar.addView(buttonRow)
        hudOverlay.addView(bottomBar)
        container.addView(hudOverlay)

        // Floating "⏭ Saltar Intro (OK)" Pill
        skipIntroButton = TextView(context).apply {
            text = "⏭ Saltar Intro  (OK)"
            setTextColor(Color.parseColor("#090A0F"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(20), dp(11), dp(20), dp(11))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F59E0B"))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(3), Color.WHITE)
            }
            visibility = View.GONE
            isClickable = true
            setOnClickListener { performSkipIntro() }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.END
            ).apply {
                rightMargin = dp(36)
                bottomMargin = dp(42)
            }
        }
        container.addView(skipIntroButton)

        // Floating "⏭ Saltar a escena post-créditos (OK)" / Stay Notice Pill
        skipToPostCreditsButton = TextView(context).apply {
            text = "⏭ Saltar a escena post-créditos  (OK)"
            setTextColor(Color.parseColor("#090A0F"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(20), dp(11), dp(20), dp(11))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F59E0B"))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(3), Color.WHITE)
            }
            visibility = View.GONE
            isClickable = true
            setOnClickListener {
                if (isPostCreditsJumpable) {
                    performSkipToPostCredits()
                } else {
                    hidePostCreditsButton(markDismissed = true)
                }
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.END
            ).apply {
                rightMargin = dp(36)
                bottomMargin = dp(42)
            }
        }
        container.addView(skipToPostCreditsButton)

        // Floating Bottom-Right "Siguiente episodio en 10s" Card (Series & Anime)
        nextEpisodeCard = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(20), dp(16), dp(20), dp(16))
            background = GradientDrawable().apply {
                setColor(Color.argb(242, 11, 14, 23))
                cornerRadius = dp(16).toFloat()
                setStroke(dp(2), Color.parseColor("#F59E0B"))
            }
            layoutParams = FrameLayout.LayoutParams(
                dp(360),
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.END
            ).apply {
                rightMargin = dp(32)
                bottomMargin = dp(36)
            }
        }
        nextEpisodeCountdownLabel = TextView(context).apply {
            text = "SIGUIENTE EPISODIO EN 10s"
            setTextColor(Color.parseColor("#FBBF24"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, dp(4))
        }
        nextEpisodeTitleLabel = TextView(context).apply {
            text = "T1:E2 · Episodio 2"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 2
            setPadding(0, 0, 0, dp(12))
        }
        val nextEpisodeBtnRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        nextEpisodePlayBtn = createHudButton("▶ Reproducir ahora").apply {
            layoutParams = LinearLayout.LayoutParams(0, dp(40), 1f)
            setOnClickListener {
                hideNextEpisodePrompt(markDismissed = false)
                triggerNextEpisode()
            }
        }
        nextEpisodeCancelBtn = createHudButton("✕ Cancelar").apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(40)
            ).apply {
                leftMargin = dp(8)
            }
            setOnClickListener {
                hideNextEpisodePrompt(markDismissed = true)
            }
        }
        nextEpisodeBtnRow.addView(nextEpisodePlayBtn)
        nextEpisodeBtnRow.addView(nextEpisodeCancelBtn)
        nextEpisodeCard.addView(nextEpisodeCountdownLabel)
        nextEpisodeCard.addView(nextEpisodeTitleLabel)
        nextEpisodeCard.addView(nextEpisodeBtnRow)
        container.addView(nextEpisodeCard)

        // Floating End-Credits Movie Recommendations Strip (Saga-next first + IMDb Similars)
        endCreditsPanel = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(22), dp(14), dp(22), dp(16))
            background = GradientDrawable().apply {
                setColor(Color.argb(242, 10, 13, 22))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(2), Color.argb(170, 245, 158, 11))
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            ).apply {
                leftMargin = dp(28)
                rightMargin = dp(28)
                bottomMargin = dp(24)
            }
        }
        endCreditsHeader = TextView(context).apply {
            text = "🎬 A continuación · ◀ ▶ elegir · OK reproducir · Atrás ocultar"
            setTextColor(Color.parseColor("#FBBF24"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, dp(10))
        }
        endCreditsRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        endCreditsScroll = HorizontalScrollView(context).apply {
            isHorizontalScrollBarEnabled = false
            addView(endCreditsRow)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        endCreditsPanel.addView(endCreditsHeader)
        endCreditsPanel.addView(endCreditsScroll)
        container.addView(endCreditsPanel)

        // Native Series Episodes Drawer
        episodesDrawer = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(24), dp(20), dp(24), dp(20))
            background = GradientDrawable().apply {
                setColor(Color.argb(242, 11, 14, 23))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.argb(70, 245, 158, 11))
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(360),
                Gravity.BOTTOM
            ).apply {
                leftMargin = dp(32)
                rightMargin = dp(32)
                bottomMargin = dp(24)
            }
        }

        drawerHeaderTitle = TextView(context).apply {
            text = "Temporadas y Episodios · Pulsa Atrás para volver al video"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, dp(10))
        }
        episodesDrawer.addView(drawerHeaderTitle)

        drawerSeasonRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        drawerSeasonScroll = HorizontalScrollView(context).apply {
            isHorizontalScrollBarEnabled = false
            addView(drawerSeasonRow)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(12)
            }
        }
        episodesDrawer.addView(drawerSeasonScroll)

        drawerEpisodeList = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
        }
        drawerEpisodeScroll = ScrollView(context).apply {
            isVerticalScrollBarEnabled = true
            addView(drawerEpisodeList)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        episodesDrawer.addView(drawerEpisodeScroll)
        container.addView(episodesDrawer)

        // Sleek Right-Side Settings Panel
        settingsPanel = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(20), dp(18), dp(20), dp(18))
            background = GradientDrawable().apply {
                setColor(Color.argb(244, 13, 16, 26))
                cornerRadius = dp(16).toFloat()
                setStroke(dp(1), Color.argb(85, 245, 158, 11))
            }
            layoutParams = FrameLayout.LayoutParams(
                dp(380),
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.END or Gravity.CENTER_VERTICAL
            ).apply {
                rightMargin = dp(28)
                topMargin = dp(24)
                bottomMargin = dp(24)
            }
        }

        val settingsHeaderTitle = TextView(context).apply {
            text = "⚙ Ajustes del reproductor"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
        }
        val settingsHeaderHint = TextView(context).apply {
            text = "▲ ▼ elegir · ◀ ▶ / OK cambiar · Atrás cerrar"
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setPadding(0, dp(3), 0, dp(10))
        }
        val settingsDivider = View(context).apply {
            setBackgroundColor(Color.argb(38, 255, 255, 255))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(1)
            ).apply {
                bottomMargin = dp(10)
            }
        }
        settingsPanel.addView(settingsHeaderTitle)
        settingsPanel.addView(settingsHeaderHint)
        settingsPanel.addView(settingsDivider)

        settingsRowsContainer = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
        }
        settingsScrollView = ScrollView(context).apply {
            isVerticalScrollBarEnabled = true
            addView(settingsRowsContainer)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        settingsPanel.addView(settingsScrollView)
        container.addView(settingsPanel)

        // Centered "🌙 ¿Sigues viendo?" Modal Card (prevents all-night TV / Fire Stick playback)
        stillWatchingCard = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            visibility = View.GONE
            setPadding(dp(28), dp(24), dp(28), dp(24))
            background = GradientDrawable().apply {
                setColor(Color.argb(246, 13, 16, 26))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(2), Color.parseColor("#F59E0B"))
            }
            layoutParams = FrameLayout.LayoutParams(
                dp(460),
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        }
        val swTitle = TextView(context).apply {
            text = "🌙 ¿Sigues viendo?"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        stillWatchingSubtitle = TextView(context).apply {
            text = "Se detendrá automáticamente en 30s para apagar la pantalla."
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(18))
        }
        val swBtnRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        stillWatchingContinueBtn = createHudButton("▶ Sí, seguir viendo").apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(46)
            ).apply { rightMargin = dp(12) }
            setOnClickListener { confirmStillWatching() }
        }
        stillWatchingSleepBtn = createHudButton("🌙 Detener y dormir").apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(46)
            )
            setOnClickListener { executeSleepShutdown() }
        }
        swBtnRow.addView(stillWatchingContinueBtn)
        swBtnRow.addView(stillWatchingSleepBtn)
        stillWatchingCard.addView(swTitle)
        stillWatchingCard.addView(stillWatchingSubtitle)
        stillWatchingCard.addView(swBtnRow)
        container.addView(stillWatchingCard)

        buildSettingsRows()
        applyAspectMode()
        applyNightDimMode()
        applySubtitleAppearance()
        rebuildHudButtons()
    }

    fun setMetadata(title: String) {
        currentTitle = title.ifBlank { "Reproduciendo" }
        mainHandler.post {
            titleTextView.text = currentTitle
        }
    }

    fun setSkipSegments(introStart: Int, introEnd: Int, creditsStart: Int) {
        mainHandler.post {
            introStartSec = introStart
            introEndSec = introEnd
            creditsStartSec = creditsStart
            introDismissedForCurrent = false
            updateClockAndSubtitles()
        }
    }

    fun setPostCreditsInfo(hasPostCredits: Boolean, startSec: Int, summary: String) {
        mainHandler.post {
            hasPostCreditsScene = hasPostCredits
            postCreditsStartSec = startSec
            postCreditsSummary = summary.trim()
            postCreditsDismissedForCurrent = false
            updateClockAndSubtitles()
        }
    }

    fun setEndCreditsSimilars(similarsJson: String) {
        mainHandler.post {
            val parsed = mutableListOf<EndCreditMovie>()
            if (similarsJson.isNotBlank()) {
                try {
                    val arr = JSONArray(similarsJson)
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val id = obj.optString("imdbId", "").trim()
                        val title = obj.optString("title", "").trim()
                        if (id.isEmpty() || title.isEmpty()) continue
                        parsed.add(
                            EndCreditMovie(
                                imdbId = id,
                                title = title,
                                year = obj.optString("year", ""),
                                rating = obj.optString("rating", ""),
                                posterUrl = obj.optString("posterUrl", ""),
                                badge = obj.optString("badge", "")
                            )
                        )
                    }
                } catch (_: Exception) {
                }
            }
            endCreditMovies = parsed.take(6)
            focusedEndCreditIndex = 0
            if (isEndCreditsVisible) {
                if (endCreditMovies.isEmpty()) {
                    hideEndCreditsPanel(markDismissed = false)
                } else {
                    renderEndCreditsCards()
                }
            }
        }
    }

    fun trimMemoryCaches() {
        posterBitmapCache.clear()
    }

    fun setSeriesData(isSeries: Boolean, season: Int, episode: Int, seasonsJson: String) {
        mainHandler.post {
            isSeriesContent = isSeries
            currentSeason = season.coerceAtLeast(1)
            currentEpisode = episode.coerceAtLeast(1)
            seasonsMap.clear()

            if (isSeries && seasonsJson.isNotBlank()) {
                try {
                    val root = JSONObject(seasonsJson)
                    val keys = root.keys()
                    val parsedKeys = mutableListOf<Int>()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        k.toIntOrNull()?.let { parsedKeys.add(it) }
                    }
                    parsedKeys.sort()
                    for (sNum in parsedKeys) {
                        val arr = root.optJSONArray(sNum.toString()) ?: continue
                        val eps = mutableListOf<EpisodeEntry>()
                        for (i in 0 until arr.length()) {
                            val obj = arr.optJSONObject(i) ?: continue
                            val epNum = obj.optInt("episode", i + 1)
                            val epTitle = obj.optString("title", "Episodio $epNum")
                            val epDur = obj.optString("duration", "")
                            eps.add(EpisodeEntry(epNum, epTitle, epDur))
                        }
                        if (eps.isNotEmpty()) {
                            seasonsMap[sNum] = eps.sortedBy { it.episode }
                        }
                    }
                } catch (_: Exception) {
                }
            }
            if (isSeries && seasonsMap.isEmpty()) {
                val fallbackEps = (1..12).map { EpisodeEntry(it, "Episodio $it", "") }
                seasonsMap[currentSeason] = fallbackEps
            }
            rebuildHudButtons()
        }
    }

    fun updateSubtitlesFromVtt(rawVtt: String) {
        val parsed = parseWebVttOrSrt(rawVtt)
        if (parsed.isEmpty()) return
        mainHandler.post {
            elSitioSubtitleCues = parsed
            // Only overwrite active cues if user is still on El Sitio (Auto), never hijack a manual OpenSubtitles track
            if (selectedSubtitleIndex == 0) {
                subtitleCues = parsed
                refreshHudStyles()
                refreshSettingsPanelStyles()
                updateClockAndSubtitles()
            }
        }
    }

    fun setSubtitleOptions(optionsJson: String) {
        val parsed = mutableListOf<SubtitleTrackOption>()
        if (optionsJson.isNotBlank()) {
            try {
                val arr = JSONArray(optionsJson)
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id", "").trim()
                    val label = obj.optString("label", "").trim()
                    val langCode = obj.optString("langCode", "es").trim()
                    if (id.isEmpty() || label.isEmpty()) continue
                    parsed.add(SubtitleTrackOption(id = id, label = label, langCode = langCode))
                }
            } catch (_: Exception) {
            }
        }
        mainHandler.post {
            val prevSelectedId = externalSubtitleOptions.getOrNull(selectedSubtitleIndex - 1)?.id
            externalSubtitleOptions = parsed.take(12)
            if (prevSelectedId != null) {
                val newIdx = externalSubtitleOptions.indexOfFirst { it.id == prevSelectedId }
                selectedSubtitleIndex = if (newIdx >= 0) newIdx + 1 else 0
                if (selectedSubtitleIndex == 0) {
                    subtitleCues = elSitioSubtitleCues
                    loadingSubtitleOptionId = null
                    failedSubtitleOptionId = null
                }
            } else {
                selectedSubtitleIndex = selectedSubtitleIndex.coerceIn(0, externalSubtitleOptions.size)
            }
            refreshHudStyles()
            refreshSettingsPanelStyles()
        }
    }

    fun applyExternalSubtitleVtt(optionId: String, rawVtt: String) {
        val parsed = if (rawVtt.isNotBlank()) parseWebVttOrSrt(rawVtt) else emptyList()
        if (parsed.isNotEmpty()) {
            cachedExternalSubCues[optionId] = parsed
        }
        mainHandler.post {
            val currentSelected = externalSubtitleOptions.getOrNull(selectedSubtitleIndex - 1)
            if (currentSelected?.id != optionId) return@post
            loadingSubtitleOptionId = null
            if (parsed.isNotEmpty()) {
                failedSubtitleOptionId = null
                subtitleCues = parsed
                subtitleOffsetMs = 0L
                subtitlesEnabled = true
            } else {
                failedSubtitleOptionId = optionId
            }
            refreshHudStyles()
            refreshSettingsPanelStyles()
            updateClockAndSubtitles()
        }
    }

    fun playStream(
        streamUrl: String,
        referer: String,
        origin: String,
        userAgent: String,
        cookie: String,
        tokenName: String,
        tokenValue: String,
        streamOrigin: String,
        startPositionSeconds: Int
    ) {
        val params = StreamLaunchParams(
            streamUrl = streamUrl,
            referer = referer,
            origin = origin,
            userAgent = userAgent,
            cookie = cookie,
            tokenName = tokenName,
            tokenValue = tokenValue,
            streamOrigin = streamOrigin
        )
        mainHandler.post {
            cancelPendingRetry()
            lastStreamParams = params
            silentRetryCount = 0
            lastKnownPositionMs = startPositionSeconds.coerceAtLeast(0) * 1000L
            playStreamInternal(params, startPositionSeconds, isRetry = false)
        }
    }

    private fun playStreamInternal(
        params: StreamLaunchParams,
        startPositionSeconds: Int,
        isRetry: Boolean
    ) {
        releasePlayerOnly()
        isActiveSession = true
        hasRenderedFirstFrame = false
        isDrawerOpen = false
        episodesDrawer.visibility = View.GONE
        isSettingsOpen = false
        settingsPanel.visibility = View.GONE
        hideNextEpisodePrompt(markDismissed = false)
        hideEndCreditsPanel(markDismissed = false)
        hideSkipIntroButton(markDismissed = false)
        if (!isRetry) {
            nextEpisodeDismissedForCurrent = false
            endCreditsDismissedForCurrent = false
            introDismissedForCurrent = false
            availableVideoHeights = emptyList()
            selectedQualityHeight = QUALITY_AUTO_ADAPTIVE
            playbackSpeed = 1.0f
            subtitleOffsetMs = 0L
        }
        isTimelineFocused = false
        scrubPreviewMs = -1L

        currentResolutionText = if (isRetry) "Reconectando HD..." else "Iniciando HD..."
        titleTextView.text = currentTitle.ifBlank { "Reproduciendo" }
        metaBadgeView.text = if (isRetry) {
            "Reconectando señal automáticamente ($silentRetryCount/$MAX_SILENT_RETRIES)..."
        } else {
            "Reproductor Nativo HD · Seleccionando máxima calidad..."
        }
        loadingLabel.text = if (isRetry) {
            "Reconectando señal ($silentRetryCount/$MAX_SILENT_RETRIES)..."
        } else {
            "Cargando video en alta definición..."
        }
        loadingOverlay.visibility = View.VISIBLE
        container.visibility = View.VISIBLE
        container.requestFocus()
        applyAspectMode()
        applyNightDimMode()
        applySubtitleAppearance()
        refreshSettingsPanelStyles()
        rebuildHudButtons()
        setHudVisible(!isRetry)

        val headers = HashMap<String, String>()
        if (params.referer.isNotBlank()) headers["Referer"] = params.referer
        if (params.origin.isNotBlank()) headers["Origin"] = params.origin
        if (params.cookie.isNotBlank()) headers["Cookie"] = params.cookie

        // Reclaim any legacy v1.0.14 disk cache directory asynchronously without blocking playback
        cleanupLegacyDiskCacheAsync(context.applicationContext)

        // Direct native Android HttpURLConnection DataSource (proven fastest & most stable on Fire TV HLS CDNs)
        val httpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent(
                params.userAgent.ifBlank {
                    "Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"
                }
            )
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(12_000)
            .setReadTimeoutMs(15_000)
            .setDefaultRequestProperties(headers)

        // Stamp IP-bound ?token= / ?cast_token= onto static /pl/, /pla/, and /plp/ sub-playlists and segments
        val tokenDataSourceFactory = ResolvingDataSource.Factory(httpFactory) { dataSpec ->
            val reqUri = dataSpec.uri
            val reqOrigin = "${reqUri.scheme}://${reqUri.authority}"
            if (
                params.tokenValue.isNotBlank() &&
                params.streamOrigin.isNotBlank() &&
                reqOrigin.equals(params.streamOrigin, ignoreCase = true) &&
                reqUri.getQueryParameter(params.tokenName).isNullOrEmpty()
            ) {
                val stamped = reqUri.buildUpon()
                    .appendQueryParameter(params.tokenName, params.tokenValue)
                    .build()
                dataSpec.withUri(stamped)
            } else {
                dataSpec
            }
        }

        // Strip prepended JPEG header bytes from El Sitio /plp/ (/staticp/...jpg) MPEG-TS segments
        // on the fly so ExoPlayer's TsExtractor decodes pure hardware video with zero WebView fallback
        val dataSourceFactory = DataSource.Factory {
            PhotoPrependStrippingDataSource(tokenDataSourceFactory.createDataSource())
        }

        // Rate-limit-safe Fire TV LoadControl: stays inside El Sitio's 6-segment (~28s) CDN window
        // so ExoPlayer never trips HTTP 429 throttling, with fast 1.5s start and solid 4.0s rebuffer recovery
        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(15_000, 28_000, 1_500, 4_000)
            .setBackBuffer(0, false)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()

        // Smooth Adaptive Bitrate: start at crisp 1080p (12 Mbps initial) with 30% headroom (0.70f)
        // so CDN/Wi-Fi dips step down cleanly instead of freezing
        val bandwidthMeter = DefaultBandwidthMeter.Builder(context)
            .setInitialBitrateEstimate(12_000_000L)
            .build()
        val adaptiveFactory = AdaptiveTrackSelection.Factory(
            10_000,
            12_000,
            15_000,
            0.70f
        )
        val selector = DefaultTrackSelector(context, adaptiveFactory)
        trackSelector = selector
        applyQualitySelectionToSelector()

        val retryPolicy = DefaultLoadErrorHandlingPolicy(4)
        val renderersFactory = DefaultRenderersFactory(context)
            .setEnableDecoderFallback(true)
        val mediaSourceFactory = DefaultMediaSourceFactory(dataSourceFactory)
            .setLoadErrorHandlingPolicy(retryPolicy)
        val player = ExoPlayer.Builder(context, renderersFactory)
            .setMediaSourceFactory(mediaSourceFactory)
            .setTrackSelector(selector)
            .setBandwidthMeter(bandwidthMeter)
            .setLoadControl(loadControl)
            .build()

        exoPlayer = player
        playerView.player = player
        player.setPlaybackSpeed(playbackSpeed)

        currentAudioSessionId = player.audioSessionId
        applyAudioBoost()

        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                when (playbackState) {
                    Player.STATE_BUFFERING -> {
                        loadingOverlay.visibility = if (hasRenderedFirstFrame) View.GONE else View.VISIBLE
                    }
                    Player.STATE_READY -> {
                        loadingOverlay.visibility = View.GONE
                        refreshHudStyles()
                        if (player.isPlaying) {
                            scheduleHudAutoHide()
                        }
                    }
                    Player.STATE_ENDED -> {
                        loadingOverlay.visibility = View.GONE
                        updateScreenWakeLock(false)
                        emitProgressNow()
                        // If Sleep Timer was set to "Fin de este video", sleep immediately now
                        if (sleepTimerMode == 4) {
                            executeSleepShutdown()
                            return
                        }
                        if (isSeriesContent && !nextEpisodeDismissedForCurrent && findNextEpisodeTarget() != null) {
                            if (stillWatchingLimit > 0 && consecutiveAutoEpisodes + 1 >= stillWatchingLimit) {
                                showStillWatchingPrompt()
                            } else if (!isNextEpisodePromptVisible) {
                                showNextEpisodePrompt(initialSeconds = 10)
                            }
                        } else {
                            if (!isSeriesContent && !endCreditsDismissedForCurrent && endCreditMovies.isNotEmpty()) {
                                if (!isEndCreditsVisible) {
                                    showEndCreditsPanel()
                                }
                            } else {
                                setHudVisible(true)
                            }
                            // Auto-close player after 90s of post-ending inactivity so Fire TV enters sleep & turns off TV
                            mainHandler.removeCallbacks(endedIdleAutoCloseRunnable)
                            mainHandler.postDelayed(endedIdleAutoCloseRunnable, 90_000L)
                        }
                    }
                    else -> Unit
                }
            }

            override fun onRenderedFirstFrame() {
                hasRenderedFirstFrame = true
                silentRetryCount = 0
                loadingOverlay.visibility = View.GONE
                updateScreenWakeLock(exoPlayer?.isPlaying == true && !isStillWatchingVisible)
                scheduleHudAutoHide()
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                updateScreenWakeLock(isPlaying && isActiveSession && !isStillWatchingVisible)
                refreshHudStyles()
                if (isPlaying) {
                    mainHandler.removeCallbacks(endedIdleAutoCloseRunnable)
                    scheduleHudAutoHide()
                } else {
                    mainHandler.removeCallbacks(hideHudRunnable)
                }
                emitProgressNow()
            }

            override fun onVideoSizeChanged(videoSize: VideoSize) {
                if (videoSize.width > 0 && videoSize.height > 0) {
                    currentResolutionText = "${videoSize.height}p HD"
                    updateMetaBadge()
                }
            }

            override fun onTracksChanged(tracks: Tracks) {
                val heights = linkedSetOf<Int>()
                for (group in tracks.groups) {
                    if (group.type == C.TRACK_TYPE_VIDEO) {
                        for (i in 0 until group.length) {
                            val h = group.getTrackFormat(i).height
                            if (h >= 240) {
                                heights.add(h)
                            }
                        }
                    }
                }
                val sorted = heights.sortedDescending()
                if (sorted != availableVideoHeights) {
                    availableVideoHeights = sorted
                    refreshSettingsPanelStyles()
                }
            }

            override fun onAudioSessionIdChanged(audioSessionId: Int) {
                if (audioSessionId != currentAudioSessionId) {
                    releaseLoudnessEnhancer()
                    currentAudioSessionId = audioSessionId
                    applyAudioBoost()
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                val isTransientNetwork =
                    error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
                        error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
                        error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW

                val retryParams = lastStreamParams
                if (
                    hasRenderedFirstFrame &&
                    isTransientNetwork &&
                    silentRetryCount < MAX_SILENT_RETRIES &&
                    retryParams != null &&
                    isActiveSession
                ) {
                    silentRetryCount++
                    val resumeSec = (lastKnownPositionMs / 1000L).toInt().coerceAtLeast(0)
                    loadingLabel.text = "Reconectando señal..."
                    loadingOverlay.visibility = View.VISIBLE
                    releasePlayerOnly()
                    cancelPendingRetry()
                    val r = Runnable {
                        if (isActiveSession) {
                            playStreamInternal(retryParams, resumeSec, isRetry = true)
                        }
                    }
                    pendingRetryRunnable = r
                    mainHandler.postDelayed(r, 700L)
                    return
                }

                val reason = error.errorCodeName
                stopAndHide(clearSubtitles = false)
                callbacks.onFallbackToWebView(reason)
            }
        })

        val mediaItemBuilder = MediaItem.Builder()
            .setUri(Uri.parse(params.streamUrl))
        val lowerUrl = params.streamUrl.lowercase()
        val isHlsStream = !lowerUrl.contains(".mp4") && (
            lowerUrl.contains(".m3u8") ||
                lowerUrl.contains("/pl/") ||
                lowerUrl.contains("/pla/") ||
                lowerUrl.contains("/plp/") ||
                lowerUrl.contains("/pls/") ||
                lowerUrl.contains("/plc/") ||
                lowerUrl.contains("/plac/") ||
                lowerUrl.contains("/pli/") ||
                lowerUrl.contains("/plai/") ||
                lowerUrl.contains("/hls/")
            )
        if (isHlsStream) {
            mediaItemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8)
        }
        val builtItem = mediaItemBuilder.build()
        if (isHlsStream) {
            val hlsSource = HlsMediaSource.Factory(dataSourceFactory)
                .setAllowChunklessPreparation(true)
                .setLoadErrorHandlingPolicy(retryPolicy)
                .createMediaSource(builtItem)
            player.setMediaSource(hlsSource)
        } else {
            player.setMediaItem(builtItem)
        }
        if (startPositionSeconds > 10) {
            player.seekTo(startPositionSeconds * 1000L)
        }
        player.playWhenReady = true
        player.prepare()

        mainHandler.removeCallbacks(tickerRunnable)
        mainHandler.removeCallbacks(progressSyncRunnable)
        mainHandler.post(tickerRunnable)
        mainHandler.postDelayed(progressSyncRunnable, 15_000L)
    }

    private fun cancelPendingRetry() {
        pendingRetryRunnable?.let { mainHandler.removeCallbacks(it) }
        pendingRetryRunnable = null
    }

    fun stopAndHide(clearSubtitles: Boolean = true) {
        mainHandler.post {
            cancelPendingRetry()
            if (isActiveSession) {
                emitProgressNow()
            }
            isActiveSession = false
            hasRenderedFirstFrame = false
            isDrawerOpen = false
            isSettingsOpen = false
            isTimelineFocused = false
            scrubPreviewMs = -1L
            hideNextEpisodePrompt(markDismissed = false)
            hideEndCreditsPanel(markDismissed = false)
            hideSkipIntroButton(markDismissed = false)
            hidePostCreditsButton(markDismissed = false)
            hideStillWatchingPrompt()
            nextEpisodeDismissedForCurrent = false
            endCreditsDismissedForCurrent = false
            introDismissedForCurrent = false
            postCreditsDismissedForCurrent = false
            mainHandler.removeCallbacks(hideHudRunnable)
            mainHandler.removeCallbacks(tickerRunnable)
            mainHandler.removeCallbacks(progressSyncRunnable)
            mainHandler.removeCallbacks(endedIdleAutoCloseRunnable)
            updateScreenWakeLock(false)
            releasePlayerOnly()
            if (clearSubtitles) {
                subtitleCues = emptyList()
                elSitioSubtitleCues = emptyList()
                selectedSubtitleIndex = 0
                loadingSubtitleOptionId = null
                failedSubtitleOptionId = null
                cachedExternalSubCues.clear()
                hasPostCreditsScene = false
                postCreditsStartSec = -1
                postCreditsSummary = ""
            }
            subtitleView.visibility = View.GONE
            loadingOverlay.visibility = View.GONE
            episodesDrawer.visibility = View.GONE
            settingsPanel.visibility = View.GONE
            nextEpisodeCard.visibility = View.GONE
            endCreditsPanel.visibility = View.GONE
            skipIntroButton.visibility = View.GONE
            skipToPostCreditsButton.visibility = View.GONE
            stillWatchingCard.visibility = View.GONE
            hudOverlay.visibility = View.GONE
            isHudVisible = false
            container.visibility = View.GONE
        }
    }

    private fun updateScreenWakeLock(shouldKeepOn: Boolean) {
        if (playerView.keepScreenOn != shouldKeepOn) {
            playerView.keepScreenOn = shouldKeepOn
        }
        callbacks.onPlaybackWakeLockChanged(shouldKeepOn)
    }

    private fun executeSleepShutdown() {
        val player = exoPlayer
        val posSec = ((player?.currentPosition ?: lastKnownPositionMs) / 1000L).toInt().coerceAtLeast(0)
        val durSec = ((player?.duration ?: 0L).coerceAtLeast(0L) / 1000L).toInt()
        sleepTimerMode = 0
        sleepTimerDeadlineMs = 0L
        consecutiveAutoEpisodes = 0
        stopAndHide(clearSubtitles = true)
        callbacks.onRequestClosePlayer(posSec, durSec)
    }

    private fun showStillWatchingPrompt() {
        isStillWatchingVisible = true
        stillWatchingCountdownSec = 30
        stillWatchingFocusedBtn = 0
        exoPlayer?.pause()
        updateScreenWakeLock(false)
        hideNextEpisodePrompt(markDismissed = false)
        hideEndCreditsPanel(markDismissed = false)
        hideSkipIntroButton(markDismissed = false)
        hidePostCreditsButton(markDismissed = false)
        setHudVisible(false)
        updateStillWatchingUi()
        stillWatchingCard.visibility = View.VISIBLE
        mainHandler.removeCallbacks(stillWatchingCountdownRunnable)
        mainHandler.postDelayed(stillWatchingCountdownRunnable, 1000L)
    }

    private fun hideStillWatchingPrompt() {
        isStillWatchingVisible = false
        mainHandler.removeCallbacks(stillWatchingCountdownRunnable)
        stillWatchingCard.visibility = View.GONE
    }

    private fun confirmStillWatching() {
        consecutiveAutoEpisodes = 0
        hideStillWatchingPrompt()
        if (isSeriesContent && findNextEpisodeTarget() != null) {
            triggerNextEpisode(isAutoAdvance = false)
        } else {
            exoPlayer?.play()
        }
    }

    private fun updateStillWatchingUi() {
        stillWatchingSubtitle.text =
            "Llevas $stillWatchingLimit episodios seguidos sin actividad.\nSe detendrá en ${stillWatchingCountdownSec}s para apagar la pantalla."
        val contFocused = stillWatchingFocusedBtn == 0
        val sleepFocused = stillWatchingFocusedBtn == 1
        stillWatchingContinueBtn.background = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            if (contFocused) {
                setColor(Color.parseColor("#F59E0B"))
                setStroke(dp(3), Color.WHITE)
            } else {
                setColor(Color.argb(190, 22, 27, 42))
                setStroke(dp(1), Color.argb(65, 255, 255, 255))
            }
        }
        stillWatchingContinueBtn.setTextColor(if (contFocused) Color.parseColor("#090A0F") else Color.WHITE)

        stillWatchingSleepBtn.background = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            if (sleepFocused) {
                setColor(Color.parseColor("#F59E0B"))
                setStroke(dp(3), Color.WHITE)
            } else {
                setColor(Color.argb(190, 22, 27, 42))
                setStroke(dp(1), Color.argb(65, 255, 255, 255))
            }
        }
        stillWatchingSleepBtn.setTextColor(if (sleepFocused) Color.parseColor("#090A0F") else Color.WHITE)
    }

    // =========================================================================
    // SKIP INTRO FLOATING PILL (TheIntroDB + AniSkip)
    // =========================================================================

    private fun showSkipIntroButton() {
        isSkipIntroVisible = true
        updateSkipIntroMargin()
        skipIntroButton.visibility = View.VISIBLE
    }

    private fun hideSkipIntroButton(markDismissed: Boolean) {
        if (markDismissed) {
            introDismissedForCurrent = true
        }
        isSkipIntroVisible = false
        skipIntroButton.visibility = View.GONE
    }

    private fun performSkipIntro() {
        val targetSec = introEndSec
        hideSkipIntroButton(markDismissed = true)
        if (targetSec > 0) {
            exoPlayer?.seekTo(targetSec * 1000L)
            updateClockAndSubtitles()
        }
    }

    private fun updateSkipIntroMargin() {
        val lp = skipIntroButton.layoutParams as? FrameLayout.LayoutParams ?: return
        val desiredBottom = if (isHudVisible) dp(152) else dp(42)
        if (lp.bottomMargin != desiredBottom) {
            lp.bottomMargin = desiredBottom
            skipIntroButton.layoutParams = lp
        }
    }

    // =========================================================================
    // POST-CREDITS JUMP / ALERT FLOATING PILL (TheIntroDB v2 + IntroDB + IMDb)
    // =========================================================================

    private fun showPostCreditsButton(jumpable: Boolean) {
        isPostCreditsPromptVisible = true
        isPostCreditsJumpable = jumpable
        if (jumpable) {
            skipToPostCreditsButton.text = "⏭ Saltar a escena post-créditos  (OK)"
            skipToPostCreditsButton.setTextColor(Color.parseColor("#090A0F"))
            skipToPostCreditsButton.background = GradientDrawable().apply {
                setColor(Color.parseColor("#F59E0B"))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(3), Color.WHITE)
            }
        } else {
            skipToPostCreditsButton.text = "🎬 ¡Quédate! Tiene escena post-créditos  (Atrás: ocultar)"
            skipToPostCreditsButton.setTextColor(Color.parseColor("#FDE68A"))
            skipToPostCreditsButton.background = GradientDrawable().apply {
                setColor(Color.argb(235, 17, 20, 32))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(2), Color.parseColor("#F59E0B"))
            }
        }
        updatePostCreditsMargin()
        skipToPostCreditsButton.visibility = View.VISIBLE
    }

    private fun hidePostCreditsButton(markDismissed: Boolean) {
        if (markDismissed) {
            postCreditsDismissedForCurrent = true
        }
        isPostCreditsPromptVisible = false
        isPostCreditsJumpable = false
        skipToPostCreditsButton.visibility = View.GONE
    }

    private fun performSkipToPostCredits() {
        val targetSec = postCreditsStartSec
        hidePostCreditsButton(markDismissed = true)
        if (targetSec > 180) {
            exoPlayer?.seekTo(targetSec * 1000L)
            updateClockAndSubtitles()
        }
    }

    private fun updatePostCreditsMargin() {
        val lp = skipToPostCreditsButton.layoutParams as? FrameLayout.LayoutParams ?: return
        val desiredBottom = if (isHudVisible) dp(152) else dp(42)
        if (lp.bottomMargin != desiredBottom) {
            lp.bottomMargin = desiredBottom
            skipToPostCreditsButton.layoutParams = lp
        }
    }

    // =========================================================================
    // END-CREDITS "A CONTINUACIÓN · SIMILARES" STRIP FOR MOVIES (SAGA-NEXT FIRST)
    // =========================================================================

    private fun showEndCreditsPanel() {
        if (endCreditMovies.isEmpty()) return
        hidePostCreditsButton(markDismissed = false)
        isEndCreditsVisible = true
        focusedEndCreditIndex = focusedEndCreditIndex.coerceIn(0, endCreditMovies.lastIndex)
        hudOverlay.visibility = View.GONE
        isHudVisible = false
        renderEndCreditsCards()
        endCreditsPanel.visibility = View.VISIBLE
        updateSubtitleMargin()
    }

    private fun hideEndCreditsPanel(markDismissed: Boolean) {
        if (markDismissed) {
            endCreditsDismissedForCurrent = true
        }
        isEndCreditsVisible = false
        endCreditsPanel.visibility = View.GONE
        updateSubtitleMargin()
    }

    private fun renderEndCreditsCards() {
        endCreditsRow.removeAllViews()
        endCreditsCardViews.clear()

        endCreditMovies.forEachIndexed { idx, movie ->
            val card = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(8), dp(8), dp(8), dp(8))
                isClickable = true
                layoutParams = LinearLayout.LayoutParams(dp(146), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    if (idx > 0) leftMargin = dp(12)
                }
                setOnClickListener {
                    selectEndCreditMovie(movie)
                }
            }

            val posterFrame = FrameLayout(context).apply {
                layoutParams = LinearLayout.LayoutParams(dp(130), dp(185))
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#141826"))
                    cornerRadius = dp(10).toFloat()
                }
            }

            val posterImg = ImageView(context).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            }
            posterFrame.addView(posterImg)
            loadPosterIntoImageView(movie.posterUrl, posterImg)

            if (movie.badge.isNotBlank()) {
                val badgeView = TextView(context).apply {
                    text = movie.badge
                    setTextColor(Color.parseColor("#090A0F"))
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 9f)
                    typeface = Typeface.DEFAULT_BOLD
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                    setPadding(dp(6), dp(3), dp(6), dp(3))
                    background = GradientDrawable().apply {
                        setColor(Color.parseColor("#F59E0B"))
                        cornerRadius = dp(6).toFloat()
                    }
                    layoutParams = FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        Gravity.TOP or Gravity.START
                    ).apply {
                        leftMargin = dp(6)
                        topMargin = dp(6)
                        rightMargin = dp(6)
                    }
                }
                posterFrame.addView(badgeView)
            }

            val titleTv = TextView(context).apply {
                text = movie.title
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                typeface = Typeface.DEFAULT_BOLD
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
                setPadding(dp(2), dp(6), dp(2), 0)
            }

            val metaTv = TextView(context).apply {
                val metaParts = mutableListOf<String>()
                if (movie.year.isNotBlank()) metaParts.add(movie.year)
                if (movie.rating.isNotBlank()) metaParts.add("★ ${movie.rating}")
                text = metaParts.joinToString(" · ")
                setTextColor(Color.parseColor("#94A3B8"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
                maxLines = 1
                setPadding(dp(2), dp(2), dp(2), 0)
            }

            card.addView(posterFrame)
            card.addView(titleTv)
            card.addView(metaTv)
            endCreditsRow.addView(card)
            endCreditsCardViews.add(movie to card)
        }
        refreshEndCreditsStyles()
    }

    private fun refreshEndCreditsStyles() {
        endCreditsCardViews.forEachIndexed { idx, (_, card) ->
            val isFocused = idx == focusedEndCreditIndex
            card.background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                if (isFocused) {
                    setColor(Color.argb(65, 245, 158, 11))
                    setStroke(dp(3), Color.parseColor("#FDE047"))
                } else {
                    setColor(Color.argb(175, 18, 22, 35))
                    setStroke(dp(1), Color.argb(40, 255, 255, 255))
                }
            }
        }
        val focusedCard = endCreditsCardViews.getOrNull(focusedEndCreditIndex)?.second ?: return
        endCreditsScroll.post {
            val targetLeft = focusedCard.left
            val targetRight = focusedCard.right
            val scrollX = endCreditsScroll.scrollX
            val width = endCreditsScroll.width
            if (targetLeft < scrollX) {
                endCreditsScroll.smoothScrollTo((targetLeft - dp(16)).coerceAtLeast(0), 0)
            } else if (targetRight > scrollX + width) {
                endCreditsScroll.smoothScrollTo((targetRight - width + dp(16)).coerceAtLeast(0), 0)
            }
        }
    }

    private fun selectEndCreditMovie(movie: EndCreditMovie) {
        hideEndCreditsPanel(markDismissed = false)
        stopAndHide(clearSubtitles = true)
        callbacks.onSelectSimilarMovie(movie.imdbId)
    }

    private fun loadPosterIntoImageView(url: String, imageView: ImageView) {
        if (url.isBlank()) return
        posterBitmapCache[url]?.let { bmp ->
            imageView.setImageBitmap(bmp)
            return
        }
        imageView.tag = url
        posterExecutor.execute {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6_000
                    readTimeout = 8_000
                    setRequestProperty("User-Agent", "CineStreamVault/1.0.14")
                }
                if (conn.responseCode in 200..299) {
                    val opts = BitmapFactory.Options().apply {
                        inSampleSize = 2
                    }
                    val bmp = conn.inputStream.use { BitmapFactory.decodeStream(it, null, opts) }
                    if (bmp != null) {
                        if (posterBitmapCache.size > 24) {
                            posterBitmapCache.clear()
                        }
                        posterBitmapCache[url] = bmp
                        mainHandler.post {
                            if (imageView.tag == url) {
                                imageView.setImageBitmap(bmp)
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                conn?.disconnect()
            }
        }
    }

    // =========================================================================
    // SETTINGS PANEL (Quality, Speed, Aspect, Audio+, Night Mode, Subtitles)
    // =========================================================================

    private fun buildSettingsRows() {
        settingsRowsContainer.removeAllViews()
        settingsRows.clear()

        val rowDefs = listOf(
            "quality" to "Calidad de video",
            "speed" to "Velocidad",
            "aspect" to "Formato de imagen",
            "audio_boost" to "Audio+ (Potenciador)",
            "night_mode" to "Modo Noche (Brillo)",
            "sleep_timer" to "Temporizador dormir",
            "still_watching" to "¿Sigues viendo?",
            "subs_toggle" to "Subtítulos",
            "subs_track" to "Versión subtítulo",
            "subs_size" to "Tamaño subtítulos",
            "subs_color" to "Color subtítulos",
            "subs_bg" to "Fondo subtítulos",
            "subs_pos" to "Posición subtítulos",
            "subs_sync" to "Desfase subtítulos"
        )

        rowDefs.forEachIndexed { idx, (id, title) ->
            val rowBox = LinearLayout(context).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(14), dp(11), dp(14), dp(11))
                isClickable = true
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    if (idx > 0) topMargin = dp(6)
                }
                setOnClickListener {
                    focusedSettingsIndex = idx
                    adjustSettingsRow(id, 1)
                }
            }
            val labelView = TextView(context).apply {
                text = title
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                typeface = Typeface.DEFAULT_BOLD
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            val valueView = TextView(context).apply {
                text = ""
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.END
            }
            rowBox.addView(labelView)
            rowBox.addView(valueView)
            settingsRowsContainer.addView(rowBox)
            settingsRows.add(SettingsRowViews(id, rowBox, labelView, valueView))
        }
        refreshSettingsPanelStyles()
    }

    private fun openSettingsPanel(initialRowId: String? = null) {
        isSettingsOpen = true
        isDrawerOpen = false
        episodesDrawer.visibility = View.GONE
        hideEndCreditsPanel(markDismissed = false)
        isTimelineFocused = false
        scrubPreviewMs = -1L
        mainHandler.removeCallbacks(hideHudRunnable)
        hudOverlay.visibility = View.GONE
        isHudVisible = false
        if (initialRowId != null) {
            val idx = settingsRows.indexOfFirst { it.id == initialRowId }
            if (idx >= 0) {
                focusedSettingsIndex = idx
            }
        }
        focusedSettingsIndex = focusedSettingsIndex.coerceIn(0, (settingsRows.size - 1).coerceAtLeast(0))
        refreshSettingsPanelStyles()
        settingsPanel.visibility = View.VISIBLE
        scrollFocusedSettingsRowIntoView()
        updateSubtitleMargin()
    }

    private fun closeSettingsPanel() {
        isSettingsOpen = false
        settingsPanel.visibility = View.GONE
        updateSubtitleMargin()
        if (exoPlayer?.isPlaying != true) {
            setHudVisible(true)
        }
    }

    private fun handleSettingsKeyEvent(code: Int): Boolean {
        when (code) {
            KeyEvent.KEYCODE_BACK -> {
                closeSettingsPanel()
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP -> {
                if (focusedSettingsIndex > 0) {
                    focusedSettingsIndex--
                    refreshSettingsPanelStyles()
                    scrollFocusedSettingsRowIntoView()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                if (focusedSettingsIndex < settingsRows.size - 1) {
                    focusedSettingsIndex++
                    refreshSettingsPanelStyles()
                    scrollFocusedSettingsRowIntoView()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                val row = settingsRows.getOrNull(focusedSettingsIndex) ?: return true
                adjustSettingsRow(row.id, -1)
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                val row = settingsRows.getOrNull(focusedSettingsIndex) ?: return true
                adjustSettingsRow(row.id, 1)
                return true
            }
        }
        return true
    }

    private fun getQualityOptions(): List<Int> {
        val list = mutableListOf(QUALITY_AUTO_MAX, QUALITY_AUTO_ADAPTIVE)
        val heights = if (availableVideoHeights.isNotEmpty()) {
            availableVideoHeights
        } else {
            listOf(1080, 720, 480)
        }
        list.addAll(heights)
        return list.distinct()
    }

    private fun adjustSettingsRow(id: String, delta: Int) {
        when (id) {
            "quality" -> {
                val opts = getQualityOptions()
                val curIdx = opts.indexOf(selectedQualityHeight).let { if (it < 0) 0 else it }
                val nextIdx = (curIdx + delta + opts.size) % opts.size
                selectedQualityHeight = opts[nextIdx]
                applyQualitySelectionToSelector()
            }
            "speed" -> {
                val curIdx = SPEED_OPTIONS.indexOfFirst { kotlin.math.abs(it - playbackSpeed) < 0.01f }
                    .let { if (it < 0) 2 else it }
                val nextIdx = (curIdx + delta + SPEED_OPTIONS.size) % SPEED_OPTIONS.size
                playbackSpeed = SPEED_OPTIONS[nextIdx]
                exoPlayer?.setPlaybackSpeed(playbackSpeed)
            }
            "aspect" -> {
                aspectMode = (aspectMode + delta + 3) % 3
                prefs.edit().putInt(PREF_ASPECT_MODE, aspectMode).apply()
                applyAspectMode()
            }
            "audio_boost" -> {
                audioBoostLevel = (audioBoostLevel + delta + AUDIO_BOOST_MB.size) % AUDIO_BOOST_MB.size
                prefs.edit().putInt(PREF_AUDIO_BOOST, audioBoostLevel).apply()
                applyAudioBoost()
            }
            "night_mode" -> {
                nightDimLevel = (nightDimLevel + delta + NIGHT_DIM_ALPHAS.size) % NIGHT_DIM_ALPHAS.size
                prefs.edit().putInt(PREF_NIGHT_DIM, nightDimLevel).apply()
                applyNightDimMode()
            }
            "sleep_timer" -> {
                sleepTimerMode = (sleepTimerMode + delta + SLEEP_TIMER_MINUTES.size) % SLEEP_TIMER_MINUTES.size
                val mins = SLEEP_TIMER_MINUTES[sleepTimerMode]
                sleepTimerDeadlineMs = if (mins > 0) {
                    System.currentTimeMillis() + mins * 60_000L
                } else {
                    0L
                }
            }
            "still_watching" -> {
                val curIdx = STILL_WATCHING_OPTIONS.indexOf(stillWatchingLimit).let { if (it < 0) 2 else it }
                val nextIdx = (curIdx + delta + STILL_WATCHING_OPTIONS.size) % STILL_WATCHING_OPTIONS.size
                stillWatchingLimit = STILL_WATCHING_OPTIONS[nextIdx]
                prefs.edit().putInt(PREF_STILL_WATCHING_LIMIT, stillWatchingLimit).apply()
            }
            "subs_toggle" -> {
                subtitlesEnabled = !subtitlesEnabled
                updateClockAndSubtitles()
            }
            "subs_track" -> {
                val totalOptions = 1 + externalSubtitleOptions.size
                if (totalOptions > 1) {
                    selectedSubtitleIndex = (selectedSubtitleIndex + delta + totalOptions) % totalOptions
                    if (selectedSubtitleIndex == 0) {
                        loadingSubtitleOptionId = null
                        failedSubtitleOptionId = null
                        subtitleCues = elSitioSubtitleCues
                        subtitleOffsetMs = 0L
                        subtitlesEnabled = true
                        updateClockAndSubtitles()
                    } else {
                        val opt = externalSubtitleOptions.getOrNull(selectedSubtitleIndex - 1)
                        if (opt != null) {
                            val cached = cachedExternalSubCues[opt.id]
                            if (cached != null && cached.isNotEmpty()) {
                                loadingSubtitleOptionId = null
                                failedSubtitleOptionId = null
                                subtitleCues = cached
                                subtitleOffsetMs = 0L
                                subtitlesEnabled = true
                                updateClockAndSubtitles()
                            } else {
                                loadingSubtitleOptionId = opt.id
                                failedSubtitleOptionId = null
                                subtitlesEnabled = true
                                callbacks.onSelectSubtitleOption(opt.id)
                            }
                        }
                    }
                }
            }
            "subs_size" -> {
                subtitleSizeLevel = (subtitleSizeLevel + delta + SUBTITLE_SIZE_SP.size) % SUBTITLE_SIZE_SP.size
                prefs.edit().putInt(PREF_SUBTITLE_SIZE, subtitleSizeLevel).apply()
                applySubtitleAppearance()
            }
            "subs_color" -> {
                val curIdx = SUBTITLE_COLOR_IDS.indexOf(subtitleColorId).let { if (it < 0) 0 else it }
                subtitleColorId = SUBTITLE_COLOR_IDS[(curIdx + delta + SUBTITLE_COLOR_IDS.size) % SUBTITLE_COLOR_IDS.size]
                prefs.edit().putString(PREF_SUBTITLE_COLOR, subtitleColorId).apply()
                applySubtitleAppearance()
            }
            "subs_bg" -> {
                val curIdx = SUBTITLE_BG_IDS.indexOf(subtitleBgId).let { if (it < 0) 0 else it }
                subtitleBgId = SUBTITLE_BG_IDS[(curIdx + delta + SUBTITLE_BG_IDS.size) % SUBTITLE_BG_IDS.size]
                prefs.edit().putString(PREF_SUBTITLE_BG, subtitleBgId).apply()
                applySubtitleAppearance()
            }
            "subs_pos" -> {
                val curIdx = SUBTITLE_POS_IDS.indexOf(subtitlePosId).let { if (it < 0) 0 else it }
                subtitlePosId = SUBTITLE_POS_IDS[(curIdx + delta + SUBTITLE_POS_IDS.size) % SUBTITLE_POS_IDS.size]
                prefs.edit().putString(PREF_SUBTITLE_POS, subtitlePosId).apply()
                applySubtitleAppearance()
            }
            "subs_sync" -> {
                subtitleOffsetMs = (subtitleOffsetMs + delta * 500L).coerceIn(-5000L, 5000L)
                updateClockAndSubtitles()
            }
        }
        updateMetaBadge()
        refreshHudStyles()
        refreshSettingsPanelStyles()
    }

    private fun refreshSettingsPanelStyles() {
        settingsRows.forEachIndexed { idx, row ->
            val isFocused = idx == focusedSettingsIndex
            val valueText = when (row.id) {
                "quality" -> when (selectedQualityHeight) {
                    QUALITY_AUTO_MAX -> "Auto (Máx HD)"
                    QUALITY_AUTO_ADAPTIVE -> "Auto (Fluido)"
                    else -> "${selectedQualityHeight}p"
                }
                "speed" -> when {
                    kotlin.math.abs(playbackSpeed - 1.0f) < 0.01f -> "1x (Normal)"
                    playbackSpeed % 1.0f == 0f -> "${playbackSpeed.toInt()}x"
                    else -> "${playbackSpeed}x"
                }
                "aspect" -> when (aspectMode) {
                    1 -> "Rellenar (Zoom)"
                    2 -> "Estirar"
                    else -> "Ajustar"
                }
                "audio_boost" -> when (audioBoostLevel) {
                    1 -> "Medio (+4 dB)"
                    2 -> "Alto (+8 dB)"
                    3 -> "Máximo (+12 dB)"
                    else -> "Desactivado"
                }
                "night_mode" -> when (nightDimLevel) {
                    1 -> "Suave (-20%)"
                    2 -> "Noche (-40%)"
                    3 -> "Oscuro (-60%)"
                    else -> "Normal (100%)"
                }
                "sleep_timer" -> when (sleepTimerMode) {
                    1, 2, 3 -> {
                        val remMins = ((sleepTimerDeadlineMs - System.currentTimeMillis()).coerceAtLeast(0L) / 60_000L + 1L).toInt()
                        "🌙 $remMins min"
                    }
                    4 -> "🌙 Al terminar"
                    else -> "Desactivado"
                }
                "still_watching" -> when (stillWatchingLimit) {
                    2 -> "Cada 2 ep."
                    3 -> "Cada 3 ep."
                    else -> "Desactivado"
                }
                "subs_toggle" -> if (subtitlesEnabled) "Activados" else "Desactivados"
                "subs_track" -> when {
                    selectedSubtitleIndex == 0 -> {
                        if (externalSubtitleOptions.isNotEmpty()) {
                            "El Sitio (${externalSubtitleOptions.size} más)"
                        } else {
                            "El Sitio (Auto)"
                        }
                    }
                    else -> {
                        val opt = externalSubtitleOptions.getOrNull(selectedSubtitleIndex - 1)
                        when {
                            opt == null -> "El Sitio (Auto)"
                            loadingSubtitleOptionId == opt.id -> "Cargando..."
                            failedSubtitleOptionId == opt.id -> "Error · prueba ▶"
                            else -> opt.label
                        }
                    }
                }
                "subs_size" -> when (subtitleSizeLevel) {
                    0 -> "Normal"
                    2 -> "Gigante TV"
                    else -> "Grande"
                }
                "subs_color" -> when (subtitleColorId) {
                    "yellow" -> "Amarillo cine"
                    "amber" -> "Ámbar"
                    "cyan" -> "Cian"
                    "green" -> "Verde"
                    else -> "Blanco"
                }
                "subs_bg" -> when (subtitleBgId) {
                    "solid" -> "Sólido (96%)"
                    "subtle" -> "Suave (45%)"
                    "none" -> "Sin fondo"
                    else -> "Oscuro (80%)"
                }
                "subs_pos" -> when (subtitlePosId) {
                    "raised" -> "Elevado"
                    "top" -> "Arriba"
                    else -> "Abajo"
                }
                "subs_sync" -> {
                    val secs = subtitleOffsetMs / 1000.0
                    when {
                        subtitleOffsetMs > 0L -> String.format(Locale.US, "+%.1fs", secs)
                        subtitleOffsetMs < 0L -> String.format(Locale.US, "%.1fs", secs)
                        else -> "0.0s"
                    }
                }
                else -> ""
            }
            row.valueView.text = if (isFocused) "◀ $valueText ▶" else "$valueText ›"
            row.container.background = GradientDrawable().apply {
                cornerRadius = dp(10).toFloat()
                if (isFocused) {
                    setColor(Color.parseColor("#F59E0B"))
                    setStroke(dp(2), Color.WHITE)
                } else {
                    setColor(Color.argb(150, 22, 27, 42))
                    setStroke(dp(1), Color.argb(35, 255, 255, 255))
                }
            }
            row.labelView.setTextColor(if (isFocused) Color.parseColor("#090A0F") else Color.WHITE)
            row.valueView.setTextColor(if (isFocused) Color.parseColor("#090A0F") else Color.parseColor("#FBBF24"))
        }
    }

    private fun scrollFocusedSettingsRowIntoView() {
        val target = settingsRows.getOrNull(focusedSettingsIndex)?.container ?: return
        settingsScrollView.post {
            val targetTop = target.top
            val targetBottom = target.bottom
            val scrollY = settingsScrollView.scrollY
            val height = settingsScrollView.height
            if (targetTop < scrollY) {
                settingsScrollView.smoothScrollTo(0, (targetTop - dp(8)).coerceAtLeast(0))
            } else if (targetBottom > scrollY + height) {
                settingsScrollView.smoothScrollTo(0, (targetBottom - height + dp(8)).coerceAtLeast(0))
            }
        }
    }

    private fun applyQualitySelectionToSelector() {
        val sel = trackSelector ?: return
        val builder = sel.buildUponParameters()
        when (selectedQualityHeight) {
            QUALITY_AUTO_MAX -> {
                builder.clearVideoSizeConstraints()
                builder.setForceHighestSupportedBitrate(true)
            }
            QUALITY_AUTO_ADAPTIVE -> {
                builder.clearVideoSizeConstraints()
                builder.setForceHighestSupportedBitrate(false)
            }
            else -> {
                builder.setMaxVideoSize(Int.MAX_VALUE, selectedQualityHeight + 16)
                builder.setForceHighestSupportedBitrate(true)
            }
        }
        sel.parameters = builder.build()
    }

    private fun applyAspectMode() {
        playerView.resizeMode = when (aspectMode) {
            1 -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
            2 -> AspectRatioFrameLayout.RESIZE_MODE_FILL
            else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
        }
    }

    private fun applyNightDimMode() {
        val alphaVal = NIGHT_DIM_ALPHAS[nightDimLevel.coerceIn(0, NIGHT_DIM_ALPHAS.lastIndex)]
        if (alphaVal <= 0.01f) {
            nightDimOverlay.alpha = 0f
            nightDimOverlay.visibility = View.GONE
        } else {
            nightDimOverlay.alpha = alphaVal
            nightDimOverlay.visibility = View.VISIBLE
        }
    }

    fun applySubtitleStyleJson(styleJson: String) {
        val trimmed = styleJson.trim()
        if (trimmed.isEmpty()) return
        mainHandler.post {
            try {
                val obj = JSONObject(trimmed)
                val fontSize = obj.optString("fontSize", "").trim().lowercase()
                subtitleSizeLevel = when (fontSize) {
                    "normal" -> 0
                    "tv" -> 2
                    "large" -> 1
                    else -> subtitleSizeLevel
                }
                val color = obj.optString("textColor", "").trim().lowercase()
                if (color in SUBTITLE_COLOR_IDS) subtitleColorId = color
                val bg = obj.optString("bgStyle", "").trim().lowercase()
                if (bg in SUBTITLE_BG_IDS) subtitleBgId = bg
                val font = obj.optString("fontFamily", "").trim().lowercase()
                if (font in listOf("sans", "serif", "mono")) subtitleFontId = font
                val edge = obj.optString("edgeStyle", "").trim().lowercase()
                if (edge in listOf("shadow", "outline", "none")) subtitleEdgeId = edge
                val pos = obj.optString("position", "").trim().lowercase()
                if (pos in SUBTITLE_POS_IDS) subtitlePosId = pos

                prefs.edit()
                    .putInt(PREF_SUBTITLE_SIZE, subtitleSizeLevel)
                    .putString(PREF_SUBTITLE_COLOR, subtitleColorId)
                    .putString(PREF_SUBTITLE_BG, subtitleBgId)
                    .putString(PREF_SUBTITLE_FONT, subtitleFontId)
                    .putString(PREF_SUBTITLE_EDGE, subtitleEdgeId)
                    .putString(PREF_SUBTITLE_POS, subtitlePosId)
                    .apply()
                applySubtitleAppearance()
                if (isSettingsOpen) {
                    refreshSettingsPanelStyles()
                }
            } catch (_: Exception) {
                // Ignore malformed JSON
            }
        }
    }

    private fun applySubtitleAppearance() {
        val sizeSp = SUBTITLE_SIZE_SP[subtitleSizeLevel.coerceIn(0, SUBTITLE_SIZE_SP.lastIndex)]
        subtitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)

        val colorHex = when (subtitleColorId) {
            "yellow" -> "#FDE047"
            "amber" -> "#FBBF24"
            "cyan" -> "#67E8F9"
            "green" -> "#86EFAC"
            else -> "#FFFFFF"
        }
        subtitleView.setTextColor(Color.parseColor(colorHex))

        subtitleView.typeface = when (subtitleFontId) {
            "serif" -> Typeface.create(Typeface.SERIF, Typeface.BOLD)
            "mono" -> Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            else -> Typeface.DEFAULT_BOLD
        }

        when (subtitleEdgeId) {
            "outline" -> subtitleView.setShadowLayer(8f, 0f, 0f, Color.BLACK)
            "none" -> subtitleView.setShadowLayer(0f, 0f, 0f, Color.TRANSPARENT)
            else -> subtitleView.setShadowLayer(4f, 0f, 2f, Color.BLACK)
        }

        if (subtitleBgId == "none") {
            subtitleView.background = null
            subtitleView.setPadding(dp(10), dp(4), dp(10), dp(4))
        } else {
            val bgColor = when (subtitleBgId) {
                "solid" -> Color.argb(245, 0, 0, 0)
                "subtle" -> Color.argb(115, 0, 0, 0)
                else -> Color.argb(205, 6, 8, 14)
            }
            subtitleView.background = GradientDrawable().apply {
                setColor(bgColor)
                cornerRadius = dp(10).toFloat()
            }
            subtitleView.setPadding(dp(18), dp(8), dp(18), dp(8))
        }

        updateSubtitleMargin()
    }

    private fun applyAudioBoost() {
        val gainMb = AUDIO_BOOST_MB[audioBoostLevel.coerceIn(0, AUDIO_BOOST_MB.lastIndex)]
        if (gainMb <= 0) {
            releaseLoudnessEnhancer()
            return
        }
        val sessionId = currentAudioSessionId
        if (sessionId == C.AUDIO_SESSION_ID_UNSET || sessionId <= 0) return
        try {
            if (loudnessEnhancer == null) {
                loudnessEnhancer = LoudnessEnhancer(sessionId)
            }
            loudnessEnhancer?.setTargetGain(gainMb)
            loudnessEnhancer?.enabled = true
        } catch (_: Throwable) {
            releaseLoudnessEnhancer()
        }
    }

    private fun releaseLoudnessEnhancer() {
        try {
            loudnessEnhancer?.enabled = false
            loudnessEnhancer?.release()
        } catch (_: Throwable) {
        }
        loudnessEnhancer = null
    }

    private fun updateMetaBadge() {
        val parts = mutableListOf(currentResolutionText)
        if (kotlin.math.abs(playbackSpeed - 1.0f) > 0.01f) {
            parts.add("${playbackSpeed}x")
        }
        when (aspectMode) {
            1 -> parts.add("Rellenar")
            2 -> parts.add("Estirar")
        }
        if (audioBoostLevel > 0) parts.add("Audio+")
        if (nightDimLevel > 0) parts.add("Noche")
        if (sleepTimerMode in 1..3 && sleepTimerDeadlineMs > 0L) {
            val remMins = ((sleepTimerDeadlineMs - System.currentTimeMillis()).coerceAtLeast(0L) / 60_000L + 1L).toInt()
            parts.add("🌙 ${remMins}m")
        } else if (sleepTimerMode == 4) {
            parts.add("🌙 Fin")
        }
        parts.add("▲ Barra de tiempo · ◀ ▶ buscar · OK pausar")
        metaBadgeView.text = parts.joinToString(" · ")
    }

    // =========================================================================
    // NEXT EPISODE 10s AUTO-COUNTDOWN OVERLAY (SERIES & ANIME)
    // =========================================================================

    private fun findNextEpisodeTarget(): Pair<Int, EpisodeEntry>? {
        if (!isSeriesContent) return null
        val currentEps = seasonsMap[currentSeason].orEmpty()
        val nextInSame = currentEps.firstOrNull { it.episode > currentEpisode }
        if (nextInSame != null) {
            return currentSeason to nextInSame
        }
        val nextSeason = seasonsMap.keys.sorted().firstOrNull { it > currentSeason }
        if (nextSeason != null) {
            val firstEp = seasonsMap[nextSeason]?.firstOrNull()
                ?: EpisodeEntry(1, "Episodio 1", "")
            return nextSeason to firstEp
        }
        return null
    }

    private fun showNextEpisodePrompt(initialSeconds: Int) {
        val target = findNextEpisodeTarget() ?: return
        isNextEpisodePromptVisible = true
        nextEpisodeCountdownSec = initialSeconds.coerceIn(5, 10)
        nextEpisodeFocusedBtn = 0
        val (nextSeason, nextEp) = target
        nextEpisodeTitleLabel.text = "T${nextSeason}:E${nextEp.episode} · ${nextEp.title}"
        updateNextEpisodePromptUi()
        updateNextEpisodeCardMargin()
        nextEpisodeCard.visibility = View.VISIBLE
        mainHandler.removeCallbacks(nextEpisodeCountdownRunnable)
        mainHandler.postDelayed(nextEpisodeCountdownRunnable, 1000L)
    }

    private fun hideNextEpisodePrompt(markDismissed: Boolean) {
        if (markDismissed) {
            nextEpisodeDismissedForCurrent = true
        }
        isNextEpisodePromptVisible = false
        mainHandler.removeCallbacks(nextEpisodeCountdownRunnable)
        nextEpisodeCard.visibility = View.GONE
    }

    private fun updateNextEpisodePromptUi() {
        nextEpisodeCountdownLabel.text = "SIGUIENTE EPISODIO EN ${nextEpisodeCountdownSec}s"
        val playFocused = nextEpisodeFocusedBtn == 0
        val cancelFocused = nextEpisodeFocusedBtn == 1

        nextEpisodePlayBtn.background = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            if (playFocused) {
                setColor(Color.parseColor("#F59E0B"))
                setStroke(dp(3), Color.WHITE)
            } else {
                setColor(Color.argb(190, 22, 27, 42))
                setStroke(dp(1), Color.argb(65, 255, 255, 255))
            }
        }
        nextEpisodePlayBtn.setTextColor(if (playFocused) Color.parseColor("#090A0F") else Color.WHITE)

        nextEpisodeCancelBtn.background = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            if (cancelFocused) {
                setColor(Color.parseColor("#F59E0B"))
                setStroke(dp(3), Color.WHITE)
            } else {
                setColor(Color.argb(190, 22, 27, 42))
                setStroke(dp(1), Color.argb(65, 255, 255, 255))
            }
        }
        nextEpisodeCancelBtn.setTextColor(if (cancelFocused) Color.parseColor("#090A0F") else Color.WHITE)
    }

    private fun updateNextEpisodeCardMargin() {
        val lp = nextEpisodeCard.layoutParams as? FrameLayout.LayoutParams ?: return
        val desiredBottom = if (isHudVisible) dp(148) else dp(36)
        if (lp.bottomMargin != desiredBottom) {
            lp.bottomMargin = desiredBottom
            nextEpisodeCard.layoutParams = lp
        }
    }

    // =========================================================================
    // HUD BUTTONS & D-PAD INPUT ROUTING
    // =========================================================================

    private fun rebuildHudButtons() {
        buttonRow.removeAllViews()
        hudActions.clear()

        val defs = mutableListOf<Pair<String, String>>(
            "rew" to "⏪ -10s",
            "play" to "⏸ Pausar",
            "fwd" to "+10s ⏩"
        )
        if (isSeriesContent) {
            defs.add("episodes" to "☰ Episodios")
            defs.add("next_ep" to "⏭ Siguiente")
        }
        defs.add("subs" to "CC: Auto")
        defs.add("settings" to "⚙ Ajustes")
        defs.add("server" to "↻ Servidor")
        defs.add("exit" to "✕ Salir")

        defs.forEachIndexed { idx, (id, label) ->
            val btn = createHudButton(label)
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(42)
            ).apply {
                if (idx > 0) leftMargin = dp(8)
            }
            btn.layoutParams = lp
            btn.setOnClickListener { activateHudAction(id) }
            buttonRow.addView(btn)
            hudActions.add(HudAction(id, btn))
        }
        focusedHudIndex = focusedHudIndex.coerceIn(0, (hudActions.size - 1).coerceAtLeast(0))
        refreshHudStyles()
    }

    fun handleKeyEvent(event: KeyEvent): Boolean {
        if (!isVisible) return false
        val code = event.keyCode
        val isHandledKey = code == KeyEvent.KEYCODE_DPAD_CENTER ||
            code == KeyEvent.KEYCODE_ENTER ||
            code == KeyEvent.KEYCODE_DPAD_LEFT ||
            code == KeyEvent.KEYCODE_DPAD_RIGHT ||
            code == KeyEvent.KEYCODE_DPAD_UP ||
            code == KeyEvent.KEYCODE_DPAD_DOWN ||
            code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ||
            code == KeyEvent.KEYCODE_MEDIA_PLAY ||
            code == KeyEvent.KEYCODE_MEDIA_PAUSE ||
            code == KeyEvent.KEYCODE_MEDIA_REWIND ||
            code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ||
            code == KeyEvent.KEYCODE_BACK
        if (event.action != KeyEvent.ACTION_DOWN) {
            return isHandledKey
        }

        // 0. Route D-pad inside "🌙 ¿Sigues viendo?" prompt when visible
        if (isStillWatchingVisible) {
            when (code) {
                KeyEvent.KEYCODE_DPAD_LEFT -> {
                    stillWatchingFocusedBtn = 0
                    updateStillWatchingUi()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    stillWatchingFocusedBtn = 1
                    updateStillWatchingUi()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    if (stillWatchingFocusedBtn == 0) {
                        confirmStillWatching()
                    } else {
                        executeSleepShutdown()
                    }
                    return true
                }
                KeyEvent.KEYCODE_BACK -> {
                    executeSleepShutdown()
                    return true
                }
            }
            return true
        }

        // Any active user key press proves the viewer is awake -> reset unattended episode counter & post-ending sleep timer
        consecutiveAutoEpisodes = 0
        mainHandler.removeCallbacks(endedIdleAutoCloseRunnable)

        // 1. Route D-pad inside Settings Panel when open
        if (isSettingsOpen) {
            return handleSettingsKeyEvent(code)
        }

        // 2. Route D-pad inside Series Episodes Drawer when open
        if (isDrawerOpen) {
            return handleDrawerKeyEvent(code)
        }

        // 3. Route D-pad inside End-Credits Movie Recommendations Strip when visible
        if (isEndCreditsVisible) {
            when (code) {
                KeyEvent.KEYCODE_BACK -> {
                    hideEndCreditsPanel(markDismissed = true)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_LEFT -> {
                    focusedEndCreditIndex = (focusedEndCreditIndex - 1).coerceAtLeast(0)
                    refreshEndCreditsStyles()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    focusedEndCreditIndex = (focusedEndCreditIndex + 1)
                        .coerceAtMost((endCreditsCardViews.size - 1).coerceAtLeast(0))
                    refreshEndCreditsStyles()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    val selected = endCreditsCardViews.getOrNull(focusedEndCreditIndex)?.first
                    if (selected != null) {
                        selectEndCreditMovie(selected)
                    }
                    return true
                }
                KeyEvent.KEYCODE_DPAD_UP -> {
                    hideEndCreditsPanel(markDismissed = false)
                    setHudVisible(true)
                    return true
                }
            }
        }

        // 4. Handle floating "Siguiente episodio en 10s" prompt when HUD is hidden
        if (isNextEpisodePromptVisible && !isHudVisible) {
            when (code) {
                KeyEvent.KEYCODE_BACK -> {
                    hideNextEpisodePrompt(markDismissed = true)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_LEFT -> {
                    nextEpisodeFocusedBtn = 0
                    updateNextEpisodePromptUi()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    nextEpisodeFocusedBtn = 1
                    updateNextEpisodePromptUi()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    if (nextEpisodeFocusedBtn == 0) {
                        hideNextEpisodePrompt(markDismissed = false)
                        triggerNextEpisode()
                    } else {
                        hideNextEpisodePrompt(markDismissed = true)
                    }
                    return true
                }
            }
        }

        // 5. Handle floating "⏭ Saltar Intro (OK)" pill when HUD is hidden
        if (isSkipIntroVisible && !isHudVisible) {
            when (code) {
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    performSkipIntro()
                    return true
                }
                KeyEvent.KEYCODE_BACK -> {
                    hideSkipIntroButton(markDismissed = true)
                    return true
                }
            }
        }

        // 5b. Handle floating "⏭ Saltar a escena post-créditos (OK)" pill when HUD is hidden
        if (isPostCreditsPromptVisible && !isHudVisible) {
            when (code) {
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                    if (isPostCreditsJumpable) {
                        performSkipToPostCredits()
                        return true
                    }
                }
                KeyEvent.KEYCODE_BACK -> {
                    hidePostCreditsButton(markDismissed = true)
                    return true
                }
            }
        }

        val player = exoPlayer
        when (code) {
            KeyEvent.KEYCODE_BACK -> {
                if (isNextEpisodePromptVisible) {
                    hideNextEpisodePrompt(markDismissed = true)
                    return true
                }
                if (isSkipIntroVisible) {
                    hideSkipIntroButton(markDismissed = true)
                    return true
                }
                if (isPostCreditsPromptVisible) {
                    hidePostCreditsButton(markDismissed = true)
                    return true
                }
                if (isTimelineFocused) {
                    isTimelineFocused = false
                    scrubPreviewMs = -1L
                    refreshHudStyles()
                    scheduleHudAutoHide()
                    return true
                }
                val posSec = ((player?.currentPosition ?: 0L) / 1000L).toInt().coerceAtLeast(0)
                val durSec = ((player?.duration ?: 0L).coerceAtLeast(0L) / 1000L).toInt()
                stopAndHide(clearSubtitles = true)
                callbacks.onRequestClosePlayer(posSec, durSec)
                return true
            }
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                togglePlayPause()
                setHudVisible(true)
                return true
            }
            KeyEvent.KEYCODE_MEDIA_PLAY -> {
                player?.play()
                setHudVisible(true)
                return true
            }
            KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                player?.pause()
                setHudVisible(true)
                return true
            }
            KeyEvent.KEYCODE_MEDIA_REWIND -> {
                seekByMs(-10_000L)
                setHudVisible(true)
                return true
            }
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                seekByMs(10_000L)
                setHudVisible(true)
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP -> {
                if (!isHudVisible) {
                    isTimelineFocused = false
                    scrubPreviewMs = -1L
                    setHudVisible(true)
                } else if (!isTimelineFocused) {
                    isTimelineFocused = true
                    scrubPreviewMs = player?.currentPosition?.coerceAtLeast(0L) ?: 0L
                    mainHandler.removeCallbacks(hideHudRunnable)
                    refreshHudStyles()
                    updateClockAndSubtitles()
                } else {
                    refreshHudStyles()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                if (!isHudVisible) {
                    isTimelineFocused = false
                    scrubPreviewMs = -1L
                    setHudVisible(true)
                } else if (isTimelineFocused) {
                    isTimelineFocused = false
                    scrubPreviewMs = -1L
                    refreshHudStyles()
                    updateClockAndSubtitles()
                    scheduleHudAutoHide()
                } else {
                    setHudVisible(false)
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                if (!isHudVisible) {
                    seekByMs(-10_000L)
                    setHudVisible(true)
                } else if (isTimelineFocused) {
                    stepTimelineScrub(-1, event.repeatCount)
                } else {
                    focusedHudIndex = (focusedHudIndex - 1).coerceAtLeast(0)
                    refreshHudStyles()
                    scheduleHudAutoHide()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (!isHudVisible) {
                    seekByMs(10_000L)
                    setHudVisible(true)
                } else if (isTimelineFocused) {
                    stepTimelineScrub(1, event.repeatCount)
                } else {
                    focusedHudIndex = (focusedHudIndex + 1).coerceAtMost((hudActions.size - 1).coerceAtLeast(0))
                    refreshHudStyles()
                    scheduleHudAutoHide()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                if (!isHudVisible) {
                    togglePlayPause()
                    setHudVisible(true)
                } else if (isTimelineFocused) {
                    val target = scrubPreviewMs
                    if (target >= 0L) {
                        player?.seekTo(target)
                    }
                    isTimelineFocused = false
                    scrubPreviewMs = -1L
                    refreshHudStyles()
                    updateClockAndSubtitles()
                    scheduleHudAutoHide()
                } else {
                    val action = hudActions.getOrNull(focusedHudIndex)
                    if (action != null) {
                        activateHudAction(action.id)
                    }
                }
                return true
            }
        }
        return false
    }

    private fun stepTimelineScrub(direction: Int, repeatCount: Int) {
        val player = exoPlayer ?: return
        val duration = player.duration.coerceAtLeast(0L)
        if (duration <= 0L) return
        val basePos = if (scrubPreviewMs >= 0L) scrubPreviewMs else player.currentPosition.coerceAtLeast(0L)
        val stepMs = when {
            repeatCount >= 10 -> 180_000L
            repeatCount >= 4 -> 90_000L
            duration >= 3_600_000L -> 30_000L
            else -> 15_000L
        }
        scrubPreviewMs = (basePos + direction * stepMs).coerceIn(0L, duration)
        mainHandler.removeCallbacks(hideHudRunnable)
        updateClockAndSubtitles()
    }

    private fun openEpisodesDrawer() {
        if (!isSeriesContent) return
        isDrawerOpen = true
        isSettingsOpen = false
        settingsPanel.visibility = View.GONE
        hideEndCreditsPanel(markDismissed = false)
        isTimelineFocused = false
        scrubPreviewMs = -1L
        mainHandler.removeCallbacks(hideHudRunnable)
        hudOverlay.visibility = View.GONE
        isHudVisible = false
        drawerBrowsingSeason = if (seasonsMap.containsKey(currentSeason)) {
            currentSeason
        } else {
            seasonsMap.keys.firstOrNull() ?: 1
        }
        drawerFocusOnSeasons = false
        renderDrawerSeasons()
        renderDrawerEpisodes(focusCurrentIfMatching = true)
        episodesDrawer.visibility = View.VISIBLE
        updateSubtitleMargin()
    }

    private fun closeEpisodesDrawer() {
        isDrawerOpen = false
        episodesDrawer.visibility = View.GONE
        setHudVisible(true)
    }

    private fun renderDrawerSeasons() {
        drawerSeasonRow.removeAllViews()
        seasonButtons.clear()
        val seasons = seasonsMap.keys.sorted()
        seasons.forEachIndexed { idx, sNum ->
            val btn = TextView(context).apply {
                text = "Temporada $sNum"
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                typeface = Typeface.DEFAULT_BOLD
                setPadding(dp(16), dp(8), dp(16), dp(8))
                gravity = Gravity.CENTER
                setOnClickListener {
                    drawerBrowsingSeason = sNum
                    drawerFocusedSeasonIdx = idx
                    renderDrawerSeasons()
                    renderDrawerEpisodes(focusCurrentIfMatching = true)
                }
            }
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(38)
            ).apply {
                if (idx > 0) leftMargin = dp(8)
            }
            btn.layoutParams = lp
            drawerSeasonRow.addView(btn)
            seasonButtons.add(sNum to btn)
            if (sNum == drawerBrowsingSeason) {
                drawerFocusedSeasonIdx = idx
            }
        }
        refreshDrawerStyles()
    }

    private fun renderDrawerEpisodes(focusCurrentIfMatching: Boolean) {
        drawerEpisodeList.removeAllViews()
        episodeButtons.clear()
        val eps = seasonsMap[drawerBrowsingSeason].orEmpty()
        drawerHeaderTitle.text = "Temporada $drawerBrowsingSeason · ${eps.size} episodios · Pulsa Atrás para volver al video"

        var targetFocusIdx = 0
        eps.forEachIndexed { idx, ep ->
            val isCurrent = drawerBrowsingSeason == currentSeason && ep.episode == currentEpisode
            if (focusCurrentIfMatching && isCurrent) {
                targetFocusIdx = idx
            }
            val label = buildString {
                append("E${ep.episode} · ${ep.title}")
                if (ep.duration.isNotBlank()) append(" (${ep.duration})")
                if (isCurrent) append("  ·  ▶ Viendo")
            }
            val rowBtn = TextView(context).apply {
                text = label
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                typeface = if (isCurrent) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
                setPadding(dp(16), dp(11), dp(16), dp(11))
                maxLines = 1
                setOnClickListener {
                    selectEpisodeFromDrawer(drawerBrowsingSeason, ep.episode)
                }
            }
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                if (idx > 0) topMargin = dp(6)
            }
            rowBtn.layoutParams = lp
            drawerEpisodeList.addView(rowBtn)
            episodeButtons.add(ep.episode to rowBtn)
        }
        drawerFocusedEpisodeIdx = targetFocusIdx.coerceIn(0, (episodeButtons.size - 1).coerceAtLeast(0))
        refreshDrawerStyles()
        scrollDrawerFocusedEpisodeIntoView()
    }

    private fun selectEpisodeFromDrawer(season: Int, episode: Int) {
        isDrawerOpen = false
        episodesDrawer.visibility = View.GONE
        stopAndHide(clearSubtitles = true)
        callbacks.onSelectEpisode(season, episode)
    }

    private fun triggerNextEpisode(isAutoAdvance: Boolean = false) {
        if (!isSeriesContent) return
        if (!isAutoAdvance) {
            consecutiveAutoEpisodes = 0
        }
        val target = findNextEpisodeTarget()
        if (target != null) {
            stopAndHide(clearSubtitles = true)
            callbacks.onSelectEpisode(target.first, target.second.episode)
            return
        }
        stopAndHide(clearSubtitles = true)
        callbacks.onSelectEpisode(currentSeason, currentEpisode + 1)
    }

    private fun handleDrawerKeyEvent(code: Int): Boolean {
        when (code) {
            KeyEvent.KEYCODE_BACK -> {
                closeEpisodesDrawer()
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP -> {
                if (!drawerFocusOnSeasons) {
                    if (drawerFocusedEpisodeIdx > 0) {
                        drawerFocusedEpisodeIdx--
                        refreshDrawerStyles()
                        scrollDrawerFocusedEpisodeIntoView()
                    } else if (seasonButtons.isNotEmpty()) {
                        drawerFocusOnSeasons = true
                        refreshDrawerStyles()
                    }
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                if (drawerFocusOnSeasons) {
                    drawerFocusOnSeasons = false
                    refreshDrawerStyles()
                    scrollDrawerFocusedEpisodeIntoView()
                } else if (drawerFocusedEpisodeIdx < episodeButtons.size - 1) {
                    drawerFocusedEpisodeIdx++
                    refreshDrawerStyles()
                    scrollDrawerFocusedEpisodeIntoView()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                if (drawerFocusOnSeasons && drawerFocusedSeasonIdx > 0) {
                    drawerFocusedSeasonIdx--
                    val sNum = seasonButtons[drawerFocusedSeasonIdx].first
                    drawerBrowsingSeason = sNum
                    renderDrawerEpisodes(focusCurrentIfMatching = true)
                    refreshDrawerStyles()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (drawerFocusOnSeasons && drawerFocusedSeasonIdx < seasonButtons.size - 1) {
                    drawerFocusedSeasonIdx++
                    val sNum = seasonButtons[drawerFocusedSeasonIdx].first
                    drawerBrowsingSeason = sNum
                    renderDrawerEpisodes(focusCurrentIfMatching = true)
                    refreshDrawerStyles()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                if (drawerFocusOnSeasons) {
                    val sNum = seasonButtons.getOrNull(drawerFocusedSeasonIdx)?.first ?: return true
                    drawerBrowsingSeason = sNum
                    drawerFocusOnSeasons = false
                    renderDrawerEpisodes(focusCurrentIfMatching = true)
                } else {
                    val epNum = episodeButtons.getOrNull(drawerFocusedEpisodeIdx)?.first ?: return true
                    selectEpisodeFromDrawer(drawerBrowsingSeason, epNum)
                }
                return true
            }
        }
        return true
    }

    private fun refreshDrawerStyles() {
        seasonButtons.forEachIndexed { idx, (sNum, btn) ->
            val isSelected = sNum == drawerBrowsingSeason
            val isFocused = drawerFocusOnSeasons && idx == drawerFocusedSeasonIdx
            btn.background = GradientDrawable().apply {
                cornerRadius = dp(10).toFloat()
                when {
                    isFocused -> {
                        setColor(Color.parseColor("#F59E0B"))
                        setStroke(dp(3), Color.WHITE)
                    }
                    isSelected -> {
                        setColor(Color.argb(65, 245, 158, 11))
                        setStroke(dp(1), Color.parseColor("#F59E0B"))
                    }
                    else -> {
                        setColor(Color.argb(180, 22, 27, 42))
                        setStroke(dp(1), Color.argb(40, 255, 255, 255))
                    }
                }
            }
            btn.setTextColor(if (isFocused) Color.parseColor("#090A0F") else Color.WHITE)
        }

        episodeButtons.forEachIndexed { idx, (epNum, btn) ->
            val isCurrent = drawerBrowsingSeason == currentSeason && epNum == currentEpisode
            val isFocused = !drawerFocusOnSeasons && idx == drawerFocusedEpisodeIdx
            btn.background = GradientDrawable().apply {
                cornerRadius = dp(10).toFloat()
                when {
                    isFocused -> {
                        setColor(Color.parseColor("#F59E0B"))
                        setStroke(dp(3), Color.WHITE)
                    }
                    isCurrent -> {
                        setColor(Color.argb(55, 245, 158, 11))
                        setStroke(dp(1), Color.parseColor("#F59E0B"))
                    }
                    else -> {
                        setColor(Color.argb(165, 18, 22, 35))
                        setStroke(dp(1), Color.argb(35, 255, 255, 255))
                    }
                }
            }
            btn.setTextColor(if (isFocused) Color.parseColor("#090A0F") else Color.WHITE)
        }
    }

    private fun scrollDrawerFocusedEpisodeIntoView() {
        val target = episodeButtons.getOrNull(drawerFocusedEpisodeIdx)?.second ?: return
        drawerEpisodeScroll.post {
            val targetTop = target.top
            val targetBottom = target.bottom
            val scrollY = drawerEpisodeScroll.scrollY
            val height = drawerEpisodeScroll.height
            if (targetTop < scrollY) {
                drawerEpisodeScroll.smoothScrollTo(0, (targetTop - dp(12)).coerceAtLeast(0))
            } else if (targetBottom > scrollY + height) {
                drawerEpisodeScroll.smoothScrollTo(0, (targetBottom - height + dp(12)).coerceAtLeast(0))
            }
        }
    }

    private fun activateHudAction(actionId: String) {
        when (actionId) {
            "rew" -> {
                seekByMs(-10_000L)
                scheduleHudAutoHide()
            }
            "play" -> {
                togglePlayPause()
                scheduleHudAutoHide()
            }
            "fwd" -> {
                seekByMs(10_000L)
                scheduleHudAutoHide()
            }
            "episodes" -> {
                openEpisodesDrawer()
            }
            "next_ep" -> {
                triggerNextEpisode()
            }
            "subs" -> {
                // Open Settings panel directly on "Versión subtítulo" so changing tracks takes 1 click!
                openSettingsPanel(initialRowId = "subs_track")
            }
            "settings" -> {
                openSettingsPanel()
            }
            "server" -> {
                stopAndHide(clearSubtitles = true)
                callbacks.onRequestNextServer()
            }
            "exit" -> {
                val player = exoPlayer
                val posSec = ((player?.currentPosition ?: 0L) / 1000L).toInt().coerceAtLeast(0)
                val durSec = ((player?.duration ?: 0L).coerceAtLeast(0L) / 1000L).toInt()
                stopAndHide(clearSubtitles = true)
                callbacks.onRequestClosePlayer(posSec, durSec)
            }
        }
    }

    private fun togglePlayPause() {
        val player = exoPlayer ?: return
        if (player.isPlaying) {
            player.pause()
        } else {
            player.play()
        }
        refreshHudStyles()
    }

    private fun seekByMs(deltaMs: Long) {
        val player = exoPlayer ?: return
        val duration = player.duration
        val target = (player.currentPosition + deltaMs).let { pos ->
            if (duration > 0L) pos.coerceIn(0L, duration) else pos.coerceAtLeast(0L)
        }
        player.seekTo(target)
        updateClockAndSubtitles()
    }

    private fun setHudVisible(visible: Boolean) {
        isHudVisible = visible
        if (!visible) {
            isTimelineFocused = false
            scrubPreviewMs = -1L
        }
        hudOverlay.visibility = if (visible) View.VISIBLE else View.GONE
        updateSubtitleMargin()
        updateNextEpisodeCardMargin()
        updateSkipIntroMargin()
        updatePostCreditsMargin()
        if (visible) {
            refreshHudStyles()
            updateClockAndSubtitles()
            scheduleHudAutoHide()
        } else {
            mainHandler.removeCallbacks(hideHudRunnable)
        }
    }

    private fun scheduleHudAutoHide() {
        mainHandler.removeCallbacks(hideHudRunnable)
        if (exoPlayer?.isPlaying == true && !isTimelineFocused && !isDrawerOpen && !isSettingsOpen) {
            mainHandler.postDelayed(hideHudRunnable, 4500L)
        }
    }

    private fun updateSubtitleMargin() {
        val lp = subtitleView.layoutParams as? FrameLayout.LayoutParams ?: return
        if (subtitlePosId == "top") {
            val desiredGravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            val desiredTop = if (isHudVisible) dp(104) else dp(32)
            if (lp.gravity != desiredGravity || lp.topMargin != desiredTop || lp.bottomMargin != 0) {
                lp.gravity = desiredGravity
                lp.topMargin = desiredTop
                lp.bottomMargin = 0
                subtitleView.layoutParams = lp
            }
            return
        }

        val desiredGravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
        val baseBottom = if (subtitlePosId == "raised") dp(88) else dp(38)
        val desiredBottom = when {
            isDrawerOpen -> dp(395)
            isEndCreditsVisible -> dp(315)
            isHudVisible -> maxOf(dp(138), baseBottom + dp(70))
            else -> baseBottom
        }
        if (lp.gravity != desiredGravity || lp.bottomMargin != desiredBottom || lp.topMargin != 0) {
            lp.gravity = desiredGravity
            lp.topMargin = 0
            lp.bottomMargin = desiredBottom
            subtitleView.layoutParams = lp
        }
    }

    private fun refreshHudStyles() {
        val playing = exoPlayer?.isPlaying == true

        scrubHintView.visibility = if (isTimelineFocused) View.VISIBLE else View.GONE
        progressThumb.visibility = if (isTimelineFocused) View.VISIBLE else View.INVISIBLE
        val trackHeight = if (isTimelineFocused) dp(12) else dp(8)
        (progressTrackBg.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            if (lp.height != trackHeight) {
                lp.height = trackHeight
                progressTrackBg.layoutParams = lp
            }
        }
        (progressFill.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            if (lp.height != trackHeight) {
                lp.height = trackHeight
                progressFill.layoutParams = lp
            }
        }
        progressTrackBg.background = GradientDrawable().apply {
            setColor(if (isTimelineFocused) Color.argb(145, 255, 255, 255) else Color.argb(95, 255, 255, 255))
            cornerRadius = dp(6).toFloat()
            if (isTimelineFocused) {
                setStroke(dp(2), Color.WHITE)
            }
        }

        hudActions.forEachIndexed { idx, action ->
            val btn = action.button
            when (action.id) {
                "play" -> btn.text = if (playing) "⏸ Pausar" else "▶ Reproducir"
                "subs" -> btn.text = when {
                    !subtitlesEnabled -> "CC: Off"
                    selectedSubtitleIndex > 0 && loadingSubtitleOptionId != null -> "CC: Cargando..."
                    selectedSubtitleIndex > 0 -> {
                        val shortLabel = externalSubtitleOptions
                            .getOrNull(selectedSubtitleIndex - 1)
                            ?.label
                            ?.substringBefore(" ·")
                            ?: "Alt #$selectedSubtitleIndex"
                        "CC: $shortLabel"
                    }
                    subtitleCues.isNotEmpty() -> "CC: El Sitio"
                    else -> "CC: Auto"
                }
                "settings" -> btn.text = "⚙ Ajustes"
            }

            val isFocused = !isTimelineFocused && idx == focusedHudIndex
            val isExit = action.id == "exit"
            btn.background = GradientDrawable().apply {
                cornerRadius = dp(11).toFloat()
                when {
                    isFocused -> {
                        setColor(Color.parseColor("#F59E0B"))
                        setStroke(dp(3), Color.WHITE)
                    }
                    isExit -> {
                        setColor(Color.argb(180, 136, 19, 55))
                        setStroke(dp(1), Color.argb(130, 244, 63, 94))
                    }
                    else -> {
                        setColor(Color.argb(190, 22, 27, 42))
                        setStroke(dp(1), Color.argb(60, 255, 255, 255))
                    }
                }
            }
            btn.setTextColor(if (isFocused) Color.parseColor("#090A0F") else Color.WHITE)
        }
    }

    private fun updateClockAndSubtitles() {
        // 0. Check active Sleep Timer deadline (30/60/90 min)
        if (sleepTimerMode in 1..3 && sleepTimerDeadlineMs > 0L && System.currentTimeMillis() >= sleepTimerDeadlineMs) {
            executeSleepShutdown()
            return
        }

        val player = exoPlayer ?: return
        val realPosMs = player.currentPosition.coerceAtLeast(0L)
        if (realPosMs > 1000L) {
            lastKnownPositionMs = realPosMs
        }
        val realPosSec = (realPosMs / 1000L).toInt()
        val durMs = player.duration.coerceAtLeast(0L)
        val displayPosMs = if (isTimelineFocused && scrubPreviewMs >= 0L) scrubPreviewMs else realPosMs

        timeTextView.text = if (isTimelineFocused && scrubPreviewMs >= 0L) {
            "⏩ ${formatMs(displayPosMs)} / ${formatMs(durMs)}"
        } else {
            "${formatMs(displayPosMs)} / ${formatMs(durMs)}"
        }

        val trackWidth = progressTrackFrame.width
        if (trackWidth > 0 && durMs > 0L) {
            val ratio = (displayPosMs.toDouble() / durMs.toDouble()).coerceIn(0.0, 1.0)
            val fillWidth = (ratio * trackWidth).toInt()
            val fillLp = progressFill.layoutParams
            if (fillLp.width != fillWidth) {
                fillLp.width = fillWidth
                progressFill.layoutParams = fillLp
            }
            val thumbSize = dp(20)
            val thumbLeft = (fillWidth - thumbSize / 2).coerceIn(0, (trackWidth - thumbSize).coerceAtLeast(0))
            val thumbLp = progressThumb.layoutParams as? FrameLayout.LayoutParams
            if (thumbLp != null && thumbLp.leftMargin != thumbLeft) {
                thumbLp.leftMargin = thumbLeft
                progressThumb.layoutParams = thumbLp
            }
        }

        // 1. Auto-show/hide "⏭ Saltar Intro (OK)" pill during detected intro window
        val inIntroWindow = introStartSec >= 0 &&
            introEndSec > introStartSec + 5 &&
            !introDismissedForCurrent &&
            !isDrawerOpen &&
            !isSettingsOpen &&
            !isEndCreditsVisible &&
            realPosSec in introStartSec..(introEndSec - 2)
        if (inIntroWindow && !isSkipIntroVisible) {
            showSkipIntroButton()
        } else if (!inIntroWindow && isSkipIntroVisible) {
            hideSkipIntroButton(markDismissed = false)
        }

        // 2. Series/Anime: Auto-trigger "Siguiente episodio en 10s" near end of episode
        if (isSeriesContent && durMs >= 120_000L) {
            val remainingMs = durMs - realPosMs
            val creditsTrigger = creditsStartSec > 120 && realPosSec >= creditsStartSec && remainingMs <= 120_000L
            if (
                !nextEpisodeDismissedForCurrent &&
                !isNextEpisodePromptVisible &&
                !isDrawerOpen &&
                !isSettingsOpen &&
                player.isPlaying &&
                (remainingMs in 1L..12_000L || creditsTrigger) &&
                findNextEpisodeTarget() != null
            ) {
                val secsLeft = if (creditsTrigger) 10 else (remainingMs / 1000L).toInt().coerceIn(5, 10)
                showNextEpisodePrompt(initialSeconds = secsLeft)
            } else if (isNextEpisodePromptVisible && remainingMs > 25_000L && !creditsTrigger) {
                hideNextEpisodePrompt(markDismissed = false)
            }
        }

        // 3. Movies: Post-Credits Jump / Alert + Smart "A continuación · Películas similares" during end credits
        if (!isSeriesContent && durMs >= 300_000L) {
            val remainingMs = durMs - realPosMs
            val progressRatio = realPosMs.toDouble() / durMs.toDouble()
            val atCredits = (creditsStartSec > 180 && realPosSec >= creditsStartSec) ||
                (remainingMs in 1L..210_000L) ||
                (durMs >= 1_200_000L && progressRatio >= 0.95)

            val effectiveCreditsRef = if (creditsStartSec > 180) {
                creditsStartSec
            } else {
                ((durMs / 1000L).toInt() - 210).coerceAtLeast(180)
            }
            val hasValidPostCreditsJump = hasPostCreditsScene &&
                postCreditsStartSec > 180 &&
                postCreditsStartSec > effectiveCreditsRef + 12 &&
                postCreditsStartSec * 1000L < durMs - 10_000L

            val shouldShowJumpPill = hasValidPostCreditsJump &&
                atCredits &&
                realPosSec < postCreditsStartSec - 4 &&
                !postCreditsDismissedForCurrent &&
                !isDrawerOpen &&
                !isSettingsOpen &&
                !isEndCreditsVisible

            val shouldShowStayNotice = hasPostCreditsScene &&
                !hasValidPostCreditsJump &&
                atCredits &&
                remainingMs > 25_000L &&
                !postCreditsDismissedForCurrent &&
                !isDrawerOpen &&
                !isSettingsOpen &&
                !isEndCreditsVisible

            when {
                shouldShowJumpPill -> {
                    if (!isPostCreditsPromptVisible || !isPostCreditsJumpable) {
                        showPostCreditsButton(jumpable = true)
                    }
                }
                shouldShowStayNotice -> {
                    if (!isPostCreditsPromptVisible || isPostCreditsJumpable) {
                        showPostCreditsButton(jumpable = false)
                    }
                }
                isPostCreditsPromptVisible -> {
                    hidePostCreditsButton(markDismissed = false)
                }
            }

            // Hold off auto-showing "A continuación" while a post-credits scene is still ahead
            val holdEndCreditsForPostCredits = hasPostCreditsScene &&
                !postCreditsDismissedForCurrent &&
                if (hasValidPostCreditsJump) {
                    realPosSec < postCreditsStartSec + 10
                } else {
                    remainingMs > 25_000L
                }

            if (endCreditMovies.isNotEmpty()) {
                if (
                    atCredits &&
                    !holdEndCreditsForPostCredits &&
                    !isPostCreditsPromptVisible &&
                    !endCreditsDismissedForCurrent &&
                    !isEndCreditsVisible &&
                    !isDrawerOpen &&
                    !isSettingsOpen &&
                    !isHudVisible &&
                    player.isPlaying
                ) {
                    showEndCreditsPanel()
                } else if (isEndCreditsVisible && !atCredits && remainingMs > 240_000L) {
                    hideEndCreditsPanel(markDismissed = false)
                }
            }
        } else if (isPostCreditsPromptVisible) {
            hidePostCreditsButton(markDismissed = false)
        }

        if (!subtitlesEnabled || subtitleCues.isEmpty()) {
            if (subtitleView.visibility != View.GONE) {
                subtitleView.visibility = View.GONE
            }
            return
        }

        val adjustedPosMs = (realPosMs + subtitleOffsetMs).coerceAtLeast(0L)
        val activeCue = subtitleCues.firstOrNull { adjustedPosMs in it.startMs..it.endMs }
        if (activeCue != null && activeCue.text.isNotBlank()) {
            if (subtitleView.text != activeCue.text) {
                subtitleView.text = activeCue.text
            }
            if (subtitleView.visibility != View.VISIBLE) {
                subtitleView.visibility = View.VISIBLE
            }
        } else if (subtitleView.visibility != View.GONE) {
            subtitleView.visibility = View.GONE
        }
    }

    private fun emitProgressNow() {
        val player = exoPlayer ?: return
        val posSec = (player.currentPosition.coerceAtLeast(0L) / 1000L).toInt()
        val durSec = (player.duration.coerceAtLeast(0L) / 1000L).toInt()
        callbacks.onProgressUpdate(posSec, durSec, player.isPlaying)
    }

    private fun releasePlayerOnly() {
        releaseLoudnessEnhancer()
        currentAudioSessionId = C.AUDIO_SESSION_ID_UNSET
        playerView.player = null
        exoPlayer?.release()
        exoPlayer = null
        trackSelector = null
    }

    private fun createHudButton(label: String): TextView {
        return TextView(context).apply {
            text = label
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(12), 0, dp(12), 0)
            isClickable = true
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            context.resources.displayMetrics
        ).toInt()
    }

    private fun formatMs(ms: Long): String {
        val totalSec = (ms / 1000L).coerceAtLeast(0L)
        val hours = totalSec / 3600L
        val mins = (totalSec % 3600L) / 60L
        val secs = totalSec % 60L
        return if (hours > 0L) {
            String.format(Locale.US, "%d:%02d:%02d", hours, mins, secs)
        } else {
            String.format(Locale.US, "%02d:%02d", mins, secs)
        }
    }

    private fun parseWebVttOrSrt(raw: String): List<SubtitleCue> {
        val cleaned = raw.replace("\r\n", "\n").replace("\r", "\n")
        val blocks = cleaned.split("\n\n")
        val cues = ArrayList<SubtitleCue>(blocks.size)
        val timeRegex = Regex(
            "(?:(\\d{1,2}):)?(\\d{2}):(\\d{2})[.,](\\d{3})\\s*-->\\s*(?:(\\d{1,2}):)?(\\d{2}):(\\d{2})[.,](\\d{3})"
        )
        val tagRegex = Regex("<[^>]+>")

        for (block in blocks) {
            val lines = block.trim().split("\n").filter { it.isNotBlank() }
            if (lines.isEmpty()) continue
            var timeLineIdx = -1
            var match: MatchResult? = null
            for (i in lines.indices) {
                val m = timeRegex.find(lines[i])
                if (m != null) {
                    timeLineIdx = i
                    match = m
                    break
                }
            }
            if (match == null || timeLineIdx < 0 || timeLineIdx >= lines.lastIndex) continue
            val g = match.groupValues
            val startMs = toMs(g[1], g[2], g[3], g[4])
            val endMs = toMs(g[5], g[6], g[7], g[8])
            if (endMs <= startMs) continue
            val cueText = lines.subList(timeLineIdx + 1, lines.size)
                .joinToString("\n")
                .replace(tagRegex, "")
                .replace("&amp;", "&")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .trim()
            if (cueText.isNotEmpty()) {
                cues.add(SubtitleCue(startMs, endMs, cueText))
            }
        }
        return cues
    }

    private fun toMs(h: String, m: String, s: String, ms: String): Long {
        val hours = h.toLongOrNull() ?: 0L
        val mins = m.toLongOrNull() ?: 0L
        val secs = s.toLongOrNull() ?: 0L
        val millis = ms.toLongOrNull() ?: 0L
        return ((hours * 3600L) + (mins * 60L) + secs) * 1000L + millis
    }

    /**
     * Transparent Media3 DataSource wrapper that strips prepended JPEG bytes from El Sitio's
     * Dec 2026 Photo-Prepend HLS (/plp/ -> /staticp/<ck>/<Q>/<code>-<hex>.jpg) MPEG-TS segments.
     * For every other URL, acts as a zero-overhead passthrough.
     */
    private class PhotoPrependStrippingDataSource(
        private val upstream: DataSource
    ) : DataSource {
        private var isPhotoStrippedSegment = false

        override fun addTransferListener(transferListener: TransferListener) {
            upstream.addTransferListener(transferListener)
        }

        override fun open(dataSpec: DataSpec): Long {
            val urlStr = dataSpec.uri.toString()
            val cut = computePhotoPrependBytes(urlStr)
            isPhotoStrippedSegment = cut > 0L

            if (cut > 0L && dataSpec.position > 0L) {
                val shifted = dataSpec.buildUpon()
                    .setPosition(dataSpec.position + cut)
                    .build()
                return upstream.open(shifted)
            }

            val upstreamLen = upstream.open(dataSpec)
            if (cut > 0L && dataSpec.position == 0L) {
                var remaining = cut
                val skipBuf = ByteArray(8192)
                while (remaining > 0L) {
                    val toRead = minOf(skipBuf.size.toLong(), remaining).toInt()
                    val n = upstream.read(skipBuf, 0, toRead)
                    if (n == C.RESULT_END_OF_INPUT) break
                    if (n > 0) remaining -= n.toLong()
                }
                return if (upstreamLen != C.LENGTH_UNSET.toLong()) {
                    (upstreamLen - cut).coerceAtLeast(0L)
                } else {
                    C.LENGTH_UNSET.toLong()
                }
            }
            return upstreamLen
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            return upstream.read(buffer, offset, length)
        }

        override fun getUri(): Uri? = upstream.uri

        override fun getResponseHeaders(): Map<String, List<String>> {
            val raw = upstream.responseHeaders
            if (!isPhotoStrippedSegment) return raw
            val patched = HashMap<String, List<String>>(raw.size + 1)
            for ((k, v) in raw) {
                if (k.equals("Content-Type", ignoreCase = true) || k.equals("Content-Length", ignoreCase = true)) {
                    continue
                }
                patched[k] = v
            }
            patched["Content-Type"] = listOf("video/mp2t")
            return patched
        }

        override fun close() {
            isPhotoStrippedSegment = false
            upstream.close()
        }

        companion object {
            private val STATICP_REGEX = Regex(
                "/staticp/([0-9a-f]{32})/[0-9a-f]{32}/[A-Za-z0-9_-]{12,48}-([0-9a-f]{1,10})\\.jpg(?:$|\\?|#)",
                setOf(RegexOption.IGNORE_CASE)
            )

            private fun computePhotoPrependBytes(url: String): Long {
                val m = STATICP_REGEX.find(url) ?: return 0L
                val ckPrefix = m.groupValues[1].take(7).toLongOrNull(16) ?: return 0L
                val hexVal = m.groupValues[2].toLongOrNull(16) ?: return 0L
                val cut = hexVal - ckPrefix
                return if (cut in 1L..50_000_000L) cut else 0L
            }
        }
    }
}
