// 本文件由 scripts/apple/gen-theme.mjs 从 apps/web/src/styles/tone.css 与 apps/web/src/index.css 生成，请勿手改。
// 重新生成：node scripts/apple/gen-theme.mjs（或 pnpm apple:theme）
//
// 为什么原生端不手写色值：Web 的 Tone UI token 是唯一事实源，手抄必然漂。
// 生成器做三件事：合并 tone.css + index.css → 展开 var() → 统一转成 sRGB 整数分量。

import Foundation
import SwiftUI

// MARK: - 基础类型

/// 一个 sRGB 颜色，分量是 0–255 整数、alpha 是 0–1。
/// 标记 `nonisolated`：避免 SwiftUI 后台渲染线程（iOS `ViewGraphDisplayLink.asyncThread`）访问触发 MainActor 隔离崩溃。
nonisolated public struct FMRGBA: Sendable, Hashable {
    public let red: UInt8
    public let green: UInt8
    public let blue: UInt8
    public let alpha: Double

    public init(red: UInt8, green: UInt8, blue: UInt8, alpha: Double = 1) {
        self.red = red
        self.green = green
        self.blue = blue
        self.alpha = alpha
    }

    /// 不透明时输出 `#rrggbb`，有 alpha 时输出 `#rrggbbaa`（设计对照、快照测试断言用）。
    public var hex: String {
        let base = String(format: "#%02x%02x%02x", red, green, blue)
        guard alpha < 1 else { return base }
        return base + String(format: "%02x", Int((alpha * 255).rounded()))
    }

    #if os(macOS)
    public var platform: NSColor {
        NSColor(srgbRed: CGFloat(red) / 255, green: CGFloat(green) / 255, blue: CGFloat(blue) / 255, alpha: CGFloat(alpha))
    }
    #else
    public var platform: UIColor {
        UIColor(red: CGFloat(red) / 255, green: CGFloat(green) / 255, blue: CGFloat(blue) / 255, alpha: CGFloat(alpha))
    }
    #endif
}

/// 亮/暗成对的颜色 token。解析是懒的：跟随系统外观自动切换，且标记 `nonisolated`，
/// 避免 SwiftUI 后台渲染线程（iOS `ViewGraphDisplayLink.asyncThread`）解析动态颜色时触发 MainActor 隔离崩溃。
nonisolated public struct FMColorToken: Sendable, Hashable {
    public let light: FMRGBA
    public let dark: FMRGBA

    public init(light: FMRGBA, dark: FMRGBA) {
        self.light = light
        self.dark = dark
    }

    /// 跟随系统外观的 SwiftUI 颜色。
    public var color: Color {
        let lightColor = light.platform
        let darkColor = dark.platform
        #if os(macOS)
        return Color(nsColor: NSColor(name: nil) { appearance in
            let isDark = appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            return isDark ? darkColor : lightColor
        })
        #else
        return Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? darkColor : lightColor
        })
        #endif
    }

    /// 指定外观取色（快照测试固定 light/dark 用，正常界面用 `color`）。
    public func color(for colorScheme: ColorScheme) -> Color {
        (colorScheme == .dark ? dark : light).platform.swiftUIColor
    }
}

/// 一层阴影。CSS 的 `spread` 在 SwiftUI 没有对应参数，数值保留下来，
/// 由 `View.fmShadow(_:)` 用「放大 blur 抵消 spread」的方式近似。
nonisolated public struct FMShadowLayer: Sendable, Hashable {
    public let x: CGFloat
    public let y: CGFloat
    public let blur: CGFloat
    public let spread: CGFloat
    public let rgba: FMRGBA

    public init(x: CGFloat, y: CGFloat, blur: CGFloat, spread: CGFloat, rgba: FMRGBA) {
        self.x = x
        self.y = y
        self.blur = blur
        self.spread = spread
        self.rgba = rgba
    }

    public var color: Color { rgba.platform.swiftUIColor }
}

