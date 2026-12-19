package dev.flaremo.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** 应用外观模式（应用级偏好，不随多实例切换改变）。 */
enum class AppearanceMode(val wireValue: String, val label: String) {
    SYSTEM("system", "跟随系统"),
    LIGHT("light", "浅色"),
    DARK("dark", "深色"),
    ;

    companion object {
        const val SETTING_KEY = "appearance_mode"

        fun fromWire(raw: String?): AppearanceMode =
            entries.firstOrNull { it.wireValue == raw } ?: SYSTEM
    }
}

/**
 * Tone UI (TN-BRAND-111 v1.3) 移动端语义令牌桥接层。
 *
 * **严格单源**：全部颜色均直接取自 `scripts/apple/gen-theme.mjs` 生成的 [FlareMoTheme.colors]，
 * 零手写十六进制色值，确保与 Web 端及 iOS 端逐位同源。
 */
@Immutable
data class ToneColors(
    val isDark: Boolean,
    val canvas: Color,
    val surface: Color,
    val subtle: Color,
    val elevated: Color,
    val ink: Color,
    val inkSecondary: Color,
    val inkMuted: Color,
    val inkFaint: Color,
    val border: Color,
    val borderControl: Color,
    val specularTop: Color,
    val primaryAction: Color,
    val onPrimaryAction: Color,
    val accent: Color,
    val onAccent: Color,
    val danger: Color,
    val onDanger: Color,
    val dangerInk: Color,
    val dangerSoft: Color,
    val dangerBorder: Color,
    val snackbarBg: Color,
    val snackbarInk: Color,
    val snackbarAction: Color,
    val successEmphasis: Color,
    val warningEmphasis: Color,
    val infoEmphasis: Color,
    val overlayBar: Color,
)

@Immutable
data class ToneTypography(
    val display: TextStyle = TextStyle(
        fontSize = 24.sp,
        lineHeight = 30.sp,
        fontWeight = FontWeight.SemiBold,
        fontFeatureSettings = "tnum",
    ),
    val h1: TextStyle = TextStyle(
        fontSize = 20.sp,
        lineHeight = 28.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    val h2: TextStyle = TextStyle(
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    val cardTitle: TextStyle = TextStyle(
        fontSize = 15.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.Medium,
    ),
    val body: TextStyle = TextStyle(
        fontSize = 15.sp,
        lineHeight = 26.sp,
        fontWeight = FontWeight.Normal,
    ),
    val input: TextStyle = TextStyle(
        fontSize = 16.sp,
        lineHeight = 24.sp,
        fontWeight = FontWeight.Normal,
    ),
    val callout: TextStyle = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Normal,
    ),
    val button: TextStyle = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Medium,
    ),
    val label: TextStyle = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Medium,
    ),
    val caption: TextStyle = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Normal,
    ),
    val metaNumber: TextStyle = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Normal,
        fontFeatureSettings = "tnum",
    ),
    val mono: TextStyle = TextStyle(
        fontSize = 13.sp,
        lineHeight = 20.sp,
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Normal,
    ),
    val pairingCode: TextStyle = TextStyle(
        fontSize = 28.sp,
        lineHeight = 36.sp,
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 2.sp,
        fontFeatureSettings = "tnum",
    ),
)

object ToneTheme {
    val typography: ToneTypography = ToneTypography()

    val radii: FlareMoRadii
        @Composable
        @ReadOnlyComposable
        get() = FlareMoTheme.radii

    @Composable
    @ReadOnlyComposable
    fun resolveDark(mode: AppearanceMode): Boolean = when (mode) {
        AppearanceMode.SYSTEM -> isSystemInDarkTheme()
        AppearanceMode.LIGHT -> false
        AppearanceMode.DARK -> true
    }

    val colors: ToneColors
        @Composable
        @ReadOnlyComposable
        get() {
            val base = FlareMoTheme.colors
            val dark = base.canvas == FlareMoDarkColors.canvas
            return ToneColors(
                isDark = dark,
                canvas = base.canvas,
                surface = base.surface,
                subtle = base.surfaceSubtle,
                elevated = base.surfaceElevated,
                ink = base.ink,
                inkSecondary = base.inkSecondary,
                inkMuted = base.inkMuted,
                inkFaint = base.inkFaint,
                border = base.border,
                borderControl = base.borderControl,
                specularTop = base.specularTop,
                primaryAction = base.purePrimary,
                onPrimaryAction = base.onPurePrimary,
                accent = base.brandAccent,
                onAccent = base.onBrandAccent,
                danger = base.danger,
                onDanger = base.onDanger,
                dangerInk = base.dangerInk,
                dangerSoft = base.dangerSoft,
                dangerBorder = base.dangerBorder,
                // Snackbar 在亮/暗双模均用高对比深墨底 + brand400 (#FB794A，对比度 > 6.2:1 远超 AA 4.5:1)
                snackbarBg = if (dark) base.surfaceElevated else base.purePrimary,
                snackbarInk = if (dark) base.ink else base.onPurePrimary,
                snackbarAction = base.brand400,
                successEmphasis = base.successEmphasis,
                warningEmphasis = base.warningEmphasis,
                infoEmphasis = base.infoEmphasis,
                overlayBar = base.overlayBar,
            )
        }
}

/** 48dp Android 无障碍触控热区兜底。 */
fun Modifier.toneTouchTarget(): Modifier = this.sizeIn(minWidth = 48.dp, minHeight = 48.dp)

/** Tone UI 不透明卡片表面（亮色暖灰发丝边 / 暗色单调明度阶梯 + 1px 顶高光）。 */
fun Modifier.toneSurfaceCard(
    colors: ToneColors,
    shape: Shape = RoundedCornerShape(16.dp),
): Modifier = this
    .clip(shape)
    .background(colors.surface)
    .border(1.dp, colors.border, shape)
    .drawBehind {
        if (colors.isDark) {
            drawLine(
                color = colors.specularTop,
                start = Offset(16f, 0.5f),
                end = Offset(size.width - 16f, 0.5f),
                strokeWidth = 1f,
            )
        }
    }

/** 控件描边（输入框、次级描边按钮）：统一 1dp 满足 WCAG 1.4.11 >= 3:1。 */
fun Modifier.toneControlField(
    colors: ToneColors,
    focused: Boolean = false,
    shape: Shape = RoundedCornerShape(10.dp),
): Modifier = composed {
    val strokeColor = if (focused) colors.ink else colors.borderControl
    this
        .clip(shape)
        .background(colors.surface)
        .border(1.dp, strokeColor, shape)
}
