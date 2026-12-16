package com.cinestream.vault

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * In-App GitHub Releases APK Auto-Updater for Android Mobile & Amazon Fire TV Stick.
 * Checks BuildConfig.GITHUB_REPO (/releases/latest), downloads the signed APK with live
 * progress events, and invokes Android's secure FileProvider Package Installer.
 */
class AppUpdateManager(
    private val activity: Activity,
    private val onStatusEvent: (JSONObject) -> Unit
) {
    private val executor = Executors.newSingleThreadExecutor()
    private val isDownloading = AtomicBoolean(false)

    fun checkForUpdate() {
        val repo = BuildConfig.GITHUB_REPO.trim()
        if (repo.isEmpty() || !repo.contains("/")) {
            emitStatus(
                status = "unconfigured",
                hasUpdate = false,
                latestVersion = BuildConfig.VERSION_NAME,
                error = "Repositorio GitHub no configurado en esta compilación."
            )
            return
        }

        emitStatus(status = "checking", hasUpdate = false, latestVersion = BuildConfig.VERSION_NAME)

        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val apiUrl = URL("https://api.github.com/repos/$repo/releases/latest")
                conn = (apiUrl.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8_000
                    readTimeout = 10_000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "CineStreamVault/${BuildConfig.VERSION_NAME}")
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    emitStatus(
                        status = "error",
                        hasUpdate = false,
                        latestVersion = BuildConfig.VERSION_NAME,
                        error = if (code == 404) {
                            "No se encontró ninguna publicación pública en GitHub."
                        } else {
                            "No se pudo consultar GitHub (HTTP $code)."
                        }
                    )
                    return@execute
                }

                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val rawTag = json.optString("tag_name", "").trim()
                val latestVer = rawTag.removePrefix("v").removePrefix("V").trim()
                val releaseNotes = json.optString("body", "").trim().take(400)
                val assets = json.optJSONArray("assets")

                var apkUrl = ""
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val asset = assets.optJSONObject(i) ?: continue
                        val name = asset.optString("name", "")
                        val url = asset.optString("browser_download_url", "")
                        if (name.endsWith(".apk", ignoreCase = true) && isTrustedGithubUrl(url)) {
                            apkUrl = url
                            if (name.equals("CineStream-Vault-Android-FireTV.apk", ignoreCase = true)) {
                                break
                            }
                        }
                    }
                }

                val hasUpdate = latestVer.isNotEmpty() &&
                    apkUrl.isNotEmpty() &&
                    isNewerSemver(latestVer, BuildConfig.VERSION_NAME)

                emitStatus(
                    status = if (hasUpdate) "available" else "up_to_date",
                    hasUpdate = hasUpdate,
                    latestVersion = latestVer.ifEmpty { BuildConfig.VERSION_NAME },
                    downloadUrl = apkUrl,
                    releaseNotes = releaseNotes
                )
            } catch (e: Exception) {
                emitStatus(
                    status = "error",
                    hasUpdate = false,
                    latestVersion = BuildConfig.VERSION_NAME,
                    error = "Error de red al comprobar actualizaciones."
                )
            } finally {
                conn?.disconnect()
            }
        }
    }

    fun downloadAndInstall(downloadUrl: String) {
        val cleanUrl = downloadUrl.trim()
        if (!isTrustedGithubUrl(cleanUrl)) {
            emitStatus(
                status = "error",
                hasUpdate = false,
                latestVersion = BuildConfig.VERSION_NAME,
                error = "Enlace de actualización no válido."
            )
            return
        }
        if (!isDownloading.compareAndSet(false, true)) return

        emitStatus(
            status = "downloading",
            hasUpdate = true,
            latestVersion = "",
            downloadUrl = cleanUrl,
            progress = 1
        )

        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val updatesDir = File(activity.cacheDir, "updates").apply { mkdirs() }
                val outFile = File(updatesDir, "LaApp-update.apk")
                if (outFile.exists()) outFile.delete()

                // Follow GitHub release -> objects.githubusercontent.com redirects manually with host validation
                var currentUrl = cleanUrl
                var redirects = 0
                while (redirects < 5) {
                    val stepConn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        connectTimeout = 12_000
                        readTimeout = 25_000
                        setRequestProperty("User-Agent", "CineStreamVault/${BuildConfig.VERSION_NAME}")
                    }
                    conn = stepConn
                    val status = stepConn.responseCode
                    if (status in 301..308) {
                        val nextLoc = stepConn.getHeaderField("Location").orEmpty().trim()
                        stepConn.disconnect()
                        if (!isTrustedGithubUrl(nextLoc)) {
                            throw SecurityException("Redirect outside GitHub")
                        }
                        currentUrl = nextLoc
                        redirects++
                    } else {
                        break
                    }
                }

                val activeConn = conn ?: throw IllegalStateException("No connection")
                if (activeConn.responseCode !in 200..299) {
                    throw IllegalStateException("HTTP ${activeConn.responseCode}")
                }

                val totalBytes = activeConn.getHeaderField("Content-Length")?.trim()?.toLongOrNull()
                    ?: activeConn.contentLength.toLong()
                var downloaded = 0L
                var lastPct = -1

                activeConn.inputStream.use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                            downloaded += read
                            if (totalBytes > 0L) {
                                val pct = ((downloaded * 100L) / totalBytes).toInt().coerceIn(1, 99)
                                if (pct != lastPct && (pct - lastPct >= 3 || pct >= 98)) {
                                    lastPct = pct
                                    emitStatus(
                                        status = "downloading",
                                        hasUpdate = true,
                                        latestVersion = "",
                                        downloadUrl = cleanUrl,
                                        progress = pct
                                    )
                                }
                            }
                        }
                        output.flush()
                    }
                }

                emitStatus(
                    status = "ready_to_install",
                    hasUpdate = true,
                    latestVersion = "",
                    downloadUrl = cleanUrl,
                    progress = 100
                )

                activity.runOnUiThread {
                    launchApkInstaller(outFile)
                }
            } catch (_: Exception) {
                emitStatus(
                    status = "error",
                    hasUpdate = true,
                    latestVersion = "",
                    downloadUrl = cleanUrl,
                    error = "No se pudo descargar la actualización. Intenta de nuevo."
                )
            } finally {
                conn?.disconnect()
                isDownloading.set(false)
            }
        }
    }

    private fun launchApkInstaller(apkFile: File) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
                val permIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}")
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                activity.startActivity(permIntent)
                emitStatus(
                    status = "permission_required",
                    hasUpdate = true,
                    latestVersion = "",
                    error = "Activa 'Instalar aplicaciones desconocidas' para La App y vuelve a pulsar Actualizar."
                )
                return
            }

            val apkUri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                apkFile
            )
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.startActivity(installIntent)
        } catch (_: Exception) {
            emitStatus(
                status = "error",
                hasUpdate = true,
                latestVersion = "",
                error = "No se pudo abrir el instalador de Android."
            )
        }
    }

    private fun isTrustedGithubUrl(url: String): Boolean {
        return try {
            val uri = Uri.parse(url)
            val scheme = uri.scheme?.lowercase() ?: return false
            val host = uri.host?.lowercase() ?: return false
            val path = uri.path.orEmpty()
            if (scheme != "https") return false
            if (host == "github.com") {
                val repo = BuildConfig.GITHUB_REPO.trim().trim('/')
                return repo.isNotEmpty() && path.startsWith("/$repo/releases/", ignoreCase = true)
            }
            host == "objects.githubusercontent.com" ||
                host == "release-assets.githubusercontent.com"
        } catch (_: Exception) {
            false
        }
    }

    private fun isNewerSemver(remote: String, local: String): Boolean {
        val rParts = remote.split(".").map { it.filter { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
        val lParts = local.split(".").map { it.filter { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
        val maxLen = maxOf(rParts.size, lParts.size)
        for (i in 0 until maxLen) {
            val r = rParts.getOrElse(i) { 0 }
            val l = lParts.getOrElse(i) { 0 }
            if (r > l) return true
            if (r < l) return false
        }
        return false
    }

    private fun emitStatus(
        status: String,
        hasUpdate: Boolean,
        latestVersion: String,
        downloadUrl: String = "",
        releaseNotes: String = "",
        progress: Int = 0,
        error: String = ""
    ) {
        val payload = JSONObject().apply {
            put("status", status)
            put("hasUpdate", hasUpdate)
            put("currentVersion", BuildConfig.VERSION_NAME)
            put("currentVersionCode", BuildConfig.VERSION_CODE)
            put("latestVersion", latestVersion)
            put("downloadUrl", downloadUrl)
            put("releaseNotes", releaseNotes)
            put("progress", progress)
            put("error", error)
            put("githubRepo", BuildConfig.GITHUB_REPO)
        }
        onStatusEvent(payload)
    }
}
