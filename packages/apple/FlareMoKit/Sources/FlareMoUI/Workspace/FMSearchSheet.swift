import FlareMoDesign
import SwiftUI

/// 搜索面板（移动端单入口搜索，遵循 DECISIONS.md 与 Tone UI 规范）。
///
/// - 移动端输入框 >= 16pt，清空按钮 >= 44pt 热区；
/// - 支持快捷筛选（置顶 / 已归档 / 回收站 / 高频标签）与中英文 1–2 字 LIKE 降级检索；
/// - 结果条数采用 `tabular-nums`。
public struct FMSearchSheet: View {
    private let model: FMAppModel
    private let onOpen: (MemoPresentation) -> Void

    @FocusState private var fieldFocused: Bool

    public init(model: FMAppModel, onOpen: @escaping (MemoPresentation) -> Void = { _ in }) {
        self.model = model
        self.onOpen = onOpen
    }

    public var body: some View {
        VStack(spacing: 0) {
            searchBar
            Rectangle()
                .fill(FMTone.border.color)
                .frame(height: 1)

            if trimmedQuery.isEmpty {
                emptyQuerySuggestions
            } else if model.searchResults.isEmpty {
                VStack(spacing: 10) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 22, weight: .regular))
                        .foregroundStyle(FMTone.inkMuted.color)
                    Text("没有匹配的记录")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(FMTone.ink.color)
                    Text("试试换个关键词，或清除搜索条件。")
                        .font(.system(size: 13))
                        .foregroundStyle(FMTone.inkMuted.color)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(.top, 48)
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        Text("找到 \(model.searchResults.count) 条记录")
                            .font(.system(size: 12, weight: .medium).monospacedDigit())
                            .foregroundStyle(FMTone.inkMuted.color)
                            .padding(.horizontal, 4)

                        ForEach(model.searchResults) { memo in
                            #if os(iOS)
                                FMPhoneMemoCard(
                                    memo: memo,
                                    onOpen: { onOpen(memo) },
                                    onTogglePin: { model.setPinned(memo.id, pinned: !memo.isPinned) },
                                    onArchive: { model.archiveMemo(memo.id) },
                                    onDelete: { model.deleteMemoWithUndo(memo.id) },
                                    onCopy: {
                                        UIPasteboard.general.string = memo.content
                                        model.showToast("已复制记录")
                                    },
                                    onTagTap: { tag in model.searchQuery = "#\(tag)" },
                                    onToggleTodo: { todoIndex in
                                        _ = model.toggleTodo(in: memo.id, index: todoIndex)
                                    }
                                )
                            #else
                                FMMemoCard(
                                    memo: memo,
                                    onTogglePin: { model.setPinned(memo.id, pinned: !memo.isPinned) },
                                    onDelete: { model.deleteMemo(memo.id) },
                                    onOpen: { onOpen(memo) }
                                )
                            #endif
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                }
                #if os(iOS)
                .scrollDismissesKeyboard(.interactively)
                #endif
            }
        }
        .background(FMTone.canvas.color)
        .task { fieldFocused = true }
    }

    private var trimmedQuery: String {
        model.searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var searchBar: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(FMTone.inkMuted.color)
                .accessibilityHidden(true)

            TextField(
                "搜索记录或标签",
                text: Binding(
                    get: { model.searchQuery },
                    set: { model.searchQuery = $0 }
                )
            )
            .textFieldStyle(.plain)
            #if os(iOS)
            .font(.system(size: FMTone.Metrics.mobileInputFontSize))
            #else
            .font(.system(size: 15))
            #endif
            .foregroundStyle(FMTone.ink.color)
            .focused($fieldFocused)
            .submitLabel(.search)
            .accessibilityLabel("搜索记录")

            if !model.searchQuery.isEmpty {
                Button {
                    model.searchQuery = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 16))
                        .foregroundStyle(FMTone.inkMuted.color)
                        .frame(
                            width: FMTone.Metrics.minTouchTarget,
                            height: FMTone.Metrics.minTouchTarget
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("清空搜索")
            }
        }
        .padding(.leading, 16)
        .padding(.trailing, 6)
        .frame(minHeight: FMTone.Metrics.minTouchTarget + 6)
        .background(FMTone.surface.color)
    }

    private var emptyQuerySuggestions: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("快捷筛选")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(FMTone.inkMuted.color)

                    HStack(spacing: 8) {
                        quickChip("已置顶", query: "is:pinned")
                        quickChip("已归档", query: "in:archive")
                        quickChip("回收站", query: "in:trash")
                    }
                }

                if !model.tags.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("标签")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(FMTone.inkMuted.color)

                        FMFlowLayout(horizontalSpacing: 8, verticalSpacing: 4) {
                            ForEach(Array(model.tags.prefix(16)), id: \.self) { tag in
                                quickChip("#\(tag)", query: "#\(tag)")
                            }
                        }
                    }
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        #if os(iOS)
        .scrollDismissesKeyboard(.interactively)
        #endif
    }

    private func quickChip(_ title: String, query: String) -> some View {
        Button {
            model.searchQuery = query
        } label: {
            Text(title)
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(FMTone.inkSecondary.color)
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
                .padding(.horizontal, 12)
                .frame(height: 36)
                .background {
                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                        .fill(FMTone.surface.color)
                }
                .overlay {
                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                        .strokeBorder(FMTone.border.color, lineWidth: 1)
                }
                .frame(minHeight: FMTone.Metrics.minTouchTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// 自适应流式换行布局：按内容固有宽度排布标签胶囊，绝不把中文长标签硬截断为省略号。
private struct FMFlowLayout: Layout {
    var horizontalSpacing: CGFloat = 8
    var verticalSpacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var currentX: CGFloat = 0
        var currentY: CGFloat = 0
        var rowHeight: CGFloat = 0
        var usedWidth: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if currentX > 0 && currentX + size.width > maxWidth {
                currentX = 0
                currentY += rowHeight + verticalSpacing
                rowHeight = 0
            }
            usedWidth = max(usedWidth, currentX + size.width)
            currentX += size.width + horizontalSpacing
            rowHeight = max(rowHeight, size.height)
        }
        return CGSize(width: proposal.width ?? usedWidth, height: currentY + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var currentX = bounds.minX
        var currentY = bounds.minY
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if currentX > bounds.minX && currentX + size.width > bounds.maxX {
                currentX = bounds.minX
                currentY += rowHeight + verticalSpacing
                rowHeight = 0
            }
            subview.place(
                at: CGPoint(x: currentX, y: currentY),
                anchor: .topLeading,
                proposal: ProposedViewSize(size)
            )
            currentX += size.width + horizontalSpacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
