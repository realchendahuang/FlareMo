import SwiftUI

/// Tone UI (TN-BRAND-111 v1.3 · FlareMo Radix Sand × Pure Ink) 移动端语义令牌。
///
/// 全部颜色与圆角直接桥接自 `Generated/Theme.swift`（由 `scripts/apple/gen-theme.mjs`
/// 从 Web `tone.css` + `index.css` 单一事实源生成），不保留任何平行手写色值。
nonisolated public enum FMTone {
    // MARK: - 90% Radix Sand 中性表面

    /// 页面画布 `--tone-bg`：Light `#F7F7F5` / Dark `#111110`
    public static let canvas = FMColor.canvas

    /// 抬升卡片/面板 `--tone-bg-surface`：Light `#FFFFFF` / Dark `#191918`（干净不透明，无噪点）
    public static let surface = FMColor.surface

    /// 内凹/嵌套填充 `--tone-bg-subtle`：Light `#F2F2EF` / Dark `#141413`
    public static let subtle = FMColor.surfaceSubtle

    /// 暗色更高抬升表面（选中分段/浮层条）：Light `#FFFFFF` / Dark `#222220`
    public static let elevated = FMColor.surfaceElevated

    /// 临时浮层玻璃条底色 `--tone-glass-bar-bg`
    public static let overlayBar = FMColor.overlayBar

    // MARK: - 9% Pure Ink 墨阶（严禁对 muted/faint 叠加 opacity 二次变淡）

    /// 主墨色 `--tone-ink`：Light `#1A1A17` / Dark `#F0F0EC`
    public static let ink = FMColor.ink

    /// 次墨色 `--tone-ink-secondary`：Light `#383733` / Dark `#D2D0C9`
    public static let inkSecondary = FMColor.inkSecondary

    /// 辅助墨色 `--tone-ink-muted`：Light `#504F4A` / Dark `#B3B1A9`
    public static let inkMuted = FMColor.inkMuted

    /// 弱提示墨色 `--tone-ink-faint`：Light `#63625D` / Dark `#929088`
    public static let inkFaint = FMColor.inkFaint

    // MARK: - 发丝线与控件描边

    /// 发丝分隔 `--tone-border`：Light `#E6E6E1` / Dark `#252522`
    public static let border = FMColor.border

    /// 控件描边 `--tone-border-control`：Light `#8F8D86` / Dark `#696760`（WCAG 1.4.11 >= 3:1）
    public static let borderControl = FMColor.borderControl

    // MARK: - 9% 单色主行动 CTA vs <= 1% 品牌点缀

    /// 单色主行动实底 `--tone-primary`：Light `#1A1A17` / Dark `#F0F0EC`
    public static let primary = FMColor.purePrimary

    /// 单色主行动文字 `--tone-ink-on-primary`：Light `#FDFDFC` / Dark `#111110`
    public static let inkOnPrimary = FMColor.onPurePrimary

    /// 功能点缀（<= 1%：置顶条、品牌印记、焦点强调）`--tone-accent`
    public static let accent = FMColor.brandAccent

    /// 彩色实底文字 `--tone-ink-on-accent`：恒为 `#FFFFFF`，不随深色反转成暗墨
    public static let inkOnAccent = FMColor.onBrandAccent

    /// 危险 / 破坏性操作 `--tone-danger`
    public static let danger = FMColor.danger

    /// 危险报错文字 `--tone-danger-ink`（暗色高对比 `#FF9592`）
    public static let dangerInk = FMColor.dangerInk

    /// 危险报错软底 `--tone-danger-soft`
    public static let dangerSoft = FMColor.dangerSoft

    /// 危险报错边框 `--tone-danger-border`
    public static let dangerBorder = FMColor.dangerBorder

    /// 暗色顶部 1px 微高光 `--tone-specular-top`，浅色透明。
    public static let specularTop = FMColor.specularTop

    // MARK: - Apple G² 圆角阶梯（6 / 10 / 16 / 22，桥接自生成源 FMRadius）

    nonisolated public enum Radius {
        public static let sm: CGFloat = FMRadius.sm
        public static let md: CGFloat = FMRadius.md
        public static let lg: CGFloat = FMRadius.lg
        public static let xl: CGFloat = FMRadius.xl
    }

    // MARK: - 移动端人体工学下限

    nonisolated public enum Metrics {
        /// iOS 触控热区硬下限（Tone UI P1-11）
        public static let minTouchTarget: CGFloat = 44
        /// 全站最小字号硬下限（Tone UI P1-11）
        public static let minFontSize: CGFloat = 12
        /// 移动端输入框字号下限（防缩放、高可读）
        public static let mobileInputFontSize: CGFloat = 16
        /// 常规正文规格
        public static let bodyFontSize: CGFloat = 15
    }
}

