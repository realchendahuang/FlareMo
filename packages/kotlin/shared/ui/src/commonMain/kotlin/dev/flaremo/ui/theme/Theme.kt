// 本文件由 scripts/apple/gen-theme.mjs 从 apps/web/src/styles/tone.css 与 apps/web/src/index.css 生成，请勿手改。
// 重新生成：node scripts/apple/gen-theme.mjs（或 pnpm apple:theme）
//
// Compose 没有 oklch，颜色在生成期就转成 ARGB；同一份转换也用于 Swift 侧，
// 两端色值逐位相同。禁止在 Kotlin 业务代码里手写十六进制色值。

package dev.flaremo.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Tone UI (TN-BRAND-111 v1.3 · Radix Sand × Pure Ink) 全部颜色 token，亮/暗各一份。 */
@Immutable
data class FlareMoColors(
    /** `--tone-bg` */
    val canvas: Color,
    /** `--tone-bg-surface` */
    val surface: Color,
    /** `--tone-bg-subtle` */
    val surfaceSubtle: Color,
    /** `--tone-bg-elevated` */
    val surfaceElevated: Color,
    /** `--tone-glass-bar-bg` */
    val overlayBar: Color,
    /** `--tone-ink` */
    val ink: Color,
    /** `--tone-ink-secondary` */
    val inkSecondary: Color,
    /** `--tone-ink-muted` */
    val inkMuted: Color,
    /** `--tone-ink-faint` */
    val inkFaint: Color,
    /** `--tone-primary` */
    val purePrimary: Color,
    /** `--tone-ink-on-primary` */
    val onPurePrimary: Color,
    /** `--tone-border-control` */
    val borderControl: Color,
    /** `--tone-specular-top` */
    val specularTop: Color,
    /** `--tone-accent` */
    val brandAccent: Color,
    /** `--brand-gradient-foreground` */
    val onBrandAccent: Color,
    /** `--tone-danger` */
    val danger: Color,
    /** `--tone-ink-on-danger` */
    val onDanger: Color,
    /** `--tone-danger-ink` */
    val dangerInk: Color,
    /** `--tone-danger-soft` */
    val dangerSoft: Color,
    /** `--tone-danger-border` */
    val dangerBorder: Color,
    /** `--brand-50` */
    val brand50: Color,
    /** `--brand-100` */
    val brand100: Color,
    /** `--brand-200` */
    val brand200: Color,
    /** `--brand-300` */
    val brand300: Color,
    /** `--brand-400` */
    val brand400: Color,
    /** `--brand-500` */
    val brand500: Color,
    /** `--brand-600` */
    val brand600: Color,
    /** `--brand-700` */
    val brand700: Color,
    /** `--brand-coral` */
    val brandCoral: Color,
    /** `--background` */
    val background: Color,
    /** `--foreground` */
    val foreground: Color,
    /** `--card` */
    val card: Color,
    /** `--card-foreground` */
    val cardForeground: Color,
    /** `--popover` */
    val popover: Color,
    /** `--popover-foreground` */
    val popoverForeground: Color,
    /** `--secondary` */
    val secondary: Color,
    /** `--secondary-foreground` */
    val secondaryForeground: Color,
    /** `--accent` */
    val accent: Color,
    /** `--accent-foreground` */
    val accentForeground: Color,
    /** `--muted` */
    val muted: Color,
    /** `--muted-foreground` */
    val mutedForeground: Color,
    /** `--tone-primary` */
    val primary: Color,
    /** `--tone-ink-on-primary` */
    val primaryForeground: Color,
    /** `--destructive` */
    val destructive: Color,
    /** `--success` */
    val success: Color,
    /** `--success-foreground` */
    val successForeground: Color,
    /** `--warning` */
    val warning: Color,
    /** `--warning-foreground` */
    val warningForeground: Color,
    /** `--info` */
    val info: Color,
    /** `--info-foreground` */
    val infoForeground: Color,
    /** `--success-emphasis` */
    val successEmphasis: Color,
    /** `--warning-emphasis` */
    val warningEmphasis: Color,
    /** `--info-emphasis` */
    val infoEmphasis: Color,
    /** `--border` */
    val border: Color,
    /** `--tone-border-control` */
    val input: Color,
    /** `--ring` */
    val ring: Color,
    /** `--tone-glass-bg` */
    val glassTint: Color,
    /** `--tone-glass-specular` */
    val glassRim: Color,
    /** `--tone-glass-border` */
    val glassEdge: Color,
    /** `--tone-border-subtle` */
    val glassShadow: Color,
)

