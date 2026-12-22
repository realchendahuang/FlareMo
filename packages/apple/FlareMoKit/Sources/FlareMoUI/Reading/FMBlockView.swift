//
//  FMBlockView.swift
//  FlareMoUI
//
//  职责：阅读态（详情页 / 回顾 / 卡片展开）的 Markdown 渲染 —— 把
//  `FMBlockParser.contents(in:)` 产出的块模型画成 SwiftUI 视图。
//
//  为什么需要它：列表卡片用 `AttributedString(markdown:)` 的 inline-only 模式就够了
//  （一条速记基本是一段话），但详情页要真的排版：标题分级、列表的悬挂缩进、
//  引用竖线、代码块、分隔线、待办勾选框 —— 这些 inline-only 的 AttributedString
//  给不了。块模型由 `FlareMoMarkdown` 解析（cmark-gfm），这里只负责画。
//
//  设计约束（对齐 docs/native-clients.md §5.6）：
//  - **宽度由外部决定**：内部只用 `frame(maxWidth: .infinity)`，不读窗口/屏幕尺寸，
//    同一份文档在任何宽度下重排，快照可控；
//  - **无异步、无状态**：不加载图片、不发请求、不持有 `@State`；待办只画状态，
//    点击改内容是后续任务（这里刻意不加手势，避免和详情页的文本选择抢事件）；
//  - **颜色/字号/间距全部来自 FlareMoDesign token**，见 `FMReadingMetrics` / `FMReadingPalette`；
//  - **v1 不做代码高亮**（§5.6 明写），代码块只保证等宽、可选中、不折行错位。
//
//  与 Web 端对齐的口径（`apps/web/src/index.css` 的 `.memo-markdown`）：
//  - 标签在正文里就是普通文字（标签是查询维度，不是装饰）：阅读态**不上色**；
//    需要时可点（`onTagClick`）——点击靠自定义 scheme + `OpenURLAction` 拦截实现。
//    编辑态保留品牌色上色，这个差异是有意的（写的时候能看见自己打了标签）。
//  - 行内代码是 `bg-muted/70` 底 + 等宽 + 0.85em（圆角/描边画不出，见 `FMReadingInline`）。
//  - 连续空行保留成 `.blankLine` 块，渲染成留白（Web 端也是保留作者敲出来的呼吸感）。
//
//  已知降级（v1 接受）：
//  1. 嵌套列表压平成父项文字（块模型是「列表 = 每项一行」）；
//  2. 引用里的待办只剩文字，勾选状态不展示（`quote` 只有行）；
//  3. 引用里多个段落之间只有行距，没有段间距；
//  4. 正文图片只留 alt 文本、表格每行降级成一段文字（附件/直传是下一轮的事，
//     现在把图片做成占位等于给一个加载不出来的框）；
//  5. 不做代码高亮（docs/native-clients.md §5.6 明写 v1 不做）。
//

import FlareMoDesign
import FlareMoMarkdown
import SwiftUI

/// 阅读态 Markdown 块级解析结果的有界 LRU 缓存。
///
/// 避免 SwiftUI 列表滚动或父视图状态刷新触发 `FMBlockView(markdown:)` 重新跑 cmark-gfm AST 解析。
@MainActor
enum FMBlockParseCache {
    static let capacity = 256
    private static var entries: [String: [FMBlockContent]] = [:]
    private static var order: [String] = []

    static func contents(for markdown: String) -> [FMBlockContent] {
        guard !markdown.isEmpty else { return [] }
        if let hit = entries[markdown] {
            if let idx = order.firstIndex(of: markdown), idx != order.count - 1 {
                order.remove(at: idx)
                order.append(markdown)
            }
            return hit
        }
        let parsed = FMBlockParser.contents(in: markdown)
        entries[markdown] = parsed
        order.append(markdown)
        if order.count > capacity {
            let evicted = order.removeFirst()
            entries.removeValue(forKey: evicted)
        }
        return parsed
    }