// MARK: - Tone UI 表面与按钮样式

public extension View {
    /// Tone UI 不透明纸面卡片：无噪点、Apple G² 连续圆角、浅色暖影、暗色明度阶梯 + 1px 顶部高光。
    func fmToneCard(cornerRadius: CGFloat = FMTone.Radius.lg) -> some View {
        modifier(FMToneCardModifier(cornerRadius: cornerRadius))
    }

    /// 仅用于临时浮层（吸顶输入条、Undo 条）：遵守系统减弱透明度设置自动降级为不透明表面。
    func fmToneOverlaySurface() -> some View {
        modifier(FMToneOverlaySurfaceModifier())
    }

    /// 分段控制器选中态（克制的抬升表面：暗色 `#222220` + 1px 顶部高光，浅色 `#FFFFFF` + 轻描边，绝不与 Pure Ink 主 CTA 抢焦点）。
    func fmToneSelectedSegment(cornerRadius: CGFloat = FMTone.Radius.md) -> some View {
        modifier(FMToneSelectedSegmentModifier(cornerRadius: cornerRadius))
    }

    /// 条件应用分段选中态（统一替代各视图内重复定义的 `SegmentBackgroundModifier` / `AppearanceSegmentHighlight`）。
    @ViewBuilder
    func fmToneSegmentHighlight(_ isSelected: Bool, cornerRadius: CGFloat = FMTone.Radius.md) -> some View {
        if isSelected {
            self.fmToneSelectedSegment(cornerRadius: cornerRadius)
        } else {
            self
        }
    }
}

private struct FMToneCardModifier: ViewModifier {
    let cornerRadius: CGFloat
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        content
            .background {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(FMTone.surface.color)
            }
            .overlay {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(FMTone.border.color, lineWidth: 1)
            }
            .overlay(alignment: .top) {
                if colorScheme == .dark {
                    Rectangle()
                        .fill(FMTone.specularTop.color)
                        .frame(height: 1)
                        .padding(.horizontal, cornerRadius * 0.65)
                        .allowsHitTesting(false)
                }
            }
            .fmShadow(FMShadow.xs)
    }
}

private struct FMToneOverlaySurfaceModifier: ViewModifier {
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    func body(content: Content) -> some View {
        if reduceTransparency {
            content.background(FMTone.surface.color)
        } else {
            content.background {
                ZStack {
                    Rectangle().fill(.ultraThinMaterial)
                    FMTone.surface.color.opacity(0.76)
                }
            }
        }
    }
}

private struct FMToneSelectedSegmentModifier: ViewModifier {
    let cornerRadius: CGFloat
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        content
            .background {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(FMTone.elevated.color)
            }
            .overlay {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(FMTone.border.color, lineWidth: 1)
            }
            .overlay(alignment: .top) {
                if colorScheme == .dark {
                    Rectangle()
                        .fill(FMTone.specularTop.color)
                        .frame(height: 1)
                        .padding(.horizontal, cornerRadius * 0.65)
                        .allowsHitTesting(false)
                }
            }
            .fmShadow(FMShadow.xs)
    }
}

/// Pure Ink 主行动按钮样式（Tone UI P0-05：每视口单一焦点 CTA，44pt+ 热区，<=200ms 轻按回响；
/// 禁用态走语义浅底 + 边框 + 弱墨，不叠 `.opacity(0.45)` 造成低对比发灰）。
public struct FMTonePrimaryButtonStyle: ButtonStyle {
    public var compact: Bool
    @Environment(\.isEnabled) private var isEnabled

