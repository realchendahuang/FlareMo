package dev.flaremo.android

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import dev.flaremo.ui.FlareMoPhoneApp
import dev.flaremo.ui.theme.AppearanceMode

/**
 * Android 唯一的 Activity。
 *
 * - 核心依赖（SQLite 工作区、Ktor Client、SyncController）托管于 [FlareMoApplication]，配置变更零重建；
 * - 外观偏好保存在应用级 `SharedPreferences`，切换实例绝不跳变主题；
 * - `onCreate` 同步读取外观偏好并初始化 Edge-to-Edge 状态栏/导航栏明暗，彻底消除暗色冷启亮色闪烁；
 * - 支持 Android 系统 `ACTION_SEND` 文本分享直达速记编辑器；
 * - 同步循环遵循 §7.5：onStart 启动、onStop（非配置变更时）停止，仅在前台运行。
 */
class MainActivity : ComponentActivity() {
    private val app: FlareMoApplication
        get() = application as FlareMoApplication

    private var incomingSharedText by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        val appPrefs = applicationContext.getSharedPreferences(APP_PREFS_NAME, Context.MODE_PRIVATE)
        val savedAppearance = AppearanceMode.fromWire(appPrefs.getString(AppearanceMode.SETTING_KEY, null))
        applyEdgeToEdge(darkTheme = resolveInitialDark(savedAppearance))
        super.onCreate(savedInstanceState)

        if (savedInstanceState == null) {
            handleShareIntent(intent)
        }

        val flareMoApp = app
        setContent {
            FlareMoPhoneApp(
                repository = flareMoApp.workspaces.repository,
                sync = flareMoApp.sync,
                initialAppearance = savedAppearance,
                onAppearanceChanged = { mode ->
                    appPrefs.edit { putString(AppearanceMode.SETTING_KEY, mode.wireValue) }
                },
                initialSharedText = incomingSharedText,
                onSharedTextConsumed = { incomingSharedText = null },
                appVersionName = BuildConfig.VERSION_NAME,
                onDarkThemeChanged = { dark -> applyEdgeToEdge(darkTheme = dark) },
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShareIntent(intent)
    }

    override fun onStart() {
        super.onStart()
        app.sync.start(app.syncScope)
    }

    override fun onStop() {
        if (!isChangingConfigurations) {
            app.sync.stop()
        }
        super.onStop()
    }

    private fun resolveInitialDark(mode: AppearanceMode): Boolean = when (mode) {
        AppearanceMode.LIGHT -> false
        AppearanceMode.DARK -> true
        AppearanceMode.SYSTEM -> {
            val nightMask = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
            nightMask == Configuration.UI_MODE_NIGHT_YES
        }
    }

    private fun applyEdgeToEdge(darkTheme: Boolean) {
        val barStyle = if (darkTheme) {
            SystemBarStyle.dark(Color.TRANSPARENT)
        } else {
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        }
        enableEdgeToEdge(
            statusBarStyle = barStyle,
            navigationBarStyle = barStyle,
        )
    }

    private fun handleShareIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        if (intent.type?.startsWith("text/") != true) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
        val combined = when {
            subject.isNotEmpty() && text.isNotEmpty() && !text.contains(subject) -> "$subject\n$text"
            text.isNotEmpty() -> text
            subject.isNotEmpty() -> subject
            else -> ""
        }
        if (combined.isNotEmpty()) {
            incomingSharedText = combined
        }
    }

    private companion object {
        const val APP_PREFS_NAME = "flaremo_app_prefs"
    }
}
