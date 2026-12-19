package dev.flaremo.ui

import androidx.compose.runtime.Composable

/** 平台最小动作桥：剪贴板与外部链接（配对浏览器打开）。 */
interface PlatformActions {
    fun copyText(text: String)
    fun openUrl(url: String): Boolean
}

@Composable
expect fun PlatformBackHandler(enabled: Boolean, onBack: () -> Unit)

@Composable
expect fun rememberPlatformActions(): PlatformActions