    public init(compact: Bool = false) {
        self.compact = compact
    }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(isEnabled ? FMTone.inkOnPrimary.color : FMTone.inkFaint.color)
            .padding(.horizontal, compact ? 14 : 18)
            .frame(minHeight: FMTone.Metrics.minTouchTarget)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                    .fill(
                        isEnabled
                            ? FMTone.primary.color.opacity(configuration.isPressed ? 0.84 : 1)
                            : FMTone.subtle.color
                    )
            }
            .overlay {
                if !isEnabled {
                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                        .strokeBorder(FMTone.border.color, lineWidth: 1)
                }
            }
            .scaleEffect(isEnabled && configuration.isPressed ? 0.98 : 1)
            .animation(FMAnimationPolicy.animation(FMMotion.feedback), value: configuration.isPressed)
    }
}

/// 克制的次级描边按钮样式（`--tone-border-control` >= 3:1 对比度）。
public struct FMToneSecondaryButtonStyle: ButtonStyle {
    public var compact: Bool

    public init(compact: Bool = false) {
        self.compact = compact
    }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(FMTone.ink.color)
            .padding(.horizontal, compact ? 14 : 18)
            .frame(minHeight: FMTone.Metrics.minTouchTarget)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                    .fill(configuration.isPressed ? FMTone.subtle.color : FMTone.surface.color)
            }
            .overlay {
                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                    .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
            }
            .animation(FMAnimationPolicy.animation(FMMotion.feedback), value: configuration.isPressed)
    }
}

/// FlareMo 官方几何品牌印记（对应 `apps/web/public/brand/flaremo-mark-*.png`：开口圆角方框 + 右上四角星）。
public struct FMBrandMark: View {
    public let size: CGFloat

    public init(size: CGFloat = 22) {
        self.size = size
    }

    public var body: some View {
        Canvas { context, canvasSize in
            let s = min(canvasSize.width, canvasSize.height)
            let stroke = max(1.8, s * 0.128)
            let inset = stroke / 2 + s * 0.06
            let r = s * 0.255

            let left = inset
            let right = s - inset - s * 0.06
            let top = inset + s * 0.08
            let bottom = s - inset
            var framePath = Path()
            framePath.move(to: CGPoint(x: s * 0.49, y: top))
            framePath.addLine(to: CGPoint(x: left + r, y: top))
            framePath.addQuadCurve(to: CGPoint(x: left, y: top + r), control: CGPoint(x: left, y: top))
            framePath.addLine(to: CGPoint(x: left, y: bottom - r))
            framePath.addQuadCurve(to: CGPoint(x: left + r, y: bottom), control: CGPoint(x: left, y: bottom))
            framePath.addLine(to: CGPoint(x: right - r, y: bottom))
            framePath.addQuadCurve(to: CGPoint(x: right, y: bottom - r), control: CGPoint(x: right, y: bottom))
            framePath.addLine(to: CGPoint(x: right, y: s * 0.56))

            let gradient = GraphicsContext.Shading.linearGradient(
                Gradient(colors: [FMColor.brand400.color, FMColor.brand500.color, FMColor.brandCoral.color]),
                startPoint: CGPoint(x: s * 0.85, y: 0),
                endPoint: CGPoint(x: s * 0.14, y: s)
            )
            context.stroke(
                framePath,
                with: gradient,
                style: StrokeStyle(lineWidth: stroke, lineCap: .round, lineJoin: .round)
            )

            let cx = s * 0.79
            let cy = s * 0.22
            let outer = s * 0.145
            let inner = s * 0.046
            var star = Path()
            star.move(to: CGPoint(x: cx, y: cy - outer))
            star.addQuadCurve(to: CGPoint(x: cx + outer, y: cy), control: CGPoint(x: cx + inner, y: cy - inner))
            star.addQuadCurve(to: CGPoint(x: cx, y: cy + outer), control: CGPoint(x: cx + inner, y: cy + inner))
            star.addQuadCurve(to: CGPoint(x: cx - outer, y: cy), control: CGPoint(x: cx - inner, y: cy + inner))
            star.addQuadCurve(to: CGPoint(x: cx, y: cy - outer), control: CGPoint(x: cx - inner, y: cy - inner))
            star.closeSubpath()
            context.fill(star, with: .color(FMColor.brand400.color))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