/// 亮/暗成对的阴影 token。暗色下全部归零属于设计决定，不是缺失。
nonisolated public struct FMShadowToken: Sendable, Hashable {
    public let light: [FMShadowLayer]
    public let dark: [FMShadowLayer]

    public init(light: [FMShadowLayer], dark: [FMShadowLayer]) {
        self.light = light
        self.dark = dark
    }

    public func layers(for colorScheme: ColorScheme) -> [FMShadowLayer] {
        colorScheme == .dark ? dark : light
    }
}

/// 动效时长。三档是硬约束（见 docs/design-system.md「动效」），不要新增档位。
nonisolated public struct FMDuration: Sendable, Hashable {
    public let milliseconds: Double

    public init(milliseconds: Double) {
        self.milliseconds = milliseconds
    }

    public var seconds: Double { milliseconds / 1000 }

    /// 平台开关 reduced-motion 时返回 0，调用方拿去喂 Animation 即可静默降级。
    @MainActor
    public var animation: Animation {
        Animation.timingCurve(0.22, 1, 0.36, 1, duration: FMAnimationPolicy.scale(seconds))
    }
}

/// 三次贝塞尔曲线，与 CSS 的 cubic-bezier(x1,y1,x2,y2) 一一对应。
nonisolated public struct FMCurve: Sendable, Hashable {
    public let x1: Double
    public let y1: Double
    public let x2: Double
    public let y2: Double

    public init(x1: Double, y1: Double, x2: Double, y2: Double) {
        self.x1 = x1
        self.y1 = y1
        self.x2 = x2
        self.y2 = y2
    }

    @MainActor
    public func animation(duration: FMDuration) -> Animation {
        Animation.timingCurve(x1, y1, x2, y2, duration: FMAnimationPolicy.scale(duration.seconds))
    }
}

// MARK: - Tokens

