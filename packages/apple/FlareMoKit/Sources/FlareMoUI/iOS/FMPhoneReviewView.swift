#if os(iOS)
    import FlareMoCore
    import FlareMoDesign
    import SwiftUI

    /// iOS 今日回顾屏（对应 Web `DailyReviewPage`，支持在线 `/api/app/review/today` 与离线本地降级）。
    ///
    /// 单屏单一焦点（Tone UI P0-02 / P0-05）：
    /// - 顶部日期 + 可点进度条（tabular-nums）；
    /// - 中央单张不透明回顾卡（原因标记 + 完整 Markdown 正文 + 可选内联补一句）；
    /// - 底部克制操作行（补一句 / 归档 / 不再回顾 + 单一 Pure Ink 主 CTA「下一条 / 完成回顾」）。
    public struct FMPhoneReviewView: View {
        private let model: FMAppModel
        private let onWriteNew: () -> Void
        private let onOpenDetail: (String) -> Void

        @State private var replyExpanded = false
        @State private var replyDraft = ""
        @FocusState private var replyFocused: Bool

        public init(
            model: FMAppModel,
            onWriteNew: @escaping () -> Void,
            onOpenDetail: @escaping (String) -> Void
        ) {
            self.model = model
            self.onWriteNew = onWriteNew
            self.onOpenDetail = onOpenDetail
        }

        public var body: some View {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    header

                    if model.reviewLoading && model.reviewItems.isEmpty {
                        loadingState
                    } else if let error = model.reviewError, model.reviewItems.isEmpty {
                        errorState(message: error)
                    } else if model.reviewItems.isEmpty {
                        emptyState
                    } else {
                        deckProgress
                        if model.reviewFinished {
                            doneCard
                        } else if let item = model.currentReviewItem {
                            reviewCard(item)
                            if replyExpanded {
                                inlineReplyBox(for: item)
                            }
                            actionRow(for: item)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 32)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(FMTone.canvas.color.ignoresSafeArea())
            .refreshable {
                await model.loadTodayReview(force: true)
            }
            .task {
                await model.loadTodayReview()
            }
        }

        // MARK: 页头

        private var header: some View {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(todayHeaderLabel)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(FMTone.ink.color)

                Spacer(minLength: 0)

                if !model.reviewItems.isEmpty {
                    let currentDisplay = model.reviewFinished ? model.reviewItems.count : (model.reviewCursor + 1)
                    Text("\(currentDisplay) / \(model.reviewItems.count)")
                        .font(.system(size: 13, weight: .medium).monospacedDigit())
                        .foregroundStyle(FMTone.inkMuted.color)
                }
            }
            .padding(.top, 4)
        }

        private var todayHeaderLabel: String {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "zh_Hans_CN")
            formatter.dateFormat = "M月d日 EEEE"
            return formatter.string(from: .now)
        }

        // MARK: 分段进度条

        private var deckProgress: some View {
            HStack(spacing: 6) {
                ForEach(Array(model.reviewItems.enumerated()), id: \.element.id) { index, entry in
                    Button {
                        replyExpanded = false
                        model.reviewJump(to: index)
                    } label: {
                        Capsule(style: .continuous)
                            .fill(segmentColor(index: index, reviewed: entry.reviewed))
                            .frame(height: 4)
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: FMTone.Metrics.minTouchTarget)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("第 \(index + 1) 条，共 \(model.reviewItems.count) 条")
                }
            }
            .frame(height: 24)
        }

        private func segmentColor(index: Int, reviewed: Bool) -> Color {
            if !model.reviewFinished && index == model.reviewCursor {
                return FMTone.ink.color
            }
            if reviewed {
                return FMTone.inkMuted.color
            }
            return FMTone.border.color
        }

        // MARK: 回顾卡片

        private func reviewCard(_ item: TodayReviewItem) -> some View {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    Text(item.reason.label)
                        .font(.system(size: 12, weight: .medium).monospacedDigit())
                        .foregroundStyle(FMTone.inkSecondary.color)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background {
                            RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                .fill(FMTone.subtle.color)
                        }

                    if let created = ISOTimestamp(validating: item.memo.createTime)?.date {
                        Text(MemoTimeLabel.string(for: created))
                            .font(.system(size: 12).monospacedDigit())
                            .foregroundStyle(FMTone.inkMuted.color)
                    }

                    Spacer(minLength: 0)

                    Button {
                        onOpenDetail(MemoStore.canonicalID(item.memo.id))
                    } label: {
                        Image(systemName: "arrow.up.right")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(FMTone.inkMuted.color)
                            .frame(width: FMTone.Metrics.minTouchTarget, height: FMTone.Metrics.minTouchTarget)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .frame(height: 28)
                    .accessibilityLabel("查看记录详情")
                }

                let tags = item.memo.payload.tags ?? MemoTagExtractor.extract(from: item.memo.content)
                let displayMarkdown = tags.isEmpty
                    ? item.memo.content
                    : MemoTagExtractor.strippingTrailingTagOnlyLines(from: item.memo.content)
                FMBlockView(markdown: displayMarkdown, textColor: FMTone.ink.color)
                    .frame(maxWidth: .infinity, alignment: .leading)

                if !tags.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(tags, id: \.self) { tag in
                                Text("#\(tag)")
                                    .font(.system(size: 12, weight: .medium))
                                    .foregroundStyle(FMTone.inkSecondary.color)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background {
                                        RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                            .fill(FMTone.subtle.color)
                                    }
                            }
                        }
                    }
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fmToneCard(cornerRadius: FMTone.Radius.lg)
        }

        // MARK: 内联补一句

        private func inlineReplyBox(for item: TodayReviewItem) -> some View {
            HStack(spacing: 8) {
                TextField("写下今天的想法…", text: $replyDraft, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(.system(size: FMTone.Metrics.mobileInputFontSize))
                    .foregroundStyle(FMTone.ink.color)
                    .lineLimit(1...4)
                    .focused($replyFocused)

                let canSend = !replyDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                Button {
                    let targetID = MemoStore.canonicalID(item.memo.id)
                    if model.addComment(replyDraft, to: targetID) {
                        replyDraft = ""
                        replyExpanded = false
                        model.showToast("已补充评论")
                    }
                } label: {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(canSend ? FMTone.inkOnPrimary.color : FMTone.inkFaint.color)
                        .frame(width: 34, height: 34)
                        .background {
                            Circle().fill(canSend ? FMTone.primary.color : FMTone.subtle.color)
                        }
                        .frame(width: FMTone.Metrics.minTouchTarget, height: FMTone.Metrics.minTouchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(!canSend)
                .accessibilityLabel("保存评论")
            }
            .padding(.leading, 14)
            .padding(.trailing, 4)
            .padding(.vertical, 4)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                    .fill(FMTone.surface.color)
                    .overlay {
                        RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                            .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
                    }
            }
        }

        // MARK: 底部动作行（带明确文字标签，避免裸图标隐藏归档/不再回顾后果，Tone UI P0-06）

        private func actionRow(for item: TodayReviewItem) -> some View {
            let isLast = model.reviewCursor >= model.reviewItems.count - 1
            return VStack(spacing: 12) {
                HStack(spacing: 8) {
                    quietLabeledAction(
                        symbol: "bubble.left",
                        title: "补一句",
                        active: replyExpanded
                    ) {
                        replyExpanded.toggle()
                        if replyExpanded { replyFocused = true }
                    }

                    quietLabeledAction(symbol: "archivebox", title: "归档") {
                        replyExpanded = false
                        model.reviewArchiveCurrent()
                    }

                    quietLabeledAction(symbol: "eye.slash", title: "不再回顾") {
                        replyExpanded = false
                        model.reviewMuteCurrent()
                    }
                }

                HStack(spacing: 10) {
                    Button {
                        replyExpanded = false
                        model.reviewPrevious()
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "chevron.left")
                                .font(.system(size: 13, weight: .semibold))
                            Text("上一条")
                                .font(.system(size: 14, weight: .medium))
                        }
                        .foregroundStyle(model.reviewCursor > 0 ? FMTone.ink.color : FMTone.inkMuted.color)
                        .padding(.horizontal, 14)
                        .frame(minHeight: FMTone.Metrics.minTouchTarget)
                        .background {
                            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                .fill(FMTone.surface.color)
                                .overlay {
                                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                        .strokeBorder(
                                            model.reviewCursor > 0 ? FMTone.borderControl.color : FMTone.border.color,
                                            lineWidth: 1
                                        )
                                }
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(model.reviewCursor == 0)
                    .accessibilityLabel("上一条")

                    Button {
                        replyExpanded = false
                        model.reviewNext()
                    } label: {
                        HStack(spacing: 6) {
                            Text(isLast ? "完成回顾" : "下一条")
                            Image(systemName: isLast ? "checkmark" : "arrow.right")
                                .font(.system(size: 13, weight: .semibold))
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(FMTonePrimaryButtonStyle())
                    .accessibilityLabel(isLast ? "完成回顾" : "下一条")
                }
            }
        }

        private func quietLabeledAction(
            symbol: String,
            title: String,
            active: Bool = false,
            action: @escaping () -> Void
        ) -> some View {
            Button(action: action) {
                HStack(spacing: 5) {
                    Image(systemName: symbol)
                        .font(.system(size: 13, weight: .medium))
                    Text(title)
                        .font(.system(size: 13, weight: .medium))
                        .lineLimit(1)
                }
                .foregroundStyle(active ? FMTone.ink.color : FMTone.inkSecondary.color)
                .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget)
                .background {
                    RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                        .fill(active ? FMTone.elevated.color : FMTone.subtle.color)
                        .overlay {
                            if active {
                                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                                    .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
                            }
                        }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(title)
        }

        // MARK: 状态视图

        private var doneCard: some View {
            VStack(spacing: 14) {
                Image(systemName: "checkmark")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(FMTone.ink.color)
                    .frame(width: 44, height: 44)
                    .background {
                        Circle().fill(FMTone.subtle.color)
                    }
                    .accessibilityHidden(true)

                Text("今日回顾已完成")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(FMTone.ink.color)

                Text("共重读 \(model.reviewItems.count) 条记录")
                    .font(.system(size: 14).monospacedDigit())
                    .foregroundStyle(FMTone.inkMuted.color)

                Button("再读一遍") {
                    model.reviewReadAgain()
                }
                .buttonStyle(FMToneSecondaryButtonStyle(compact: true))
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .padding(.horizontal, 20)
            .fmToneCard(cornerRadius: FMTone.Radius.lg)
        }

        private var emptyState: some View {
            VStack(spacing: 12) {
                Image(systemName: "calendar")
                    .font(.system(size: 24, weight: .regular))
                    .foregroundStyle(FMTone.inkMuted.color)
                    .accessibilityHidden(true)

                Text("今天没有待回顾的记录")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(FMTone.ink.color)

                Text("满 2 天的历史记录会按往年今日与时间阶梯自动出现在这里。")
                    .font(.system(size: 14))
                    .foregroundStyle(FMTone.inkMuted.color)
                    .multilineTextAlignment(.center)

                Button("写一条记录", action: onWriteNew)
                    .buttonStyle(FMTonePrimaryButtonStyle(compact: true))
                    .padding(.top, 6)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 44)
            .padding(.horizontal, 20)
            .fmToneCard(cornerRadius: FMTone.Radius.lg)
        }

        private var loadingState: some View {
            VStack(alignment: .leading, spacing: 14) {
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .fill(FMTone.subtle.color)
                    .frame(width: 96, height: 18)
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(FMTone.subtle.color)
                    .frame(height: 18)
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(FMTone.subtle.color)
                    .frame(width: 220, height: 18)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fmToneCard(cornerRadius: FMTone.Radius.lg)
            .accessibilityLabel("正在加载今日回顾")
        }

        private func errorState(message: String) -> some View {
            VStack(spacing: 12) {
                Text("无法加载今日回顾")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(FMTone.ink.color)
                Text(message)
                    .font(.system(size: 14))
                    .foregroundStyle(FMTone.inkMuted.color)
                    .multilineTextAlignment(.center)
                Button("重新加载") {
                    _Concurrency.Task { await model.loadTodayReview(force: true) }
                }
                .buttonStyle(FMToneSecondaryButtonStyle(compact: true))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .padding(.horizontal, 20)
            .fmToneCard(cornerRadius: FMTone.Radius.lg)
        }
    }
#endif