    static func clear() {
        entries.removeAll(keepingCapacity: false)
        order.removeAll(keepingCapacity: false)
    }

    static var count: Int { entries.count }
}

/// 阅读态 Markdown 视图。
///
/// 最省事的用法：`FMBlockView(markdown: memo.content)`（内部走 `FMBlockParseCache` LRU 缓存）。
/// 详情页也可以直接传预解析的 `FMBlockView(contents:)`。
public struct FMBlockView: View {
    /// 已解析好的块（每块带自己的内容文本，span 偏移相对这段文本）。
    public let contents: [FMBlockContent]
    /// 正文颜色。默认 `foreground`；详情页若把正文放在卡片底上，传 `cardForeground`。
    public let textColor: Color?
    /// 点标签的回调（参数是不含 `#` 的标签名）。为 `nil` 时标签不可点、纯文字。
    public let onTagClick: ((String) -> Void)?
    /// 点击待办勾选框的回调（参数为正文里 0-based 的第几个待办项）。为 `nil` 时仅只读渲染。
    public let onToggleTodo: ((Int) -> Void)?

    /// 直接渲染 Markdown 源码（命中进程内 LRU 缓存，避免滚动/父视图刷新重复跑 AST 解析）。
    public init(
        markdown: String,
        textColor: Color? = nil,
        onTagClick: ((String) -> Void)? = nil,
        onToggleTodo: ((Int) -> Void)? = nil
    ) {
        self.init(
            contents: FMBlockParseCache.contents(for: markdown),
            textColor: textColor,
            onTagClick: onTagClick,
            onToggleTodo: onToggleTodo
        )
    }

    /// 渲染已经解析好的块。
    public init(
        contents: [FMBlockContent],
        textColor: Color? = nil,
        onTagClick: ((String) -> Void)? = nil,
        onToggleTodo: ((Int) -> Void)? = nil
    ) {
        self.contents = contents
        self.textColor = textColor
        self.onTagClick = onTagClick
        self.onToggleTodo = onToggleTodo
    }

    public var body: some View {
        let todoOrdinals = Self.todoIndexMap(for: contents)
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(contents.enumerated()), id: \.offset) { index, content in
                blockView(content, todoIndex: todoOrdinals[index])
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(
                        .top,
                        FMReadingMetrics.spacing(
                            previous: index > 0 ? contents[index - 1].block : nil,
                            current: content.block
                        )
                    )
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .textSelection(.enabled)
        // 标签被画成了 `flaremo-tag://` 链接（见 `FMReadingInline`），这里把它拦成回调，
        // 其余链接（http/https）交回系统。没有 `onTagClick` 时标签压根不会挂链接。
        .environment(
            \.openURL,
            OpenURLAction { url in
                if let tag = FMReadingInline.tagName(from: url) {
                    onTagClick?(tag)
                    return .handled
                }
                return .systemAction
            }
        )
    }

    // MARK: - 分派

    @ViewBuilder
    private func blockView(_ content: FMBlockContent, todoIndex: Int?) -> some View {
        switch content.block {
        case .paragraph:
            paragraph(content)
        case let .heading(level, _):
            inlineText(
                content.text,
                spans: inlineSpans(of: content),
                style: FMReadingMetrics.heading(level: level),
                color: palette.body
            )
            .accessibilityAddTraits(.isHeader)
        case let .bulletList(lines):
            list(content, count: lines.count, ordered: false, start: 1)
        case let .orderedList(start, lines):
            list(content, count: lines.count, ordered: true, start: start)
        case .quote:
            quote(content)
        case let .codeBlock(_, code):
            codeBlock(code)
        case .divider:
            divider
        case let .todo(checked, _):
            todo(content, checked: checked, todoIndex: todoIndex)
        case .blankLine:
            blankLine
        }
    }