val FlareMoLightColors = FlareMoColors(
        canvas = Color(0xFFF7F7F5),
        surface = Color(0xFFFFFFFF),
        surfaceSubtle = Color(0xFFF2F2EF),
        surfaceElevated = Color(0xFFFFFFFF),
        overlayBar = Color(0xDBF7F7F5),
        ink = Color(0xFF1A1A17),
        inkSecondary = Color(0xFF383733),
        inkMuted = Color(0xFF504F4A),
        inkFaint = Color(0xFF63625D),
        purePrimary = Color(0xFF1A1A17),
        onPurePrimary = Color(0xFFFDFDFC),
        borderControl = Color(0xFF8F8D86),
        specularTop = Color(0x00FFFFFF),
        brandAccent = Color(0xFFE4512C),
        onBrandAccent = Color(0xFFFFFFFF),
        danger = Color(0xFFCE2D32),
        onDanger = Color(0xFFFFFFFF),
        dangerInk = Color(0xFFBF2328),
        dangerSoft = Color(0xFFFDF1F2),
        dangerBorder = Color(0xFFF4D1D2),
        brand50 = Color(0xFFFFEEE3),
        brand100 = Color(0xFFFFDFCB),
        brand200 = Color(0xFFFFC2A2),
        brand300 = Color(0xFFFF9C73),
        brand400 = Color(0xFFFB794A),
        brand500 = Color(0xFFE4512C),
        brand600 = Color(0xFFCC2A1B),
        brand700 = Color(0xFFA9141C),
        brandCoral = Color(0xFFF14254),
        background = Color(0xFFF7F7F5),
        foreground = Color(0xFF1A1A17),
        card = Color(0xFFFFFFFF),
        cardForeground = Color(0xFF1A1A17),
        popover = Color(0xFFFFFFFF),
        popoverForeground = Color(0xFF1A1A17),
        secondary = Color(0xFFF3F3F2),
        secondaryForeground = Color(0xFF1A1A17),
        accent = Color(0xFFF2F2EF),
        accentForeground = Color(0xFF1A1A17),
        muted = Color(0xFFF2F2EF),
        mutedForeground = Color(0xFF504F4A),
        primary = Color(0xFF1A1A17),
        primaryForeground = Color(0xFFFDFDFC),
        destructive = Color(0xFFCE2D32),
        success = Color(0xFF1A7E64),
        successForeground = Color(0xFFF4FAF5),
        warning = Color(0xFFD99B18),
        warningForeground = Color(0xFF1A1A17),
        info = Color(0xFF3B82AF),
        infoForeground = Color(0xFFF6F9FB),
        successEmphasis = Color(0xFF036639),
        warningEmphasis = Color(0xFF804D0C),
        infoEmphasis = Color(0xFF185A89),
        border = Color(0xFFE6E6E1),
        input = Color(0xFF8F8D86),
        ring = Color(0xFFFB794A),
        glassTint = Color(0xB8FFFFFF),
        glassRim = Color(0xEBFFFFFF),
        glassEdge = Color(0x141A1A17),
        glassShadow = Color(0x0E1A1A17),
)

