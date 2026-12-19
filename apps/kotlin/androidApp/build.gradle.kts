import java.io.File
import java.util.Properties

// Android App：壳工程 + 平台集成（Keystore 安全凭据、多实例库隔离、ACTION_SEND 分享、Edge-to-Edge、R8 发布构建）。
// 界面逻辑全部在 :shared-ui（与桌面端共用）。
plugins {
    alias(libs.plugins.androidApplication)
    // AGP 9 起 Kotlin 支持内置在 android 插件里，不能再叠加 org.jetbrains.kotlin.android。
    alias(libs.plugins.composeCompiler)
}

val localKeystoreProps = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.isFile) {
        file.inputStream().use { load(it) }
    }
}

fun signingSecret(envKey: String, propKey: String): String? =
    System.getenv(envKey)?.takeIf { it.isNotBlank() }
        ?: localKeystoreProps.getProperty(propKey)?.takeIf { it.isNotBlank() }

val releaseStorePath = signingSecret("FLAREMO_KEYSTORE_PATH", "storeFile")
val releaseStorePassword = signingSecret("FLAREMO_KEYSTORE_PASSWORD", "storePassword")
val releaseKeyAlias = signingSecret("FLAREMO_KEY_ALIAS", "keyAlias")
val releaseKeyPassword = signingSecret("FLAREMO_KEY_PASSWORD", "keyPassword")
val hasReleaseSigning = !releaseStorePath.isNullOrBlank() &&
    File(releaseStorePath).isFile &&
    !releaseStorePassword.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    !releaseKeyPassword.isNullOrBlank()
val signReleaseWithDebug = providers.gradleProperty("flaremo.releaseSignWithDebug")
    .orNull
    ?.equals("true", ignoreCase = true) == true

android {
    namespace = "dev.flaremo.android"
    compileSdk = libs.versions.androidCompileSdk.get().toInt()

    defaultConfig {
        applicationId = "app.flaremo.android"
        minSdk = libs.versions.androidMinSdk.get().toInt()
        targetSdk = libs.versions.androidTargetSdk.get().toInt()
        versionCode = providers.gradleProperty("flaremo.versionCode")
            .orNull
            ?.toIntOrNull()
            ?: 1
        versionName = providers.gradleProperty("flaremo.versionName")
            .orNull
            ?.takeIf { it.isNotBlank() }
            ?: "0.33.0"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = File(releaseStorePath!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ""
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            signingConfig = when {
                hasReleaseSigning -> signingConfigs.getByName("release")
                signReleaseWithDebug -> signingConfigs.getByName("debug")
                else -> null
            }
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    packaging {
        resources {
            excludes += setOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "/META-INF/versions/**",
            )
        }
    }
}

kotlin {
    jvmToolchain(21)
}

dependencies {
    implementation(project(":shared-ui"))
    implementation(project(":core-sync"))
    implementation(project(":core-network"))
    implementation(libs.androidx.activity.compose)
    testImplementation(kotlin("test-junit"))
}
