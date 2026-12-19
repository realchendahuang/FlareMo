import FlareMoCore
import FlareMoDesign
import FlareMoMarkdown
import SwiftUI

/// 记录详情页：正文 + 评论。
///
/// 为什么详情不放在卡片里展开：记录的价值在「重读」，重读需要一段安静的版面
/// （正文完整、评论在下面、没有列表里的噪音）。列表卡片只负责扫读。
public struct FMMemoDetailView: View {
    private let memo: MemoPresentation
    private let comments: [MemoPresentation]
    private let onClose: () -> Void
    private let onTogglePin: () -> Void
    private let onDelete: () -> Void
    private let onAddComment: (String) -> Void
    /// 正文里点 `#标签`。`nil` 时标签是纯文字（不挂点击）。
    private let onTagClick: ((String) -> Void)?
    /// macOS 嵌入内容列时显示顶部内联返回栏；iOS 在 `NavigationStack` 内由系统导航栏承担返回与更多操作，避免双返回键。
    private let showInlineHeader: Bool
    private let onEdit: (() -> Void)?
    private let onArchive: (() -> Void)?
    private let onCopy: (() -> Void)?
    private let onToggleTodo: ((Int) -> Void)?

    @State private var commentDraft = ""
    @FocusState private var commentFocused: Bool