val FlareMoDarkColors = FlareMoColors(
        canvas = Color(0xFF111110),
        surface = Color(0xFF191918),
        surfaceSubtle = Color(0xFF141413),
        surfaceElevated = Color(0xFF222220),
        overlayBar = Color(0xD1111110),
        ink = Color(0xFFF0F0EC),
        inkSecondary = Color(0xFFD2D0C9),
        inkMuted = Color(0xFFB3B1A9),
        inkFaint = Color(0xFF929088),
        purePrimary = Color(0xFFF0F0EC),
        onPurePrimary = Color(0xFF111110),
        borderControl = Color(0xFF696760),
        specularTop = Color(0x0EFFFFFF),
        brandAccent = Color(0xFFFB794A),
        onBrandAccent = Color(0xFFFFFFFF),
        danger = Color(0xFFC6292E),
        onDanger = Color(0xFFFFFFFF),
        dangerInk = Color(0xFFFF9592),
        dangerSoft = Color(0x29CF2E33),
        dangerBorder = Color(0x57E5484D),
        brand50 = Color(0xFFFFEEE3),
        brand100 = Color(0xFFFFDFCB),
        brand200 = Color(0xFFFFC2A2),
        brand300 = Color(0xFFFF9C73),
        brand400 = Color(0xFFFB794A),
        brand500 = Color(0xFFE4512C),
        brand600 = Color(0xFFCC2A1B),
        brand700 = Color(0xFFA9141C),
        brandCoral = Color(0xFFF14254),
        background = Color(0xFF111110),
        foreground = Color(0xFFF0F0EC),
        card = Color(0xFF191918),
        cardForeground = Color(0xFFF0F0EC),
        popover = Color(0xFF1E1E1C),
        popoverForeground = Color(0xFFF0F0EC),
        secondary = Color(0xFF222220),
        secondaryForeground = Color(0xFFF0F0EC),
        accent = Color(0xFF222220),
        accentForeground = Color(0xFFF0F0EC),
        muted = Color(0xFF222220),
        mutedForeground = Color(0xFFB3B1A9),
        primary = Color(0xFFF0F0EC),
        primaryForeground = Color(0xFF111110),
        destructive = Color(0xFFC6292E),
        success = Color(0xFF17785E),
        successForeground = Color(0xFF031108),
        warning = Color(0xFFFFC53D),
        warningForeground = Color(0xFF211201),
        info = Color(0xFF60A7D6),
        infoForeground = Color(0xFF020F19),
        successEmphasis = Color(0xFF88D9A5),
        warningEmphasis = Color(0xFFF0C781),
        infoEmphasis = Color(0xFF8DCCF9),
        border = Color(0xFF252522),
        input = Color(0xFF696760),
        ring = Color(0xFFFB794A),
        glassTint = Color(0xB8181817),
        glassRim = Color(0x3DFFFFFF),
        glassEdge = Color(0x21FFFFFF),
        glassShadow = Color(0x0FF0F0EC),
)

/** Tone UI Apple G² 连续曲率圆角阶梯（6 / 10 / 16 / 22 / 999dp）。控件/卡片/弹窗对应 md/lg/xl。 */
@Immutable
data class FlareMoRadii(
    val sm: Dp = 6.dp,
    val md: Dp = 10.dp,
    val lg: Dp = 16.dp,
    val xl: Dp = 22.dp,
    val xxl: Dp = 22.dp,
    val xxxl: Dp = 26.dp,
    val pill: Dp = 999.dp,
    val control: Dp = 10.dp,
    val card: Dp = 16.dp,
    val dialog: Dp = 22.dp,
)

/** 动效时长三档（毫秒，均 <= 250ms）。 */
@Immutable
data class FlareMoMotion(
    val feedbackMs: Int = 120,
    val overlayMs: Int = 160,
    val surfaceMs: Int = 220,
)