    private static func todoIndexMap(for contents: [FMBlockContent]) -> [Int: Int] {
        var map: [Int: Int] = [:]
        var ordinal = 0
        for (idx, item) in contents.enumerated() {
            if case .todo = item.block {
                map[idx] = ordinal
                ordinal += 1
            }
        }
        return map
    }

    // MARK: - 块

    private func paragraph(_ content: FMBlockContent) -> some View {
        inlineText(
            content.text,
            spans: inlineSpans(of: content),
            style: FMReadingMetrics.body,
            color: palette.body
        )
    }

    /// 列表：标记与正文用第一行基线对齐，正文换行后挂在标记右侧（悬挂缩进），
    /// 而不是用 SwiftUI 的默认缩进把标记也推着走。
    private func list(_ content: FMBlockContent, count: Int, ordered: Bool, start: Int) -> some View {
        VStack(alignment: .leading, spacing: FMReadingMetrics.listItemSpacing) {
            ForEach(0..<count, id: \.self) { index in
                if let line = content.line(at: index) {
                    HStack(alignment: .firstTextBaseline, spacing: FMReadingMetrics.listMarkerSpacing) {
                        listMarker(index: index, count: count, ordered: ordered, start: start)
                        inlineText(
                            line.text,
                            spans: line.spans,
                            style: FMReadingMetrics.body,
                            color: palette.body
                        )
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
        }
    }

    private func listMarker(index: Int, count: Int, ordered: Bool, start: Int) -> some View {
        Group {
            if ordered {
                // 序号从作者写的起始值开始（`3. 三` 不能被改成 `1.`）。
                Text("\(start + index).")
                    .font(FMReadingMetrics.body.font.monospacedDigit())
                    .lineLimit(1)
                    .fixedSize(horizontal: true, vertical: false)
                    .frame(
                        width: FMReadingMetrics.orderedMarkerWidth(count: count, start: start),
                        alignment: .trailing
                    )
            } else {
                Text("•")
                    .font(FMReadingMetrics.body.font)
                    .frame(width: FMReadingMetrics.bulletWidth, alignment: .leading)
            }
        }
        .foregroundStyle(palette.listMarker)
        .accessibilityHidden(true)
    }

    /// 引用：左侧 3pt 竖线 + 稍浅的文字色（Web `border-s-2 border-primary/45 text-muted-foreground`）。
    private func quote(_ content: FMBlockContent) -> some View {
        inlineText(
            content.text,
            spans: inlineSpans(of: content),
            style: FMReadingMetrics.body,
            color: palette.secondary
        )
        .padding(.leading, FMReadingMetrics.quoteBarSpacing)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: FMReadingMetrics.quoteBarWidth / 2, style: .continuous)
                .fill(palette.quoteBar)
                .frame(width: FMReadingMetrics.quoteBarWidth)
        }
    }

    /// 代码块：等宽 13 / 20 + 卡片色底 + 圆角 8 + 内边距 10（v1 不做语法高亮）。
    /// 代码永远 LTR —— 阿拉伯语环境下 RTL 会把括号和运算符镜像过去（Web 端同样处理）。
    private func codeBlock(_ code: String) -> some View {
        Text(code.isEmpty ? "\u{00A0}" : code)
            .font(FMReadingMetrics.codeFont)
            .foregroundStyle(palette.body)
            .lineSpacing(FMReadingMetrics.code.resolvedLineSpacing)
            .multilineTextAlignment(.leading)
            .environment(\.layoutDirection, .leftToRight)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(FMReadingMetrics.codeBlockPadding)
            .background {
                RoundedRectangle(cornerRadius: FMReadingMetrics.codeBlockRadius, style: .continuous)
                    .fill(palette.codeBackground)
            }
            .overlay {
                RoundedRectangle(cornerRadius: FMReadingMetrics.codeBlockRadius, style: .continuous)
                    .strokeBorder(palette.codeBorder, lineWidth: 1)
            }
    }

    /// 分隔线：1pt 发丝线，上下留白。
    private var divider: some View {
        Rectangle()
            .fill(palette.divider)
            .frame(height: FMReadingMetrics.dividerWidth)
            .frame(maxWidth: .infinity)
            .padding(.vertical, FMReadingMetrics.dividerInset)
            .accessibilityHidden(true)
    }

    /// 空行：作者敲出来的呼吸感。高度取段间距（4），加上两侧块间距 12 共 28 ——
    /// 与 Web 端「空段落 min-height 1.75rem」的观感对齐。
    private var blankLine: some View {
        Color.clear
            .frame(height: FMReadingMetrics.paragraphSpacing)
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
    }

    /// 待办：传入 `onToggleTodo` 时支持点击勾选并落库（触控热区 >= 44pt），未传入时保持只读。
    @ViewBuilder
    private func todo(_ content: FMBlockContent, checked: Bool, todoIndex: Int?) -> some View {
        let row = HStack(alignment: .top, spacing: FMReadingMetrics.listMarkerSpacing) {
            todoBox(checked: checked)
                .padding(.top, FMReadingMetrics.todoBoxTopInset)
            inlineText(
                content.text,
                spans: inlineSpans(of: content),
                style: FMReadingMetrics.body,
                color: checked ? palette.secondary : palette.body
            )
            .strikethrough(checked, color: palette.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
        }

        if let onToggleTodo, let todoIndex {
            Button {
                onToggleTodo(todoIndex)
            } label: {
                row
                    .frame(minHeight: FMTone.Metrics.minTouchTarget, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(content.text)
            .accessibilityValue(checked ? "已完成" : "未完成")
            .accessibilityHint("轻点切换待办状态")
        } else {
            row
                .accessibilityElement(children: .combine)
                .accessibilityValue(checked ? "已完成" : "未完成")
        }
    }

    private func todoBox(checked: Bool) -> some View {
        RoundedRectangle(cornerRadius: FMReadingMetrics.todoBoxRadius, style: .continuous)
            .fill(checked ? palette.todoCheckedFill : palette.todoUncheckedFill)
            .overlay {
                RoundedRectangle(cornerRadius: FMReadingMetrics.todoBoxRadius, style: .continuous)
                    .strokeBorder(
                        checked ? Color.clear : palette.todoBorder,
                        lineWidth: FMReadingMetrics.todoBoxBorder
                    )
            }
            .overlay {
                if checked {
                    Image(systemName: "checkmark")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(palette.todoCheckmark)
                }
            }
            .frame(width: FMReadingMetrics.todoBoxSize, height: FMReadingMetrics.todoBoxSize)
            .accessibilityHidden(true)
    }

    // MARK: - 行内

    private func inlineText(
        _ text: String,
        spans: [FMInlineSpan],
        style: FMTextStyle,
        color: Color
    ) -> some View {
        Text(
            FMReadingInline.attributed(
                text: text,
                spans: spans,
                style: style,
                color: color,
                palette: palette,
                tagLinks: onTagClick != nil
            )
        )
            .lineSpacing(style.resolvedLineSpacing)
            .tracking(style.resolvedTracking)
            .fixedSize(horizontal: false, vertical: true)
    }

    /// 块模型里的 span。单行块直接给，多行块摊平（列表/引用按行渲染时用 `line(at:)`）。
    private func inlineSpans(of content: FMBlockContent) -> [FMInlineSpan] {
        switch content.block {
        case let .paragraph(spans), let .heading(_, spans), let .todo(_, spans):
            return spans
        case let .bulletList(lines), let .orderedList(_, lines), let .quote(lines):
            return lines.flatMap { $0 }
        case .codeBlock, .divider, .blankLine:
            return []
        }
    }

    private var palette: FMReadingPalette { .standard(bodyText: textColor ?? FMColor.foreground.color) }
}