    public init(
        memo: MemoPresentation,
        comments: [MemoPresentation],
        onClose: @escaping () -> Void,
        onTogglePin: @escaping () -> Void = {},
        onDelete: @escaping () -> Void = {},
        onAddComment: @escaping (String) -> Void = { _ in },
        onTagClick: ((String) -> Void)? = nil,
        showInlineHeader: Bool = true,
        onEdit: (() -> Void)? = nil,
        onArchive: (() -> Void)? = nil,
        onCopy: (() -> Void)? = nil,
        onToggleTodo: ((Int) -> Void)? = nil
    ) {
        self.memo = memo
        self.comments = comments
        self.onClose = onClose
        self.onTogglePin = onTogglePin
        self.onDelete = onDelete
        self.onAddComment = onAddComment
        self.onTagClick = onTagClick
        self.showInlineHeader = showInlineHeader
        self.onEdit = onEdit
        self.onArchive = onArchive
        self.onCopy = onCopy
        self.onToggleTodo = onToggleTodo
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if showInlineHeader {
                    header
                } else {
                    metadataHeader
                }
                memoBody
                if !memo.tags.isEmpty {
                    tagRow(memo.tags)
                }
                Rectangle()
                    .fill(FMTone.border.color)
                    .frame(height: 1)
                commentSection
            }
            .padding(.top, showInlineHeader ? 4 : 12)
            .padding(.bottom, 48)
        }
        #if os(iOS)
        .scrollDismissesKeyboard(.interactively)
        #endif
    }

    // MARK: 头部

    /// iOS `NavigationStack` 内使用：仅展示时间与置顶印记，不重复绘制返回按钮。
    private var metadataHeader: some View {
        HStack(spacing: 8) {
            if memo.isPinned {
                Capsule(style: .continuous)
                    .fill(FMTone.accent.color)
                    .frame(width: 3, height: 14)
                    .accessibilityHidden(true)
            }
            Text(MemoTimeLabel.string(for: memo.createdAt))
                .font(.system(size: 13, weight: .regular).monospacedDigit())
                .foregroundStyle(FMTone.inkMuted.color)
            if memo.isPinned {
                Text(L10n.Memo.pinned)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(FMTone.accent.color)
            }
            Spacer(minLength: 0)
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Button(action: onClose) {
                HStack(spacing: 4) {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 12, weight: .medium))
                    Text("记录")
                        .font(.system(size: 13))
                }
                .foregroundStyle(FMColor.mutedForeground.color)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("返回列表")

            Spacer(minLength: 0)

            Text(MemoTimeLabel.string(for: memo.createdAt))
                .font(.system(size: 12).monospacedDigit())
                .foregroundStyle(FMColor.mutedForeground.color)

            Menu {
                if let onEdit {
                    Button("编辑记录", action: onEdit)
                }
                Button(memo.isPinned ? "取消置顶" : "置顶记录", action: onTogglePin)
                if let onCopy {
                    Button("复制正文", action: onCopy)
                }
                if let onArchive {
                    Button("归档记录", action: onArchive)
                }
                Button("移入回收站", role: .destructive, action: onDelete)
            } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 13))
                    .foregroundStyle(FMColor.mutedForeground.color)
                    .frame(width: 28, height: 24)
                    .contentShape(Rectangle())
            }
            .menuStyle(.borderlessButton)
            .menuIndicator(.hidden)
            .fixedSize()
            .accessibilityLabel("更多操作")
        }
        .frame(height: 24)
    }

    // MARK: 正文

    private var memoBody: some View {
        let displayMarkdown = memo.tags.isEmpty
            ? memo.content
            : MemoTagExtractor.strippingTrailingTagOnlyLines(from: memo.content)
        return FMBlockView(
            markdown: displayMarkdown,
            onTagClick: onTagClick,
            onToggleTodo: onToggleTodo
        )
        .textSelection(.enabled)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func tagRow(_ tags: [String]) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(tags, id: \.self) { tag in
                    Button {
                        onTagClick?(tag)
                    } label: {
                        Text("#\(tag)")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(FMTone.inkSecondary.color)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background {
                                RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                    .fill(FMTone.subtle.color)
                            }
                    }
                    .buttonStyle(.plain)
                    #if os(iOS)
                    .frame(minHeight: FMTone.Metrics.minTouchTarget)
                    .contentShape(Rectangle())
                    #endif
                    .disabled(onTagClick == nil)
                    .accessibilityLabel("按标签 \(tag) 筛选")
                }
            }
        }
    }

    // MARK: 评论

    private var commentSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(comments.isEmpty ? "还没有评论" : "\(comments.count) 条评论")
                .font(.system(size: 12, weight: .medium).monospacedDigit())
                .foregroundStyle(FMTone.inkMuted.color)

            ForEach(comments) { comment in
                VStack(alignment: .leading, spacing: 4) {
                    Text(MemoTimeLabel.string(for: comment.createdAt))
                        .font(.system(size: 12).monospacedDigit())
                        .foregroundStyle(FMTone.inkMuted.color)
                    Text(comment.content)
                        .font(.system(size: 14))
                        .foregroundStyle(FMTone.ink.color)
                        .textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background {
                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                        .fill(FMTone.subtle.color)
                }
            }

            commentComposer
        }
    }

    private var commentComposer: some View {
        HStack(spacing: 8) {
            TextField("写条评论…", text: $commentDraft, axis: .vertical)
                .textFieldStyle(.plain)
                #if os(iOS)
                .font(.system(size: FMTone.Metrics.mobileInputFontSize))
                #else
                .font(.system(size: 14))
                #endif
                .lineLimit(1...4)
                .focused($commentFocused)
                .onSubmit(sendComment)

            Button(action: sendComment) {
                Image(systemName: "arrow.up")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(canSendComment ? FMTone.inkOnPrimary.color : FMTone.inkFaint.color)
                    .frame(width: 32, height: 32)
                    .background {
                        Circle().fill(canSendComment ? FMTone.primary.color : FMTone.subtle.color)
                    }
                    #if os(iOS)
                    .frame(width: FMTone.Metrics.minTouchTarget, height: FMTone.Metrics.minTouchTarget)
                    #endif
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!canSendComment)
            .accessibilityLabel("发送评论")
        }
        .padding(.leading, 12)
        .padding(.trailing, 4)
        .padding(.vertical, 4)
        .background {
            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                .fill(FMTone.surface.color)
                .overlay {
                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                        .strokeBorder(FMTone.borderControl.color.opacity(0.65), lineWidth: 1)
                }
        }
    }

    private var canSendComment: Bool {
        !commentDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func sendComment() {
        guard canSendComment else { return }
        onAddComment(commentDraft)
        commentDraft = ""
    }
}
