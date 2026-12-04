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
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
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
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView

/**
 * 100% Native Android Hardware SurfaceView Cinema Player (Media3 ExoPlayer) for Amazon Fire TV.
 *
 * Replaces Amazon Fire OS's buggy WebView MSE/Hls.js rendering completely:
 * - Zero black screen with working audio (uses hardware MediaCodec -> SurfaceView directly)
 * - Zero half-screen cropping or shrinking on cursor movement (native MATCH_PARENT AspectRatioFrameLayout)
 * - Zero stuck third-party player UI or ads/QR overlays
 * - Crisp live WebVTT/SRT Spanish subtitles synced to ExoPlayer clock with 1-click toggle
 * - Native Fire TV D-pad remote control (OK = Play/Pause, Left/Right = Seek ±10s, Back = Exit & save progress)
 */
@OptIn(UnstableApi::class)
class NativeTvPlayerOverlay(
    private val context: Context,
    private val callbacks: Callbacks
) {
    interface Callbacks {
        fun onProgressUpdate(currentSeconds: Int, durationSeconds: Int, isPlaying: Boolean)
        fun onRequestNextServer()
        fun onRequestClosePlayer(finalSeconds: Int, durationSeconds: Int)
        fun onFallbackToWebView(reason: String)
    }

    data class SubtitleCue(
        val startMs: Long,
        val endMs: Long,
        val text: String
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
    private val timeTextView: TextView
    private val progressTrack: FrameLayout
    private val progressFill: View
    private val hudButtons: MutableList<TextView> = mutableListOf()
    private val playPauseBtn: TextView
    private val subtitleToggleBtn: TextView

    private var exoPlayer: ExoPlayer? = null
    private var currentTitle: String = ""
    private var currentResolutionText: String = "HD Nativo"
    private var subtitlesEnabled: Boolean = true
    private var subtitleCues: List<SubtitleCue> = emptyList()
    private var focusedHudIndex: Int = 1 // Default to Play/Pause button
    private var isHudVisible: Boolean = false
    private var isActiveSession: Boolean = false
    private var hasRenderedFirstFrame: Boolean = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val hideHudRunnable = Runnable { setHudVisible(false) }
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

        // Centered loading indicator (hidden automatically as soon as first video frame renders)
        loadingLabel = TextView(context).apply {
            text = "Cargando video en reproductor nativo..."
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

        // Crisp Fire TV Subtitle Overlay (clean cinema typography, zero WebView lag)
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
                intArrayOf(Color.argb(225, 4, 6, 10), Color.TRANSPARENT)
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
            text = "Reproductor Nativo HD · Control remoto: OK pausar · ◀ ▶ adelantar/retroceder"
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
            setPadding(dp(36), dp(22), dp(36), dp(24))
            background = GradientDrawable(
                GradientDrawable.Orientation.BOTTOM_TOP,
                intArrayOf(Color.argb(235, 4, 6, 10), Color.argb(175, 4, 6, 10), Color.TRANSPARENT)
            )
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            )
        }

        // Progress bar + live timestamp row
        val timeRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(14)
            }
        }
        progressTrack = FrameLayout(context).apply {
            background = GradientDrawable().apply {
                setColor(Color.argb(90, 255, 255, 255))
                cornerRadius = dp(4).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(0, dp(7), 1f).apply {
                rightMargin = dp(16)
            }
        }
        progressFill = View(context).apply {
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F59E0B"))
                cornerRadius = dp(4).toFloat()
            }
            layoutParams = FrameLayout.LayoutParams(0, FrameLayout.LayoutParams.MATCH_PARENT)
        }
        progressTrack.addView(progressFill)

        timeTextView = TextView(context).apply {
            text = "00:00 / 00:00"
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.MONOSPACE
        }
        timeRow.addView(progressTrack)
        timeRow.addView(timeTextView)
        bottomBar.addView(timeRow)

        // Controls button row
        val buttonRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val rewindBtn = createHudButton("⏪ -10s")
        playPauseBtn = createHudButton("⏸ Pausar")
        val forwardBtn = createHudButton("+10s ⏩")
        subtitleToggleBtn = createHudButton("CC: Activo")
        val nextServerBtn = createHudButton("↻ Servidor")
        val exitBtn = createHudButton("✕ Salir")

        hudButtons.addAll(listOf(rewindBtn, playPauseBtn, forwardBtn, subtitleToggleBtn, nextServerBtn, exitBtn))
        hudButtons.forEachIndexed { idx, btn ->
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(44)
            ).apply {
                if (idx > 0) leftMargin = dp(10)
            }
            btn.layoutParams = lp
            btn.setOnClickListener { activateHudButton(idx) }
            buttonRow.addView(btn)
        }
        bottomBar.addView(buttonRow)
        hudOverlay.addView(bottomBar)
        container.addView(hudOverlay)
    }

    fun setMetadata(title: String) {
        currentTitle = title.ifBlank { "Reproduciendo" }
        mainHandler.post {
            titleTextView.text = currentTitle
        }
    }

    fun updateSubtitlesFromVtt(rawVtt: String) {
        val parsed = parseWebVttOrSrt(rawVtt)
        if (parsed.isEmpty()) return
        mainHandler.post {
            subtitleCues = parsed
            refreshHudButtonStyles()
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
            currentResolutionText = "Cargando..."
            titleTextView.text = currentTitle.ifBlank { "Reproduciendo" }
            metaBadgeView.text = "Reproductor Nativo HD · Iniciando flujo de video..."
            loadingLabel.text = "Iniciando reproducción nativa en HD..."
            loadingOverlay.visibility = View.VISIBLE
            container.visibility = View.VISIBLE
            container.requestFocus()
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

            // Stamp IP-bound ?token= / ?cast_token= onto static /pl/ sub-playlists and segments,
            // matching El Sitio's TokenLoader behavior 1:1.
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

            val mediaSourceFactory = DefaultMediaSourceFactory(resolvingFactory)
            val player = ExoPlayer.Builder(context)
                .setMediaSourceFactory(mediaSourceFactory)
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
                            refreshPlayPauseLabel()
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
                    refreshPlayPauseLabel()
                    if (isPlaying) {
                        scheduleHudAutoHide()
                    } else {
                        mainHandler.removeCallbacks(hideHudRunnable)
                    }
                    emitProgressNow()
                }

                override fun onVideoSizeChanged(videoSize: VideoSize) {
                    if (videoSize.width > 0 && videoSize.height > 0) {
                        currentResolutionText = "${videoSize.height}p Nativo"
                        metaBadgeView.text = "$currentResolutionText · OK pausar · ◀ ▶ buscar · ▲▼ menú"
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
            mainHandler.removeCallbacks(hideHudRunnable)
            mainHandler.removeCallbacks(tickerRunnable)
            mainHandler.removeCallbacks(progressSyncRunnable)
            releasePlayerOnly()
            if (clearSubtitles) {
                subtitleCues = emptyList()
            }
            subtitleView.visibility = View.GONE
            loadingOverlay.visibility = View.GONE
            hudOverlay.visibility = View.GONE
            isHudVisible = false
            container.visibility = View.GONE
        }
    }

    fun handleKeyEvent(event: KeyEvent): Boolean {
        if (!isVisible) return false
        val code = event.keyCode
        if (event.action != KeyEvent.ACTION_DOWN) {
            return code == KeyEvent.KEYCODE_DPAD_CENTER ||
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
        }

        val player = exoPlayer
        when (code) {
            KeyEvent.KEYCODE_BACK -> {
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
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN -> {
                setHudVisible(!isHudVisible)
                return true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                if (!isHudVisible) {
                    seekByMs(-10_000L)
                    setHudVisible(true)
                } else {
                    focusedHudIndex = (focusedHudIndex - 1).coerceAtLeast(0)
                    refreshHudButtonStyles()
                    scheduleHudAutoHide()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (!isHudVisible) {
                    seekByMs(10_000L)
                    setHudVisible(true)
                } else {
                    focusedHudIndex = (focusedHudIndex + 1).coerceAtMost(hudButtons.size - 1)
                    refreshHudButtonStyles()
                    scheduleHudAutoHide()
                }
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                if (!isHudVisible) {
                    togglePlayPause()
                    setHudVisible(true)
                } else {
                    activateHudButton(focusedHudIndex)
                }
                return true
            }
        }
        return false
    }

    private fun activateHudButton(index: Int) {
        when (index) {
            0 -> {
                seekByMs(-10_000L)
                scheduleHudAutoHide()
            }
            1 -> {
                togglePlayPause()
                scheduleHudAutoHide()
            }
            2 -> {
                seekByMs(10_000L)
                scheduleHudAutoHide()
            }
            3 -> {
                subtitlesEnabled = !subtitlesEnabled
                refreshHudButtonStyles()
                updateClockAndSubtitles()
                scheduleHudAutoHide()
            }
            4 -> {
                stopAndHide(clearSubtitles = true)
                callbacks.onRequestNextServer()
            }
            5 -> {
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
        refreshPlayPauseLabel()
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
        hudOverlay.visibility = if (visible) View.VISIBLE else View.GONE
        updateSubtitleMargin()
        if (visible) {
            refreshPlayPauseLabel()
            refreshHudButtonStyles()
            updateClockAndSubtitles()
            scheduleHudAutoHide()
        } else {
            mainHandler.removeCallbacks(hideHudRunnable)
        }
    }

    private fun scheduleHudAutoHide() {
        mainHandler.removeCallbacks(hideHudRunnable)
        if (exoPlayer?.isPlaying == true) {
            mainHandler.postDelayed(hideHudRunnable, 4200L)
        }
    }

    private fun updateSubtitleMargin() {
        val lp = subtitleView.layoutParams as? FrameLayout.LayoutParams ?: return
        val desiredBottom = if (isHudVisible) dp(126) else dp(38)
        if (lp.bottomMargin != desiredBottom) {
            lp.bottomMargin = desiredBottom
            subtitleView.layoutParams = lp
        }
    }

    private fun refreshPlayPauseLabel() {
        val playing = exoPlayer?.isPlaying == true
        playPauseBtn.text = if (playing) "⏸ Pausar" else "▶ Reproducir"
    }

    private fun refreshHudButtonStyles() {
        subtitleToggleBtn.text = when {
            !subtitlesEnabled -> "CC: Off"
            subtitleCues.isNotEmpty() -> "CC: Español"
            else -> "CC: Auto"
        }
        hudButtons.forEachIndexed { idx, btn ->
            val isFocused = idx == focusedHudIndex
            val isExit = idx == hudButtons.lastIndex
            val bg = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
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
            btn.background = bg
            btn.setTextColor(if (isFocused) Color.parseColor("#090A0F") else Color.WHITE)
        }
    }

    private fun updateClockAndSubtitles() {
        val player = exoPlayer ?: return
        val posMs = player.currentPosition.coerceAtLeast(0L)
        val durMs = player.duration.coerceAtLeast(0L)

        timeTextView.text = "${formatMs(posMs)} / ${formatMs(durMs)}"
        val trackWidth = progressTrack.width
        if (trackWidth > 0 && durMs > 0L) {
            val fillWidth = ((posMs.toDouble() / durMs.toDouble()).coerceIn(0.0, 1.0) * trackWidth).toInt()
            val lp = progressFill.layoutParams
            if (lp.width != fillWidth) {
                lp.width = fillWidth
                progressFill.layoutParams = lp
            }
        }

        if (!subtitlesEnabled || subtitleCues.isEmpty()) {
            if (subtitleView.visibility != View.GONE) {
                subtitleView.visibility = View.GONE
            }
            return
        }

        val activeCue = subtitleCues.firstOrNull { posMs in it.startMs..it.endMs }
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
    }

    private fun createHudButton(label: String): TextView {
        return TextView(context).apply {
            text = label
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(16), 0, dp(16), 0)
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
            String.format("%d:%02d:%02d", hours, mins, secs)
        } else {
            String.format("%02d:%02d", mins, secs)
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
