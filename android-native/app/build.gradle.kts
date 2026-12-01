plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appUrlProp = System.getenv("CINESTREAM_APP_URL")?.takeIf { it.isNotBlank() }
    ?: (project.findProperty("CINESTREAM_APP_URL") as String?)?.takeIf { it.isNotBlank() }
    ?: "https://ais-pre-3coe5ggx5anz2xueyjl6mt-468797739242.us-east5.run.app"

android {
    namespace = "com.cinestream.vault"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.cinestream.vault"
        minSdk = 22 // Compatible con Android 5.1+ y todos los Amazon Fire TV Stick (Lite, HD, 4K, 4K Max)
        targetSdk = 35
        versionCode = 3
        versionName = "1.0.2"

        buildConfigField("String", "APP_BASE_URL", "\"${appUrlProp.trim().trimEnd('/')}\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Firma de depuracion lista para instalar directamente en movil y Fire Stick
            signingConfig = signingConfigs.getByName("debug")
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
}
