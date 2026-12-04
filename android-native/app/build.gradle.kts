plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appUrlProp = System.getenv("CINESTREAM_APP_URL")?.takeIf { it.isNotBlank() }
    ?: (project.findProperty("CINESTREAM_APP_URL") as String?)?.takeIf { it.isNotBlank() }
    ?: "https://ais-pre-3coe5ggx5anz2xueyjl6mt-468797739242.us-east5.run.app"

val githubRepoProp = System.getenv("CINESTREAM_GITHUB_REPO")?.takeIf { it.isNotBlank() }
    ?: (project.findProperty("CINESTREAM_GITHUB_REPO") as String?)?.takeIf { it.isNotBlank() }
    ?: ""

val signingKeystorePath = System.getenv("SIGNING_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
val signingStorePassword = System.getenv("SIGNING_STORE_PASSWORD")?.takeIf { it.isNotBlank() }
val signingKeyAlias = System.getenv("SIGNING_KEY_ALIAS")?.takeIf { it.isNotBlank() }
val signingKeyPassword = System.getenv("SIGNING_KEY_PASSWORD")?.takeIf { it.isNotBlank() }
val hasPersistentSigning = signingKeystorePath != null &&
    file(signingKeystorePath).exists() &&
    signingStorePassword != null &&
    signingKeyAlias != null &&
    signingKeyPassword != null

android {
    namespace = "com.cinestream.vault"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.cinestream.vault"
        minSdk = 22 // Compatible con Android 5.1+ y todos los Amazon Fire TV Stick (Lite, HD, 4K, 4K Max)
        targetSdk = 35
        versionCode = 15
        versionName = "1.0.14"

        buildConfigField("String", "APP_BASE_URL", "\"${appUrlProp.trim().trimEnd('/')}\"")
        buildConfigField("String", "GITHUB_REPO", "\"${githubRepoProp.trim()}\"")
    }

    signingConfigs {
        if (hasPersistentSigning) {
            create("release") {
                storeFile = file(signingKeystorePath!!)
                storePassword = signingStorePassword!!
                keyAlias = signingKeyAlias!!
                keyPassword = signingKeyPassword!!
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Firma persistente para actualizar encima sin desinstalar (fallback debug solo local)
            signingConfig = if (hasPersistentSigning) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
        debug {
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.5.1")
    implementation("androidx.media3:media3-datasource-okhttp:1.5.1")
    implementation("androidx.media3:media3-database:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
}