/** 全站排版阶梯，字号/行高（sp）与 Web 端 Tone UI Type Scale 对齐（硬下限 12sp，字重 400/500/600）。 */
@Immutable
data class FlareMoTypography(
    /** 统计大数 text-2xl + tabular-nums */
    val display: TextStyle = TextStyle(fontSize = 24.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    /** 页面大标题 text-xl */
    val title: TextStyle = TextStyle(fontSize = 20.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold),
    /** 弹窗/区域标题 text-base */
    val headline: TextStyle = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    /** 卡片标题 */
    val cardTitle: TextStyle = TextStyle(fontSize = 15.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium),
    /** 笔记正文 15sp / leading-7 */
    val body: TextStyle = TextStyle(fontSize = 15.sp, lineHeight = 28.sp),
    /** 移动端输入框（硬下限 16sp） */
    val input: TextStyle = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    /** UI 说明 text-sm */
    val callout: TextStyle = TextStyle(fontSize = 14.sp, lineHeight = 21.sp),
    /** 侧栏/导航项 13.5sp */
    val navigation: TextStyle = TextStyle(fontSize = 13.5.sp, lineHeight = 18.sp),
    /** 分组标签 text-xs */
    val label: TextStyle = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium, lineHeight = 16.sp),
    /** 辅助信息（硬下限 12sp + tabular-nums） */
    val caption: TextStyle = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontFeatureSettings = "tnum"),
    /** 代码 */
    val monospace: TextStyle = TextStyle(fontSize = 13.sp, lineHeight = 20.sp),
)

private val LocalFlareMoColors = staticCompositionLocalOf { FlareMoLightColors }
private val LocalFlareMoRadii = staticCompositionLocalOf { FlareMoRadii() }
private val LocalFlareMoTypography = staticCompositionLocalOf { FlareMoTypography() }
private val LocalFlareMoMotion = staticCompositionLocalOf { FlareMoMotion() }

/** 全局主题入口：`FlareMoTheme { ... }` 包住整棵 UI 树。 */
@Composable
fun FlareMoTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colors = if (darkTheme) FlareMoDarkColors else FlareMoLightColors
    CompositionLocalProvider(
        LocalFlareMoColors provides colors,
        LocalFlareMoRadii provides FlareMoRadii(),
        LocalFlareMoTypography provides FlareMoTypography(),
        LocalFlareMoMotion provides FlareMoMotion(),
    ) {
        // 把 Tone UI Pure Ink token 映射进 Material3，让 M3 组件也吃到同一套颜色。
        MaterialTheme(
            colorScheme = if (darkTheme) {
                darkColorScheme(
                    primary = colors.purePrimary,
                    onPrimary = colors.onPurePrimary,
                    background = colors.canvas,
                    onBackground = colors.ink,
                    surface = colors.surface,
                    onSurface = colors.ink,
                    surfaceVariant = colors.surfaceSubtle,
                    onSurfaceVariant = colors.inkMuted,
                    outline = colors.border,
                    error = colors.danger,
                    onError = colors.onDanger,
                )
            } else {
                lightColorScheme(
                    primary = colors.purePrimary,
                    onPrimary = colors.onPurePrimary,
                    background = colors.canvas,
                    onBackground = colors.ink,
                    surface = colors.surface,
                    onSurface = colors.ink,
                    surfaceVariant = colors.surfaceSubtle,
                    onSurfaceVariant = colors.inkMuted,
                    outline = colors.border,
                    error = colors.danger,
                    onError = colors.onDanger,
                )
            },
            content = content,
        )
    }
}

/** 取当前主题值的唯一入口。 */
object FlareMoTheme {
    val colors: FlareMoColors
        @Composable @ReadOnlyComposable get() = LocalFlareMoColors.current

    val radii: FlareMoRadii
        @Composable @ReadOnlyComposable get() = LocalFlareMoRadii.current

    val typography: FlareMoTypography
        @Composable @ReadOnlyComposable get() = LocalFlareMoTypography.current

    val motion: FlareMoMotion
        @Composable @ReadOnlyComposable get() = LocalFlareMoMotion.current
}