/// Tone UI (TN-BRAND-111 v1.3 · Radix Sand × Pure Ink) 全部颜色 token。每一项都是亮/暗成对的，跟随系统外观解析。
nonisolated public enum FMColor {
    // MARK: Tone UI · 90% Radix Sand 中性表面

    /// 画布/卡片/内凹/抬升/浮层玻璃条，严格遵循单调暗色明度阶梯（无噪点纸纹）。
    /// `--tone-bg`
    public static let canvas = FMColorToken(
        light: FMRGBA(red: 247, green: 247, blue: 245, alpha: 1),
        dark: FMRGBA(red: 17, green: 17, blue: 16, alpha: 1)
    )

    /// `--tone-bg-surface`
    public static let surface = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1),
        dark: FMRGBA(red: 25, green: 25, blue: 24, alpha: 1)
    )

    /// `--tone-bg-subtle`
    public static let surfaceSubtle = FMColorToken(
        light: FMRGBA(red: 242, green: 242, blue: 239, alpha: 1),
        dark: FMRGBA(red: 20, green: 20, blue: 19, alpha: 1)
    )

    /// `--tone-bg-elevated`
    public static let surfaceElevated = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1),
        dark: FMRGBA(red: 34, green: 34, blue: 32, alpha: 1)
    )

    /// `--tone-glass-bar-bg`
    public static let overlayBar = FMColorToken(
        light: FMRGBA(red: 247, green: 247, blue: 245, alpha: 0.86),
        dark: FMRGBA(red: 17, green: 17, blue: 16, alpha: 0.82)
    )

    // MARK: Tone UI · 9% Pure Ink 墨阶与主行动

    /// 四阶暖墨 + 单色 Pure Ink 主行动 CTA；严禁对 muted/faint 再叠 opacity 变淡。
    /// `--tone-ink`
    public static let ink = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--tone-ink-secondary`
    public static let inkSecondary = FMColorToken(
        light: FMRGBA(red: 56, green: 55, blue: 51, alpha: 1),
        dark: FMRGBA(red: 210, green: 208, blue: 201, alpha: 1)
    )

    /// `--tone-ink-muted`
    public static let inkMuted = FMColorToken(
        light: FMRGBA(red: 80, green: 79, blue: 74, alpha: 1),
        dark: FMRGBA(red: 179, green: 177, blue: 169, alpha: 1)
    )

    /// `--tone-ink-faint`
    public static let inkFaint = FMColorToken(
        light: FMRGBA(red: 99, green: 98, blue: 93, alpha: 1),
        dark: FMRGBA(red: 146, green: 144, blue: 136, alpha: 1)
    )

    /// `--tone-primary`
    public static let purePrimary = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--tone-ink-on-primary`
    public static let onPurePrimary = FMColorToken(
        light: FMRGBA(red: 253, green: 253, blue: 252, alpha: 1),
        dark: FMRGBA(red: 17, green: 17, blue: 16, alpha: 1)
    )

    /// `--tone-border-control`
    public static let borderControl = FMColorToken(
        light: FMRGBA(red: 143, green: 141, blue: 134, alpha: 1),
        dark: FMRGBA(red: 105, green: 103, blue: 96, alpha: 1)
    )

    /// `--tone-specular-top`
    public static let specularTop = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 0),
        dark: FMRGBA(red: 255, green: 255, blue: 255, alpha: 0.055)
    )

    // MARK: Tone UI · <= 1% 品牌点缀与危险状态

    /// 火焰橙仅用于品牌印记、置顶与关键高亮；彩色实底文字恒为 #FFFFFF（--brand-gradient-foreground）。
    /// `--tone-accent`
    public static let brandAccent = FMColorToken(
        light: FMRGBA(red: 228, green: 81, blue: 44, alpha: 1),
        dark: FMRGBA(red: 251, green: 121, blue: 74, alpha: 1)
    )

    /// `--brand-gradient-foreground`
    public static let onBrandAccent = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1),
        dark: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1)
    )

    /// `--tone-danger`
    public static let danger = FMColorToken(
        light: FMRGBA(red: 206, green: 45, blue: 50, alpha: 1),
        dark: FMRGBA(red: 198, green: 41, blue: 46, alpha: 1)
    )

    /// `--tone-ink-on-danger`
    public static let onDanger = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1),
        dark: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1)
    )

    /// `--tone-danger-ink`
    public static let dangerInk = FMColorToken(
        light: FMRGBA(red: 191, green: 35, blue: 40, alpha: 1),
        dark: FMRGBA(red: 255, green: 149, blue: 146, alpha: 1)
    )

    /// `--tone-danger-soft`
    public static let dangerSoft = FMColorToken(
        light: FMRGBA(red: 253, green: 241, blue: 242, alpha: 1),
        dark: FMRGBA(red: 207, green: 46, blue: 51, alpha: 0.16)
    )

    /// `--tone-danger-border`
    public static let dangerBorder = FMColorToken(
        light: FMRGBA(red: 244, green: 209, blue: 210, alpha: 1),
        dark: FMRGBA(red: 229, green: 72, blue: 77, alpha: 0.34)
    )

    // MARK: 品牌色阶

    /// 火焰橙 → 珊瑚，来自 logo 渐变采样。品牌色仅作 <= 1% 点缀，不铺大面积。
    /// `--brand-50`
    public static let brand50 = FMColorToken(
        light: FMRGBA(red: 255, green: 238, blue: 227, alpha: 1),
        dark: FMRGBA(red: 255, green: 238, blue: 227, alpha: 1)
    )

    /// `--brand-100`
    public static let brand100 = FMColorToken(
        light: FMRGBA(red: 255, green: 223, blue: 203, alpha: 1),
        dark: FMRGBA(red: 255, green: 223, blue: 203, alpha: 1)
    )

    /// `--brand-200`
    public static let brand200 = FMColorToken(
        light: FMRGBA(red: 255, green: 194, blue: 162, alpha: 1),
        dark: FMRGBA(red: 255, green: 194, blue: 162, alpha: 1)
    )

    /// `--brand-300`
    public static let brand300 = FMColorToken(
        light: FMRGBA(red: 255, green: 156, blue: 115, alpha: 1),
        dark: FMRGBA(red: 255, green: 156, blue: 115, alpha: 1)
    )

    /// `--brand-400`
    public static let brand400 = FMColorToken(
        light: FMRGBA(red: 251, green: 121, blue: 74, alpha: 1),
        dark: FMRGBA(red: 251, green: 121, blue: 74, alpha: 1)
    )

    /// `--brand-500`
    public static let brand500 = FMColorToken(
        light: FMRGBA(red: 228, green: 81, blue: 44, alpha: 1),
        dark: FMRGBA(red: 228, green: 81, blue: 44, alpha: 1)
    )

    /// `--brand-600`
    public static let brand600 = FMColorToken(
        light: FMRGBA(red: 204, green: 42, blue: 27, alpha: 1),
        dark: FMRGBA(red: 204, green: 42, blue: 27, alpha: 1)
    )

    /// `--brand-700`
    public static let brand700 = FMColorToken(
        light: FMRGBA(red: 169, green: 20, blue: 28, alpha: 1),
        dark: FMRGBA(red: 169, green: 20, blue: 28, alpha: 1)
    )

    /// `--brand-coral`
    public static let brandCoral = FMColorToken(
        light: FMRGBA(red: 241, green: 66, blue: 84, alpha: 1),
        dark: FMRGBA(red: 241, green: 66, blue: 84, alpha: 1)
    )

    // MARK: 表面与文字（兼容槽位）

    /// 与 Tone UI Radix Sand 暖中性完全同值，保障桌面与既有视图无缝升级。
    /// `--background`
    public static let background = FMColorToken(
        light: FMRGBA(red: 247, green: 247, blue: 245, alpha: 1),
        dark: FMRGBA(red: 17, green: 17, blue: 16, alpha: 1)
    )

    /// `--foreground`
    public static let foreground = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--card`
    public static let card = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1),
        dark: FMRGBA(red: 25, green: 25, blue: 24, alpha: 1)
    )

    /// `--card-foreground`
    public static let cardForeground = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--popover`
    public static let popover = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 1),
        dark: FMRGBA(red: 30, green: 30, blue: 28, alpha: 1)
    )

    /// `--popover-foreground`
    public static let popoverForeground = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--secondary`
    public static let secondary = FMColorToken(
        light: FMRGBA(red: 243, green: 243, blue: 242, alpha: 1),
        dark: FMRGBA(red: 34, green: 34, blue: 32, alpha: 1)
    )

    /// `--secondary-foreground`
    public static let secondaryForeground = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--accent`
    public static let accent = FMColorToken(
        light: FMRGBA(red: 242, green: 242, blue: 239, alpha: 1),
        dark: FMRGBA(red: 34, green: 34, blue: 32, alpha: 1)
    )

    /// `--accent-foreground`
    public static let accentForeground = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--muted`
    public static let muted = FMColorToken(
        light: FMRGBA(red: 242, green: 242, blue: 239, alpha: 1),
        dark: FMRGBA(red: 34, green: 34, blue: 32, alpha: 1)
    )

    /// `--muted-foreground`
    public static let mutedForeground = FMColorToken(
        light: FMRGBA(red: 80, green: 79, blue: 74, alpha: 1),
        dark: FMRGBA(red: 179, green: 177, blue: 169, alpha: 1)
    )

    // MARK: 交互与状态（兼容槽位 · primary 已对齐 Tone UI Pure Ink）

    /// primary / primaryForeground 统一对齐 --tone-primary / --tone-ink-on-primary（单色主 CTA）；品牌橙请显式用 brandAccent / onBrandAccent。
    /// `--tone-primary`
    public static let primary = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 1)
    )

    /// `--tone-ink-on-primary`
    public static let primaryForeground = FMColorToken(
        light: FMRGBA(red: 253, green: 253, blue: 252, alpha: 1),
        dark: FMRGBA(red: 17, green: 17, blue: 16, alpha: 1)
    )

    /// `--destructive`
    public static let destructive = FMColorToken(
        light: FMRGBA(red: 206, green: 45, blue: 50, alpha: 1),
        dark: FMRGBA(red: 198, green: 41, blue: 46, alpha: 1)
    )

    /// `--success`
    public static let success = FMColorToken(
        light: FMRGBA(red: 26, green: 126, blue: 100, alpha: 1),
        dark: FMRGBA(red: 23, green: 120, blue: 94, alpha: 1)
    )

    /// `--success-foreground`
    public static let successForeground = FMColorToken(
        light: FMRGBA(red: 244, green: 250, blue: 245, alpha: 1),
        dark: FMRGBA(red: 3, green: 17, blue: 8, alpha: 1)
    )

    /// `--warning`
    public static let warning = FMColorToken(
        light: FMRGBA(red: 217, green: 155, blue: 24, alpha: 1),
        dark: FMRGBA(red: 255, green: 197, blue: 61, alpha: 1)
    )

    /// `--warning-foreground`
    public static let warningForeground = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 1),
        dark: FMRGBA(red: 33, green: 18, blue: 1, alpha: 1)
    )

    /// `--info`
    public static let info = FMColorToken(
        light: FMRGBA(red: 59, green: 130, blue: 175, alpha: 1),
        dark: FMRGBA(red: 96, green: 167, blue: 214, alpha: 1)
    )

    /// `--info-foreground`
    public static let infoForeground = FMColorToken(
        light: FMRGBA(red: 246, green: 249, blue: 251, alpha: 1),
        dark: FMRGBA(red: 2, green: 15, blue: 25, alpha: 1)
    )

    /// `--success-emphasis`
    public static let successEmphasis = FMColorToken(
        light: FMRGBA(red: 3, green: 102, blue: 57, alpha: 1),
        dark: FMRGBA(red: 136, green: 217, blue: 165, alpha: 1)
    )

    /// `--warning-emphasis`
    public static let warningEmphasis = FMColorToken(
        light: FMRGBA(red: 128, green: 77, blue: 12, alpha: 1),
        dark: FMRGBA(red: 240, green: 199, blue: 129, alpha: 1)
    )

    /// `--info-emphasis`
    public static let infoEmphasis = FMColorToken(
        light: FMRGBA(red: 24, green: 90, blue: 137, alpha: 1),
        dark: FMRGBA(red: 141, green: 204, blue: 249, alpha: 1)
    )

    // MARK: 描边

    /// 分隔一律 1px 发丝线（border）；交互控件描边用 borderControl（>= 3:1）。
    /// `--border`
    public static let border = FMColorToken(
        light: FMRGBA(red: 230, green: 230, blue: 225, alpha: 1),
        dark: FMRGBA(red: 37, green: 37, blue: 34, alpha: 1)
    )

    /// `--tone-border-control`
    public static let input = FMColorToken(
        light: FMRGBA(red: 143, green: 141, blue: 134, alpha: 1),
        dark: FMRGBA(red: 105, green: 103, blue: 96, alpha: 1)
    )

    /// `--ring`
    public static let ring = FMColorToken(
        light: FMRGBA(red: 251, green: 121, blue: 74, alpha: 1),
        dark: FMRGBA(red: 251, green: 121, blue: 74, alpha: 1)
    )

    // MARK: 玻璃材质（仅限临时浮层）

    /// 来自 Tone UI --tone-glass-*：严禁用于普通卡片/侧栏，仅用于浮层与吸顶栏。
    /// `--tone-glass-bg`
    public static let glassTint = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 0.72),
        dark: FMRGBA(red: 24, green: 24, blue: 23, alpha: 0.72)
    )

    /// `--tone-glass-specular`
    public static let glassRim = FMColorToken(
        light: FMRGBA(red: 255, green: 255, blue: 255, alpha: 0.92),
        dark: FMRGBA(red: 255, green: 255, blue: 255, alpha: 0.24)
    )

    /// `--tone-glass-border`
    public static let glassEdge = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 0.08),
        dark: FMRGBA(red: 255, green: 255, blue: 255, alpha: 0.13)
    )

    /// `--tone-border-subtle`
    public static let glassShadow = FMColorToken(
        light: FMRGBA(red: 26, green: 26, blue: 23, alpha: 0.055),
        dark: FMRGBA(red: 240, green: 240, blue: 236, alpha: 0.06)
    )
}

extension ShapeStyle where Self == Color {
    /// FMColor.canvas
    public static var fmCanvas: Color { FMColor.canvas.color }

    /// FMColor.surface
    public static var fmSurface: Color { FMColor.surface.color }

    /// FMColor.surfaceSubtle
    public static var fmSurfaceSubtle: Color { FMColor.surfaceSubtle.color }

    /// FMColor.surfaceElevated
    public static var fmSurfaceElevated: Color { FMColor.surfaceElevated.color }

    /// FMColor.overlayBar
    public static var fmOverlayBar: Color { FMColor.overlayBar.color }

    /// FMColor.ink
    public static var fmInk: Color { FMColor.ink.color }

    /// FMColor.inkSecondary
    public static var fmInkSecondary: Color { FMColor.inkSecondary.color }

    /// FMColor.inkMuted
    public static var fmInkMuted: Color { FMColor.inkMuted.color }

    /// FMColor.inkFaint
    public static var fmInkFaint: Color { FMColor.inkFaint.color }

    /// FMColor.purePrimary
    public static var fmPurePrimary: Color { FMColor.purePrimary.color }

    /// FMColor.onPurePrimary
    public static var fmOnPurePrimary: Color { FMColor.onPurePrimary.color }

    /// FMColor.borderControl
    public static var fmBorderControl: Color { FMColor.borderControl.color }

    /// FMColor.specularTop
    public static var fmSpecularTop: Color { FMColor.specularTop.color }

    /// FMColor.brandAccent
    public static var fmBrandAccent: Color { FMColor.brandAccent.color }

    /// FMColor.onBrandAccent
    public static var fmOnBrandAccent: Color { FMColor.onBrandAccent.color }

    /// FMColor.danger
    public static var fmDanger: Color { FMColor.danger.color }

    /// FMColor.onDanger
    public static var fmOnDanger: Color { FMColor.onDanger.color }

    /// FMColor.dangerInk
    public static var fmDangerInk: Color { FMColor.dangerInk.color }

    /// FMColor.dangerSoft
    public static var fmDangerSoft: Color { FMColor.dangerSoft.color }

    /// FMColor.dangerBorder
    public static var fmDangerBorder: Color { FMColor.dangerBorder.color }

    /// FMColor.brand50
    public static var fmBrand50: Color { FMColor.brand50.color }

    /// FMColor.brand100
    public static var fmBrand100: Color { FMColor.brand100.color }

    /// FMColor.brand200
    public static var fmBrand200: Color { FMColor.brand200.color }

    /// FMColor.brand300
    public static var fmBrand300: Color { FMColor.brand300.color }

    /// FMColor.brand400
    public static var fmBrand400: Color { FMColor.brand400.color }

    /// FMColor.brand500
    public static var fmBrand500: Color { FMColor.brand500.color }

    /// FMColor.brand600
    public static var fmBrand600: Color { FMColor.brand600.color }

    /// FMColor.brand700
    public static var fmBrand700: Color { FMColor.brand700.color }

    /// FMColor.brandCoral
    public static var fmBrandCoral: Color { FMColor.brandCoral.color }

    /// FMColor.background
    public static var fmBackground: Color { FMColor.background.color }

    /// FMColor.foreground
    public static var fmForeground: Color { FMColor.foreground.color }

    /// FMColor.card
    public static var fmCard: Color { FMColor.card.color }

    /// FMColor.cardForeground
    public static var fmCardForeground: Color { FMColor.cardForeground.color }

    /// FMColor.popover
    public static var fmPopover: Color { FMColor.popover.color }

    /// FMColor.popoverForeground
    public static var fmPopoverForeground: Color { FMColor.popoverForeground.color }

    /// FMColor.secondary
    public static var fmSecondary: Color { FMColor.secondary.color }

    /// FMColor.secondaryForeground
    public static var fmSecondaryForeground: Color { FMColor.secondaryForeground.color }

    /// FMColor.accent
    public static var fmAccent: Color { FMColor.accent.color }

    /// FMColor.accentForeground
    public static var fmAccentForeground: Color { FMColor.accentForeground.color }

    /// FMColor.muted
    public static var fmMuted: Color { FMColor.muted.color }

    /// FMColor.mutedForeground
    public static var fmMutedForeground: Color { FMColor.mutedForeground.color }

    /// FMColor.primary
    public static var fmPrimary: Color { FMColor.primary.color }

    /// FMColor.primaryForeground
    public static var fmPrimaryForeground: Color { FMColor.primaryForeground.color }

    /// FMColor.destructive
    public static var fmDestructive: Color { FMColor.destructive.color }

    /// FMColor.success
    public static var fmSuccess: Color { FMColor.success.color }

    /// FMColor.successForeground
    public static var fmSuccessForeground: Color { FMColor.successForeground.color }

    /// FMColor.warning
    public static var fmWarning: Color { FMColor.warning.color }

    /// FMColor.warningForeground
    public static var fmWarningForeground: Color { FMColor.warningForeground.color }

    /// FMColor.info
    public static var fmInfo: Color { FMColor.info.color }

    /// FMColor.infoForeground
    public static var fmInfoForeground: Color { FMColor.infoForeground.color }

    /// FMColor.successEmphasis
    public static var fmSuccessEmphasis: Color { FMColor.successEmphasis.color }

    /// FMColor.warningEmphasis
    public static var fmWarningEmphasis: Color { FMColor.warningEmphasis.color }

    /// FMColor.infoEmphasis
    public static var fmInfoEmphasis: Color { FMColor.infoEmphasis.color }

    /// FMColor.border
    public static var fmBorder: Color { FMColor.border.color }

    /// FMColor.input
    public static var fmInput: Color { FMColor.input.color }

    /// FMColor.ring
    public static var fmRing: Color { FMColor.ring.color }

    /// FMColor.glassTint
    public static var fmGlassTint: Color { FMColor.glassTint.color }

    /// FMColor.glassRim
    public static var fmGlassRim: Color { FMColor.glassRim.color }

    /// FMColor.glassEdge
    public static var fmGlassEdge: Color { FMColor.glassEdge.color }

    /// FMColor.glassShadow
    public static var fmGlassShadow: Color { FMColor.glassShadow.color }
}

/// Tone UI Apple G² 连续曲率圆角阶梯（sm=6 / md=10 / lg=16 / xl=22 / pill=9999）。
nonisolated public enum FMRadius {
    /// 紧凑角标兜底 = 4pt
    public static let xs: CGFloat = 4

    /// `--tone-radius-sm`（标签/小徽章） = 6pt
    public static let sm: CGFloat = 6

    /// `--tone-radius-md`（控件/输入框/按钮） = 10pt
    public static let md: CGFloat = 10

    /// `--tone-radius-lg`（卡片/面板） = 16pt
    public static let lg: CGFloat = 16

    /// `--tone-radius-xl`（弹窗/抽屉） = 22pt
    public static let xl: CGFloat = 22

    /// 兼容别名（= xl） = 22pt
    public static let xxl: CGFloat = 22

    /// 兼容别名 = 26pt
    public static let xxxl: CGFloat = 26

    /// 兼容别名 = 30pt
    public static let xxxxl: CGFloat = 30

    /// `--tone-radius-pill`（全胶囊） = 9999pt
    public static let pill: CGFloat = 9999
}

/// 两层阴影：贴边的 contact + 弥散的 ambient。亮色暖调，暗色归零。
nonisolated public enum FMShadow {
    /// `--shadow-xs`，暗色下全部归零（层级改由表面明度 + 1px 顶部高光表达）
    public static let xs = FMShadowToken(
        light: [
            FMShadowLayer(x: 0, y: 1, blur: 2, spread: 0, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.045))
        ],
        dark: [
            FMShadowLayer(x: 0, y: 0, blur: 0, spread: 0, rgba: FMRGBA(red: 0, green: 0, blue: 0, alpha: 0))
        ]
    )

    /// `--shadow-sm`，暗色下全部归零（层级改由表面明度 + 1px 顶部高光表达）
    public static let sm = FMShadowToken(
        light: [
            FMShadowLayer(x: 0, y: 1, blur: 2, spread: 0, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.05)),
            FMShadowLayer(x: 0, y: 2, blur: 6, spread: -2, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.06))
        ],
        dark: [
            FMShadowLayer(x: 0, y: 0, blur: 0, spread: 0, rgba: FMRGBA(red: 0, green: 0, blue: 0, alpha: 0))
        ]
    )

    /// `--shadow-md`，暗色下全部归零（层级改由表面明度 + 1px 顶部高光表达）
    public static let md = FMShadowToken(
        light: [
            FMShadowLayer(x: 0, y: 1, blur: 2, spread: 0, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.05)),
            FMShadowLayer(x: 0, y: 6, blur: 16, spread: -6, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.1))
        ],
        dark: [
            FMShadowLayer(x: 0, y: 0, blur: 0, spread: 0, rgba: FMRGBA(red: 0, green: 0, blue: 0, alpha: 0))
        ]
    )

    /// `--shadow-lg`，暗色下全部归零（层级改由表面明度 + 1px 顶部高光表达）
    public static let lg = FMShadowToken(
        light: [
            FMShadowLayer(x: 0, y: 1, blur: 3, spread: 0, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.06)),
            FMShadowLayer(x: 0, y: 16, blur: 40, spread: -12, rgba: FMRGBA(red: 54, green: 44, blue: 36, alpha: 0.18))
        ],
        dark: [
            FMShadowLayer(x: 0, y: 0, blur: 0, spread: 0, rgba: FMRGBA(red: 0, green: 0, blue: 0, alpha: 0))
        ]
    )
}

/// 动效：时长三档 + 曲线四条（含退出加速曲线 `exit`）。
nonisolated public enum FMMotion {
    /// 交互反馈（hover、按压、开关）：`--duration-fast`
    public static let feedback = FMDuration(milliseconds: 120)

    /// 浮层（菜单、popover、tooltip）：`--duration-overlay`
    public static let overlay = FMDuration(milliseconds: 160)

    /// 表面（弹窗、抽屉、页面入场）：`--duration-surface`
    public static let surface = FMDuration(milliseconds: 220)

    /// 长尾减速，入场：`--ease-out-expo`
    public static let expo = FMCurve(x1: 0.16, y1: 1, x2: 0.3, y2: 1)

    /// KOSX 签名曲线，默认用它：`--ease-signal`
    public static let signal = FMCurve(x1: 0.22, y1: 1, x2: 0.36, y2: 1)

    /// 微小弹跳，只给 <140ms 的小元素：`--ease-spring`
    public static let spring = FMCurve(x1: 0.34, y1: 1.56, x2: 0.64, y2: 1)

    /// 退出加速曲线（退出快于进入）：`--tone-ease-exit`
    public static let exit = FMCurve(x1: 0.32, y1: 0, x2: 0.67, y2: 0)
}

/// 玻璃材质参数（仅限临时浮层 / 吸顶条；普通卡片一律不透明）。
nonisolated public enum FMGlass {
    /// `--tone-glass-blur`：浮层 backdrop 模糊半径
    public static let blur: CGFloat = 14
    /// `--tone-glass-bar-blur`：吸顶/吸底条模糊半径
    public static let barBlur: CGFloat = 18
    /// `--tone-glass-saturate`：backdrop 饱和度系数
    public static let saturate: Double = 1.5
}

#if os(macOS)
extension NSColor {
    /// FMRGBA.platform → SwiftUI Color。
    nonisolated fileprivate var swiftUIColor: Color { Color(nsColor: self) }
}
#else
extension UIColor {
    /// FMRGBA.platform → SwiftUI Color。
    nonisolated fileprivate var swiftUIColor: Color { Color(self) }
}
#endif
