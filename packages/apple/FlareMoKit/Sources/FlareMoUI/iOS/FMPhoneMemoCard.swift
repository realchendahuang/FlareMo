#if os(iOS)
    import FlareMoCore
    import FlareMoDesign
    import SwiftUI
    import UIKit

    /// iOS 端 Tone UI 记录卡片。
    ///
    /// 严格遵守 Tone UI (TN-BRAND-111 v1.3)：
    /// - 干净不透明表面（无噪点纸纹），Apple G² 16pt 圆角，暗色顶部 1px 高光；
    /// - 零卡片套娃（标签与附件指示均为无边框轻填充）；
    /// - 触屏所有操作 >= 44pt 触控热区，不截断按钮高度；
    /// - 置顶仅保留 3pt 左侧火焰点缀条（<= 1% 点缀预算）；
    /// - 正文剥离末尾纯标签行，避免与底部可点标签胶囊重复渲染。
    public struct FMPhoneMemoCard: View {
        private let memo: MemoPresentation
        private let isArchivedOrTrashed: Bool
        private let onOpen: () -> Void
        private let onEdit: (() -> Void)?
        private let onTogglePin: (() -> Void)?
        private let onArchive: (() -> Void)?
        private let onRestore: (() -> Void)?
        private let onDelete: (() -> Void)?
        private let onHardDelete: (() -> Void)?
        private let onCopy: (() -> Void)?
        private let onTagTap: ((String) -> Void)?
        private let onToggleTodo: ((Int) -> Void)?

        public init(
            memo: MemoPresentation,
            isArchivedOrTrashed: Bool = false,
            onOpen: @escaping () -> Void,
            onEdit: (() -> Void)? = nil,
            onTogglePin: (() -> Void)? = nil,
            onArchive: (() -> Void)? = nil,
            onRestore: (() -> Void)? = nil,
            onDelete: (() -> Void)? = nil,
            onHardDelete: (() -> Void)? = nil,
            onCopy: (() -> Void)? = nil,
            onTagTap: ((String) -> Void)? = nil,
            onToggleTodo: ((Int) -> Void)? = nil
        ) {
            self.memo = memo
            self.isArchivedOrTrashed = isArchivedOrTrashed
            self.onOpen = onOpen
            self.onEdit = onEdit
            self.onTogglePin = onTogglePin
            self.onArchive = onArchive
            self.onRestore = onRestore
            self.onDelete = onDelete
            self.onHardDelete = onHardDelete
            self.onCopy = onCopy
            self.onTagTap = onTagTap
            self.onToggleTodo = onToggleTodo
        }

        private var hasFooter: Bool {
            !memo.tags.isEmpty || memo.hasAttachment || memo.commentCount > 0
        }

        private static let timelinePreviewCharLimit = 900

        private var previewContent: (markdown: String, isTruncated: Bool) {
            let stripped = memo.tags.isEmpty
                ? memo.content
                : MemoTagExtractor.strippingTrailingTagOnlyLines(from: memo.content)
            guard stripped.count > Self.timelinePreviewCharLimit else {
                return (stripped, false)
            }
            let prefix = stripped.prefix(Self.timelinePreviewCharLimit)
            // 尽量在换行处截断，避免截断半个 Markdown 语法或单词。
            if let lastBreak = prefix.lastIndex(of: "\n"),
               prefix.distance(from: prefix.startIndex, to: lastBreak) > Self.timelinePreviewCharLimit / 2
            {
                return (String(prefix[..<lastBreak]) + "…", true)
            }
            return (String(prefix) + "…", true)
        }

        public var body: some View {
            let preview = previewContent
            VStack(alignment: .leading, spacing: 6) {
                headerRow
                FMBlockView(
                    markdown: preview.markdown,
                    textColor: FMTone.ink.color,
                    onTagClick: onTagTap,
                    onToggleTodo: onToggleTodo
                )
                .frame(maxWidth: .infinity, alignment: .leading)
                if preview.isTruncated {
                    Text("查看全文")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(FMTone.inkMuted.color)
                        .padding(.top, 2)
                }
                if hasFooter {
                    footerMetaRow
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 4)
            .padding(.bottom, hasFooter ? 4 : 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fmToneCard(cornerRadius: FMTone.Radius.lg)
            .overlay(alignment: .leading) {
                if memo.isPinned && !isArchivedOrTrashed {
                    Capsule(style: .continuous)
                        .fill(FMTone.accent.color)
                        .frame(width: 3)
                        .padding(.vertical, 14)
                        .accessibilityHidden(true)
                }
            }
            .contentShape(RoundedRectangle(cornerRadius: FMTone.Radius.lg, style: .continuous))
            .onTapGesture(perform: onOpen)
            .contextMenu {
                menuActions
            }
            .accessibilityElement(children: .contain)
        }

        private var headerRow: some View {
            HStack(spacing: 8) {
                Text(MemoTimeLabel.string(for: memo.createdAt))
                    .font(.system(size: 12, weight: .regular).monospacedDigit())
                    .foregroundStyle(FMTone.inkMuted.color)

                Spacer(minLength: 0)

                Menu {
                    menuActions
                } label: {
                    Image(systemName: "ellipsis")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(FMTone.inkMuted.color)
                        .frame(width: FMTone.Metrics.minTouchTarget, height: FMTone.Metrics.minTouchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.trailing, -12)
                .accessibilityLabel("更多操作")
            }
        }

        private var footerMetaRow: some View {
            HStack(spacing: 8) {
                if !memo.tags.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(memo.tags, id: \.self) { tag in
                                Button {
                                    onTagTap?(tag)
                                } label: {
                                    Text("#\(tag)")
                                        .font(.system(size: 12, weight: .medium))
                                        .foregroundStyle(FMTone.inkSecondary.color)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 4)
                                        .background {
                                            RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                                .fill(FMTone.subtle.color)
                                        }
                                        .frame(minHeight: FMTone.Metrics.minTouchTarget)
                                        .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("筛选标签 \(tag)")
                            }
                        }
                    }
                }

                Spacer(minLength: 0)

                if memo.hasAttachment {
                    HStack(spacing: 4) {
                        Image(systemName: "paperclip")
                            .font(.system(size: 12))
                        Text("附件")
                            .font(.system(size: 12))
                    }
                    .foregroundStyle(FMTone.inkMuted.color)
                }

                if memo.commentCount > 0 {
                    HStack(spacing: 3) {
                        Image(systemName: "bubble.left")
                            .font(.system(size: 12))
                        Text("\(memo.commentCount)")
                            .font(.system(size: 12).monospacedDigit())
                    }
                    .foregroundStyle(FMTone.inkMuted.color)
                    .accessibilityLabel("\(memo.commentCount) 条评论")
                }
            }
        }

        @ViewBuilder
        private var menuActions: some View {
            if isArchivedOrTrashed {
                if let onRestore {
                    Button {
                        onRestore()
                    } label: {
                        Label("恢复到时间线", systemImage: "arrow.uturn.backward")
                    }
                }
                if let onCopy {
                    Button {
                        onCopy()
                    } label: {
                        Label("复制正文", systemImage: "doc.on.doc")
                    }
                }
                if let onHardDelete {
                    Button(role: .destructive) {
                        onHardDelete()
                    } label: {
                        Label("彻底删除", systemImage: "trash.slash")
                    }
                }
            } else {
                if let onEdit {
                    Button {
                        onEdit()
                    } label: {
                        Label("编辑记录", systemImage: "pencil")
                    }
                }
                if let onTogglePin {
                    Button {
                        onTogglePin()
                    } label: {
                        Label(
                            memo.isPinned ? "取消置顶" : "置顶记录",
                            systemImage: memo.isPinned ? "pin.slash" : "pin"
                        )
                    }
                }
                if let onCopy {
                    Button {
                        onCopy()
                    } label: {
                        Label("复制正文", systemImage: "doc.on.doc")
                    }
                }
                if let onArchive {
                    Button {
                        onArchive()
                    } label: {
                        Label("归档记录", systemImage: "archivebox")
                    }
                }
                if let onDelete {
                    Button(role: .destructive) {
                        onDelete()
                    } label: {
                        Label("移入回收站", systemImage: "trash")
                    }
                }
            }
        }
    }
#endif
