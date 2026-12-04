package com.cinestream.vault

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.AdaptiveTrackSelection
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.exoplayer.upstream.DefaultBandwidthMeter
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONObject
import java.util.Locale

/**
 * 100% Native Android Hardware SurfaceView Cinema Player (Media3 ExoPlayer) for Amazon Fire TV.
 *
 * Features:
 * - High-bitrate initial bandwidth estimate (25 Mbps) so HLS starts on maximum HD quality immediately
 * - Interactive D-pad timeline scrubbing (press UP from controls to move freely anywhere on the bar)
 * - Native Series Season & Episode picker drawer + instant "Siguiente" episode button
 * - Crisp live WebVTT/SRT Spanish subtitles synced to ExoPlayer clock with 1-click toggle
 * - Native Fire TV D-pad remote control + automatic cloud progress sync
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
        fun onRequestClosePlayer(finalSeconds: Int, durationSeconds: Int)
        fun onFallbackToWebView(reason: String)
    }

    data class SubtitleCue(
        val startMs: Long,
        val endMs: Long,
        val text: String
    )

    data class EpisodeEntry(
        val episode: Int,
        val title: String,
        val duration: String
    )

    private data class HudAction(
        val id: String,
        val button: TextView
    )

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
        keepScreenOn = true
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

    // Native Series Episodes Drawer
    private val episodesDrawer: LinearLayout
    private val drawerHeaderTitle: TextView
    private val drawerSeasonScroll: HorizontalScrollView
    private val drawerSeasonRow: LinearLayout
    private val drawerEpisodeScroll: ScrollView
    private val drawerEpisodeList: LinearLayout

    private val hudActions: MutableList<HudAction> = mutableListOf()
    private val seasonButtons: MutableList<Pair<Int, TextView>> = mutableListOf()
    private val episodeButtons: MutableList<Pair<Int, TextView>> = mutableListOf()

    private var exoPlayer: ExoPlayer? = null
    private var trackSelector: DefaultTrackSelector? = null
    private var currentTitle: String = ""
    private var currentResolutionText: String = "HD Nativo"
    private var qualityMode: String = "max" // "max" | "720" | "auto"
    private var subtitlesEnabled: Boolean = true
    private var subtitleCues: List<SubtitleCue> = emptyList()

    // Series metadata for native episode selector
    private var isSeriesContent: Boolean = false
    private var currentSeason: Int = 1
    private var currentEpisode: Int = 1
    private var seasonsMap: MutableMap<Int, List<EpisodeEntry>> = linkedMapOf()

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

    private var isActiveSession: Boolean = false
    private var hasRenderedFirstFrame: Boolean = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val hideHudRunnable = Runnable {
        if (!isDrawerOpen) {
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
            mainHandler.postDelayed(this, 5000L)
        }
    }

    val isVisible: Boolean
        get() = isActiveSession && container.visibility == View.VISIBLE

    init {
        container.addView(playerView)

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

        // Crisp Fire TV Subtitle Overlay
        subtitleView = TextView(context).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setShadowLayer(4f, 0f, 2f, Color.BLACK)
            setPadding(dp(18), dp(8), dp(18), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.argb(195, 6, 8, 14))
                cornerRadius = dp(10).toFloat()
            }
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

        // Interactive Timeline Scrub Hint (shown when user moves UP onto timeline)
        scrubHintView = TextView(context).apply {
            text = "◀ ▶ Mueve en la barra de duración · Pulsa OK para saltar · ▼ Volver a botones"
            setTextColor(Color.parseColor("#FDE68A"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            visibility = View.GONE
            setPadding(0, 0, 0, dp(6))
        }
        bottomBar.addView(scrubHintView)

        // Interactive Timeline Bar + Live Timestamp Row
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

        // Dynamic Controls Button Row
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

        // Native Series Episodes Drawer (rendered over video cleanly with D-pad focus)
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

        rebuildHudButtons()
    }

    fun setMetadata(title: String) {
        currentTitle = title.ifBlank { "Reproduciendo" }
        mainHandler.post {
            titleTextView.text = currentTitle
        }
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
            subtitleCues = parsed
            refreshHudStyles()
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
        mainHandler.post {
            releasePlayerOnly()
            isActiveSession = true
            hasRenderedFirstFrame = false
            isDrawerOpen = false
            episodesDrawer.visibility = View.GONE
            isTimelineFocused = false
            scrubPreviewMs = -1L
            currentResolutionText = "Iniciando HD..."
            titleTextView.text = currentTitle.ifBlank { "Reproduciendo" }
            metaBadgeView.text = "Reproductor Nativo HD · Seleccionando máxima calidad..."
            loadingLabel.text = "Cargando video en alta definición..."
            loadingOverlay.visibility = View.VISIBLE
            container.visibility = View.VISIBLE
            container.requestFocus()
            rebuildHudButtons()
            setHudVisible(true)

            val headers = HashMap<String, String>()
            if (referer.isNotBlank()) headers["Referer"] = referer
            if (origin.isNotBlank()) headers["Origin"] = origin
            if (cookie.isNotBlank()) headers["Cookie"] = cookie

            val httpFactory = DefaultHttpDataSource.Factory()
                .setUserAgent(userAgent.ifBlank { "Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36" })
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(12_000)
                .setReadTimeoutMs(18_000)
                .setDefaultRequestProperties(headers)

            // Stamp IP-bound ?token= / ?cast_token= onto static /pl/ sub-playlists and segments
            val resolvingFactory = ResolvingDataSource.Factory(httpFactory) { dataSpec ->
                val reqUri = dataSpec.uri
                val reqOrigin = "${reqUri.scheme}://${reqUri.authority}"
                if (
                    tokenValue.isNotBlank() &&
                    streamOrigin.isNotBlank() &&
                    reqOrigin.equals(streamOrigin, ignoreCase = true) &&
                    reqUri.getQueryParameter(tokenName).isNullOrEmpty()
                ) {
                    val stamped = reqUri.buildUpon()
                        .appendQueryParameter(tokenName, tokenValue)
                        .build()
                    dataSpec.withUri(stamped)
                } else {
                    dataSpec
                }
            }

            // Start immediately at top HD bitrate (25 Mbps initial estimate) instead of blurry 360p/480p ramp-up
            val bandwidthMeter = DefaultBandwidthMeter.Builder(context)
                .setInitialBitrateEstimate(25_000_000L)
                .build()
            val adaptiveFactory = AdaptiveTrackSelection.Factory(
                2_000,   // minDurationForQualityIncreaseMs: climb quickly
                15_000,  // maxDurationForQualityDecreaseMs: stay crisp longer
                10_000,  // minDurationToRetainAfterDiscardMs
                0.85f    // bandwidthFraction
            )
            val selector = DefaultTrackSelector(context, adaptiveFactory)
            trackSelector = selector
            applyQualityModeToSelector()

            val mediaSourceFactory = DefaultMediaSourceFactory(resolvingFactory)
            val player = ExoPlayer.Builder(context)
                .setMediaSourceFactory(mediaSourceFactory)
                .setTrackSelector(selector)
                .setBandwidthMeter(bandwidthMeter)
                .build()

            exoPlayer = player
            playerView.player = player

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
                            setHudVisible(true)
                            emitProgressNow()
                        }
                        else -> Unit
                    }
                }

                override fun onRenderedFirstFrame() {
                    hasRenderedFirstFrame = true
                    loadingOverlay.visibility = View.GONE
                    scheduleHudAutoHide()
                }

                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    refreshHudStyles()
                    if (isPlaying) {
                        scheduleHudAutoHide()
                    } else {
                        mainHandler.removeCallbacks(hideHudRunnable)
                    }
                    emitProgressNow()
                }

                override fun onVideoSizeChanged(videoSize: VideoSize) {
                    if (videoSize.width > 0 && videoSize.height > 0) {
                        currentResolutionText = "${videoSize.height}p HD"
                        metaBadgeView.text = "$currentResolutionText · ▲ Barra de tiempo · ◀ ▶ buscar · OK pausar"
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    val reason = error.errorCodeName
                    stopAndHide(clearSubtitles = false)
                    callbacks.onFallbackToWebView(reason)
                }
            })

            val mediaItemBuilder = MediaItem.Builder()
                .setUri(Uri.parse(streamUrl))
            val lowerUrl = streamUrl.lowercase()
            if (lowerUrl.contains(".m3u8") || lowerUrl.contains("/pl/") || lowerUrl.contains("/hls/")) {
                mediaItemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8)
            }

            player.setMediaItem(mediaItemBuilder.build())
            if (startPositionSeconds > 15) {
                player.seekTo(startPositionSeconds * 1000L)
            }
            player.playWhenReady = true
            player.prepare()

            mainHandler.removeCallbacks(tickerRunnable)
            mainHandler.removeCallbacks(progressSyncRunnable)
            mainHandler.post(tickerRunnable)
            mainHandler.postDelayed(progressSyncRunnable, 5000L)
        }
    }

    fun stopAndHide(clearSubtitles: Boolean = true) {
        mainHandler.post {
            if (isActiveSession) {
                emitProgressNow()
            }
            isActiveSession = false
            hasRenderedFirstFrame = false
            isDrawerOpen = false
            isTimelineFocused = false
            scrubPreviewMs = -1L
            mainHandler.removeCallbacks(hideHudRunnable)
            mainHandler.removeCallbacks(tickerRunnable)
            mainHandler.removeCallbacks(progressSyncRunnable)
            releasePlayerOnly()
            if (clearSubtitles) {
                subtitleCues = emptyList()
            }
            subtitleView.visibility = View.GONE
            loadingOverlay.visibility = View.GONE
            episodesDrawer.visibility = View.GONE
            hudOverlay.visibility = View.GONE
            isHudVisible = false
            container.visibility = View.GONE
        }
    }

    private fun applyQualityModeToSelector() {
        val sel = trackSelector ?: return
        val builder = sel.buildUponParameters()
        when (qualityMode) {
            "max" -> {
                builder.clearVideoSizeConstraints()
                builder.setForceHighestSupportedBitrate(true)
            }
            "720" -> {
                builder.setForceHighestSupportedBitrate(false)
                builder.setMaxVideoSize(1280, 720)
            }
            else -> {
                builder.clearVideoSizeConstraints()
                builder.setForceHighestSupportedBitrate(false)
            }
        }
        sel.parameters = builder.build()
    }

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
        defs.add("quality" to "HD: Máx")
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

        // Route D-pad inside Series Episodes Drawer when open
        if (isDrawerOpen) {
            return handleDrawerKeyEvent(code)
        }

        val player = exoPlayer
        when (code) {
            KeyEvent.KEYCODE_BACK -> {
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
                    // Already at top of HUD -> keep visible & reset timer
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
            repeatCount >= 10 -> 180_000L // 3 min when holding
            repeatCount >= 4 -> 90_000L   // 1.5 min when holding
            duration >= 3_600_000L -> 30_000L // 30s per tap on movies
            else -> 15_000L               // 15s per tap on episodes
        }
        scrubPreviewMs = (basePos + direction * stepMs).coerceIn(0L, duration)
        mainHandler.removeCallbacks(hideHudRunnable)
        updateClockAndSubtitles()
    }

    private fun openEpisodesDrawer() {
        if (!isSeriesContent) return
        isDrawerOpen = true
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

    private fun triggerNextEpisode() {
        if (!isSeriesContent) return
        val currentEps = seasonsMap[currentSeason].orEmpty()
        val nextInSame = currentEps.firstOrNull { it.episode > currentEpisode }
        if (nextInSame != null) {
            stopAndHide(clearSubtitles = true)
            callbacks.onSelectEpisode(currentSeason, nextInSame.episode)
            return
        }
        val nextSeason = seasonsMap.keys.sorted().firstOrNull { it > currentSeason }
        if (nextSeason != null) {
            val firstEp = seasonsMap[nextSeason]?.firstOrNull()?.episode ?: 1
            stopAndHide(clearSubtitles = true)
            callbacks.onSelectEpisode(nextSeason, firstEp)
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
                subtitlesEnabled = !subtitlesEnabled
                refreshHudStyles()
                updateClockAndSubtitles()
                scheduleHudAutoHide()
            }
            "quality" -> {
                qualityMode = when (qualityMode) {
                    "max" -> "auto"
                    "auto" -> "720"
                    else -> "max"
                }
                applyQualityModeToSelector()
                refreshHudStyles()
                scheduleHudAutoHide()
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
        if (exoPlayer?.isPlaying == true && !isTimelineFocused && !isDrawerOpen) {
            mainHandler.postDelayed(hideHudRunnable, 4500L)
        }
    }

    private fun updateSubtitleMargin() {
        val lp = subtitleView.layoutParams as? FrameLayout.LayoutParams ?: return
        val desiredBottom = when {
            isDrawerOpen -> dp(395)
            isHudVisible -> dp(138)
            else -> dp(38)
        }
        if (lp.bottomMargin != desiredBottom) {
            lp.bottomMargin = desiredBottom
            subtitleView.layoutParams = lp
        }
    }

    private fun refreshHudStyles() {
        val playing = exoPlayer?.isPlaying == true

        // Style timeline focus state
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

        // Style HUD action buttons
        hudActions.forEachIndexed { idx, action ->
            val btn = action.button
            when (action.id) {
                "play" -> btn.text = if (playing) "⏸ Pausar" else "▶ Reproducir"
                "subs" -> btn.text = when {
                    !subtitlesEnabled -> "CC: Off"
                    subtitleCues.isNotEmpty() -> "CC: Español"
                    else -> "CC: Auto"
                }
                "quality" -> btn.text = when (qualityMode) {
                    "max" -> "HD: Máx"
                    "720" -> "HD: 720p"
                    else -> "HD: Auto"
                }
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
        val player = exoPlayer ?: return
        val realPosMs = player.currentPosition.coerceAtLeast(0L)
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

        if (!subtitlesEnabled || subtitleCues.isEmpty()) {
            if (subtitleView.visibility != View.GONE) {
                subtitleView.visibility = View.GONE
            }
            return
        }

        val activeCue = subtitleCues.firstOrNull { realPosMs in it.startMs..it.endMs }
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
}
