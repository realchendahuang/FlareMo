import FlareMoCore
import FlareMoDesign
import SwiftUI

/// 移动端根视图（Tone UI · TN-BRAND-111 v1.3）。
///
/// 覆盖原生客户端核心 5 屏：
/// 1. 速记（底部常驻快速输入条 + 全屏 Markdown 编辑器 + `#标签` 补全）
/// 2. 时间线（按天分组 + 完整 Markdown + 标签筛选 + 下拉刷新 + 详情编辑/归档/删除+撤销/复制）
/// 3. 搜索（单入口放大镜打开 `FMSearchSheet`）
/// 4. 今日回顾（`FMPhoneReviewView` 卡片流 + 补一句/归档/不再回顾）
/// 5. 设置（`FMPhoneSettingsView` 多实例配对/PAT + 明暗双模 + 同步状态 + 归档/回收站）
public struct FMPhoneRoot: View {
    private enum PhoneTab: String, Hashable {
        case records
        case review
        case settings
    }

    @State private var selectedTab: PhoneTab = .records
    @State private var composerText = ""
    @State private var timelinePath: [String] = []
    @State private var reviewPath: [String] = []
    @State private var composePresented = false
    @State private var searchPresented = false
    @State private var connectPresented = false
    @State private var editingMemoID: String?
    @State private var editingOriginal = ""
    @State private var editingDraft = ""
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var colorScheme

    private let model: FMAppModel

    public init(model: FMAppModel) {
        self.model = model
    }

    public var body: some View {
        ZStack(alignment: .bottom) {
            #if os(iOS)
                iosTabShell
            #else
                macFallbackShell
            #endif

            if let toast = model.toast {
                toastOverlay(toast)
                    .padding(.horizontal, 16)
                    .padding(.bottom, selectedTab == .records ? 128 : 68)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(FMAnimationPolicy.animation(FMMotion.overlay), value: model.toast?.id)
        .preferredColorScheme(model.appearance.colorScheme)
        .onChange(of: scenePhase) { _, newPhase in
            model.sync.handleScenePhase(newPhase)
        }
        .task {
            await model.sync.restoreSession()
        }
        #if DEBUG
            .onAppear {
                let args = ProcessInfo.processInfo.arguments
                if args.contains("-FLAREMO_FORCE_DARK") {
                    model.appearance = .dark
                } else if args.contains("-FLAREMO_FORCE_LIGHT") {
                    model.appearance = .light
                }
                if args.contains("-FLAREMO_OPEN_COMPOSE") {
                    composePresented = true
                }
                if args.contains("-FLAREMO_OPEN_SEARCH") {
                    searchPresented = true
                }
                if args.contains("-FLAREMO_OPEN_REVIEW") {
                    selectedTab = .review
                }
                if args.contains("-FLAREMO_OPEN_SETTINGS") {
                    selectedTab = .settings
                }
            }
        #endif
    }

    // MARK: - iOS 三标签主壳

    #if os(iOS)
        private var iosTabShell: some View {
            TabView(selection: $selectedTab) {
                recordsTab
                    .tabItem {
                        Label("记录", systemImage: "square.stack")
                    }
                    .tag(PhoneTab.records)

                reviewTab
                    .tabItem {
                        Label("回顾", systemImage: "calendar")
                    }
                    .tag(PhoneTab.review)

                settingsTab
                    .tabItem {
                        Label("设置", systemImage: "gearshape")
                    }
                    .tag(PhoneTab.settings)
            }
            .tint(FMTone.ink.color)
            .sheet(isPresented: $searchPresented) {
                NavigationStack {
                    FMSearchSheet(model: model) { memo in
                        searchPresented = false
                        openMemoInTimeline(memo.id)
                    }
                    .navigationTitle("搜索")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button {
                                searchPresented = false
                            } label: {
                                Text("完成")
                                    .foregroundStyle(FMTone.ink.color)
                                    .frame(minWidth: FMTone.Metrics.minTouchTarget, minHeight: FMTone.Metrics.minTouchTarget)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .preferredColorScheme(model.appearance.colorScheme)
            }
            .sheet(isPresented: $connectPresented) {
                FMConnectInstanceSheet(sync: model.sync)
                    .preferredColorScheme(model.appearance.colorScheme)
            }
            .fullScreenCover(isPresented: $composePresented) {
                FMComposeSheet(
                    text: $composerText,
                    title: "新建记录",
                    submitTitle: "保存记录",
                    availableTags: model.tags,
                    onCancel: {
                        composePresented = false
                    },
                    onSend: {
                        if model.createMemo(content: composerText) {
                            FMHaptics.success()
                            composerText = ""
                            composePresented = false
                        }
                    }
                )
                .preferredColorScheme(model.appearance.colorScheme)
            }
            .fullScreenCover(
                isPresented: Binding(
                    get: { editingMemoID != nil },
                    set: { if !$0 { editingMemoID = nil } }
                )
            ) {
                FMComposeSheet(
                    text: $editingDraft,
                    title: "编辑记录",
                    submitTitle: "保存变更",
                    availableTags: model.tags,
                    originalText: editingOriginal,
                    onCancel: {
                        editingMemoID = nil
                    },
                    onSend: {
                        if let id = editingMemoID, model.updateMemo(id, content: editingDraft) {
                            FMHaptics.success()
                            editingMemoID = nil
                            model.showToast("已保存变更")
                        }
                    }
                )
                .preferredColorScheme(model.appearance.colorScheme)
            }
        }

        // MARK: Tab 1 · 记录时间线

        private var recordsTab: some View {
            NavigationStack(path: $timelinePath) {
                VStack(spacing: 0) {
                    timelineHeader
                    if !model.tags.isEmpty {
                        tagFilterRail
                    }
                    timelineScroll
                        .clipped()
                    FMQuickComposerBar(
                        onExpand: { currentDraft in
                            if !currentDraft.isEmpty {
                                composerText = currentDraft
                            }
                            composePresented = true
                        },
                        onSubmit: { content in
                            guard model.createMemo(content: content) else { return false }
                            FMHaptics.success()
                            return true
                        }
                    )
                }
                .background(FMTone.canvas.color.ignoresSafeArea())
                .navigationDestination(for: String.self) { memoID in
                    memoDetailDestination(for: memoID, path: $timelinePath)
                }
                .toolbar(.hidden, for: .navigationBar)
            }
        }

        private var timelineHeader: some View {
            HStack(spacing: 10) {
                FMBrandMark(size: 22)

                Text(headerTitle)
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(FMTone.ink.color)
                    .lineLimit(1)

                if model.sync.state == .syncing {
                    ProgressView()
                        .controlSize(.small)
                        .accessibilityLabel("正在同步")
                } else if model.stats.recordCount > 0 {
                    Text("\(model.stats.recordCount)")
                        .font(.system(size: 12, weight: .medium).monospacedDigit())
                        .foregroundStyle(FMTone.inkMuted.color)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background {
                            Capsule(style: .continuous)
                                .fill(FMTone.subtle.color)
                        }
                        .accessibilityLabel("共 \(model.stats.recordCount) 条记录")
                }

                Spacer(minLength: 0)

                Button {
                    searchPresented = true
                } label: {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 17, weight: .medium))
                        .foregroundStyle(FMTone.ink.color)
                        .frame(
                            width: FMTone.Metrics.minTouchTarget,
                            height: FMTone.Metrics.minTouchTarget
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("搜索记录")
            }
            .padding(.leading, 16)
            .padding(.trailing, 8)
            .frame(minHeight: 50)
        }

        private var headerTitle: String {
            if model.sync.instances.count > 1, let active = model.sync.activeInstance {
                return active.displayTitle
            }
            return "记录"
        }

        private var tagFilterRail: some View {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    tagFilterChip(title: "全部", isSelected: model.selectedTag == nil) {
                        model.selectedTag = nil
                    }
                    ForEach(model.tags, id: \.self) { tag in
                        tagFilterChip(title: "#\(tag)", isSelected: model.selectedTag == tag) {
                            model.selectedTag = (model.selectedTag == tag) ? nil : tag
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 4)
            }
        }

        private func tagFilterChip(title: String, isSelected: Bool, action: @escaping () -> Void) -> some View {
            Button(action: action) {
                Text(title)
                    .font(.system(size: 13, weight: isSelected ? .semibold : .regular))
                    .foregroundStyle(isSelected ? FMTone.inkOnPrimary.color : FMTone.inkSecondary.color)
                    .padding(.horizontal, 12)
                    .frame(height: 32)
                    .background {
                        Capsule(style: .continuous)
                            .fill(isSelected ? FMTone.primary.color : FMTone.subtle.color)
                    }
                    .frame(minHeight: FMTone.Metrics.minTouchTarget)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(isSelected ? [.isSelected] : [])
        }

        private var timelineScroll: some View {
            let groups = model.dayGroupedMemos()
            return ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if let failure = model.openFailure {
                        inlineErrorBanner(message: failure) {
                            model.refresh()
                        }
                    }

                    if groups.isEmpty {
                        emptyTimelineState
                    } else {
                        ForEach(groups) { group in
                            VStack(alignment: .leading, spacing: 10) {
                                HStack(spacing: 6) {
                                    Text(group.title)
                                        .font(.system(size: 12, weight: .medium))
                                        .foregroundStyle(FMTone.inkMuted.color)
                                    Text("\(group.memos.count)")
                                        .font(.system(size: 12).monospacedDigit())
                                        .foregroundStyle(FMTone.inkFaint.color)
                                    Spacer(minLength: 0)
                                }
                                .padding(.horizontal, 4)

                                ForEach(group.memos) { memo in
                                    FMPhoneMemoCard(
                                        memo: memo,
                                        onOpen: { openMemoInTimeline(memo.id) },
                                        onEdit: { beginEditing(memo) },
                                        onTogglePin: {
                                            FMHaptics.impact(.light)
                                            model.setPinned(memo.id, pinned: !memo.isPinned)
                                        },
                                        onArchive: {
                                            FMHaptics.impact(.medium)
                                            model.archiveMemo(memo.id)
                                        },
                                        onDelete: {
                                            FMHaptics.impact(.medium)
                                            model.deleteMemoWithUndo(memo.id)
                                        },
                                        onCopy: { copyMemo(memo.content) },
                                        onTagTap: { tag in
                                            model.selectedTag = (model.selectedTag == tag) ? nil : tag
                                        },
                                        onToggleTodo: { todoIndex in
                                            FMHaptics.selection()
                                            _ = model.toggleTodo(in: memo.id, index: todoIndex)
                                        }
                                    )
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 84)
            }
            .frame(maxHeight: .infinity)
            .scrollDismissesKeyboard(.interactively)
            .refreshable {
                if model.sync.activeInstance != nil {
                    await model.sync.syncNow()
                }
                model.refresh()
            }
        }

        private var emptyTimelineState: some View {
            VStack(spacing: 12) {
                Image(systemName: "square.and.pencil")
                    .font(.system(size: 24, weight: .regular))
                    .foregroundStyle(FMTone.inkMuted.color)
                    .accessibilityHidden(true)

                if let tag = model.selectedTag {
                    Text("标签「#\(tag)」下还没有记录")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(FMTone.ink.color)

                    Button("查看全部记录") {
                        model.selectedTag = nil
                    }
                    .buttonStyle(FMToneSecondaryButtonStyle(compact: true))
                } else {
                    Text("还没有记录")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(FMTone.ink.color)

                    HStack(spacing: 10) {
                        Button("新建记录") {
                            composePresented = true
                        }
                        .buttonStyle(FMTonePrimaryButtonStyle(compact: true))

                        if model.sync.activeInstance == nil {
                            Button("连接实例") {
                                connectPresented = true
                            }
                            .buttonStyle(FMToneSecondaryButtonStyle(compact: true))
                        }
                    }
                    .padding(.top, 6)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 56)
            .padding(.horizontal, 24)
        }

        private func inlineErrorBanner(message: String, onRetry: @escaping () -> Void) -> some View {
            HStack(spacing: 10) {
                Image(systemName: "exclamationmark.triangle")
                    .font(.system(size: 15))
                    .foregroundStyle(FMTone.danger.color)
                Text(message)
                    .font(.system(size: 13))
                    .foregroundStyle(FMTone.ink.color)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button("重试", action: onRetry)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(FMTone.ink.color)
                    .frame(minHeight: FMTone.Metrics.minTouchTarget)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                    .fill(FMTone.surface.color)
                    .overlay {
                        RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                            .strokeBorder(FMTone.danger.color.opacity(0.45), lineWidth: 1)
                    }
            }
        }

        // MARK: Tab 2 · 今日回顾

        private var reviewTab: some View {
            NavigationStack(path: $reviewPath) {
                FMPhoneReviewView(
                    model: model,
                    onWriteNew: {
                        selectedTab = .records
                        composePresented = true
                    },
                    onOpenDetail: { memoID in
                        model.openDetail(memoID: memoID)
                        reviewPath.append(memoID)
                    }
                )
                .navigationTitle("回顾")
                .navigationBarTitleDisplayMode(.inline)
                .navigationDestination(for: String.self) { memoID in
                    memoDetailDestination(for: memoID, path: $reviewPath)
                }
            }
        }

        // MARK: Tab 3 · 设置

        private var settingsTab: some View {
            NavigationStack {
                FMPhoneSettingsView(model: model)
            }
        }

        // MARK: 详情目标页

        @ViewBuilder
        private func memoDetailDestination(for memoID: String, path: Binding<[String]>) -> some View {
            if let memo = model.openMemo, memo.id == memoID {
                FMMemoDetailView(
                    memo: memo,
                    comments: model.openMemoComments,
                    onClose: {
                        model.closeDetail()
                        if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                    },
                    onTogglePin: { model.setPinned(memo.id, pinned: !memo.isPinned) },
                    onDelete: {
                        model.deleteMemoWithUndo(memo.id)
                        model.closeDetail()
                        if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                    },
                    onAddComment: { _ = model.addComment($0, to: memo.id) },
                    onTagClick: { tag in
                        model.closeDetail()
                        path.wrappedValue.removeAll()
                        selectedTab = .records
                        model.selectedTag = tag
                    },
                    showInlineHeader: false,
                    onEdit: { beginEditing(memo) },
                    onArchive: {
                        model.archiveMemo(memo.id)
                        model.closeDetail()
                        if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                    },
                    onCopy: { copyMemo(memo.content) },
                    onToggleTodo: { todoIndex in
                        FMHaptics.selection()
                        _ = model.toggleTodo(in: memo.id, index: todoIndex)
                    }
                )
                .padding(.horizontal, 16)
                .background(FMTone.canvas.color.ignoresSafeArea())
                .navigationTitle("记录详情")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar(.hidden, for: .tabBar)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        HStack(spacing: 4) {
                            Button {
                                beginEditing(memo)
                            } label: {
                                Image(systemName: "pencil")
                                    .font(.system(size: 16, weight: .medium))
                                    .foregroundStyle(FMTone.ink.color)
                                    .frame(
                                        width: FMTone.Metrics.minTouchTarget,
                                        height: FMTone.Metrics.minTouchTarget
                                    )
                            }
                            .accessibilityLabel("编辑记录")

                            Menu {
                                Button {
                                    FMHaptics.impact(.light)
                                    model.setPinned(memo.id, pinned: !memo.isPinned)
                                } label: {
                                    Label(
                                        memo.isPinned ? "取消置顶" : "置顶记录",
                                        systemImage: memo.isPinned ? "pin.slash" : "pin"
                                    )
                                }
                                Button {
                                    copyMemo(memo.content)
                                } label: {
                                    Label("复制正文", systemImage: "doc.on.doc")
                                }
                                Button {
                                    FMHaptics.impact(.medium)
                                    model.archiveMemo(memo.id)
                                    model.closeDetail()
                                    if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                                } label: {
                                    Label("归档记录", systemImage: "archivebox")
                                }
                                Button(role: .destructive) {
                                    FMHaptics.impact(.medium)
                                    model.deleteMemoWithUndo(memo.id)
                                    model.closeDetail()
                                    if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                                } label: {
                                    Label("移入回收站", systemImage: "trash")
                                }
                            } label: {
                                Image(systemName: "ellipsis.circle")
                                    .font(.system(size: 17, weight: .medium))
                                    .foregroundStyle(FMTone.ink.color)
                                    .frame(
                                        width: FMTone.Metrics.minTouchTarget,
                                        height: FMTone.Metrics.minTouchTarget
                                    )
                            }
                            .accessibilityLabel("更多操作")
                        }
                    }
                }
            } else {
                VStack(spacing: 12) {
                    Text("记录不存在或已被删除")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(FMTone.inkMuted.color)
                    Button("返回") {
                        if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                    }
                    .buttonStyle(FMToneSecondaryButtonStyle(compact: true))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(FMTone.canvas.color.ignoresSafeArea())
                .task(id: memoID) { model.openDetail(memoID: memoID) }
            }
        }

        private func openMemoInTimeline(_ memoID: String) {
            model.openDetail(memoID: memoID)
            timelinePath.append(memoID)
        }

        private func beginEditing(_ memo: MemoPresentation) {
            editingOriginal = memo.content
            editingDraft = memo.content
            editingMemoID = memo.id
        }

        private func copyMemo(_ text: String) {
            UIPasteboard.general.string = text
            model.showToast("已复制记录")
        }
    #endif

    // MARK: - macOS 编译兜底（macOS 实际入口是 FMWorkspaceRoot）

    #if !os(iOS)
        private var macFallbackShell: some View {
            VStack(spacing: 0) {
                ScrollView {
                    FMMemoTimeline(memos: model.memos)
                        .padding(16)
                }
            }
            .background(FMTone.canvas.color)
        }
    #endif

    // MARK: - 非阻塞 Undo 提示条（Tone UI P1-10：浅色纯墨浮条，暗色抬升深表面 + 1px 顶高光）

    private func toastOverlay(_ toast: FMToastBanner) -> some View {
        let isDark = colorScheme == .dark
        let backgroundColor = isDark ? FMTone.elevated.color : FMTone.primary.color
        let messageColor = isDark ? FMTone.ink.color : FMTone.inkOnPrimary.color
        let undoTextColor = isDark ? FMTone.ink.color : FMTone.inkOnPrimary.color
        let undoBgColor = isDark ? FMTone.subtle.color : FMTone.inkOnPrimary.color.opacity(0.16)

        return HStack(spacing: 12) {
            Text(toast.message)
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(messageColor)
                .lineLimit(2)

            Spacer(minLength: 0)

            if let undoTitle = toast.undoTitle, let onUndo = toast.onUndo {
                Button {
                    #if os(iOS)
                        FMHaptics.selection()
                    #endif
                    model.dismissToast()
                    onUndo()
                } label: {
                    Text(undoTitle)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(undoTextColor)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 34)
                        .background {
                            RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                .fill(undoBgColor)
                                .overlay {
                                    if isDark {
                                        RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                            .strokeBorder(FMTone.borderControl.color, lineWidth: 1)
                                    }
                                }
                        }
                        .frame(minHeight: FMTone.Metrics.minTouchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.leading, 16)
        .padding(.trailing, toast.undoTitle == nil ? 16 : 6)
        .frame(minHeight: 48)
        .background {
            RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                .fill(backgroundColor)
                .overlay {
                    if isDark {
                        RoundedRectangle(cornerRadius: FMTone.Radius.md, style: .continuous)
                            .strokeBorder(FMTone.border.color, lineWidth: 1)
                    }
                }
                .overlay(alignment: .top) {
                    if isDark {
                        Rectangle()
                            .fill(FMTone.specularTop.color)
                            .frame(height: 1)
                            .padding(.horizontal, FMTone.Radius.md * 0.65)
                            .allowsHitTesting(false)
                    }
                }
        }
        .fmShadow(FMShadow.md)
        .accessibilityElement(children: .contain)
    }
}

#if os(iOS)
    /// 隔离吸底速记输入条的状态：打字只重绘输入条本身，不再触发整个时间线 `FMPhoneRoot` / `dayGroupedMemos` / Markdown 重排。
    private struct FMQuickComposerBar: View {
        @State private var draft = ""
        @FocusState private var isFocused: Bool

        let onExpand: (String) -> Void
        let onSubmit: (String) -> Bool

        private var hasContent: Bool {
            !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }

        var body: some View {
            VStack(spacing: 0) {
                Rectangle()
                    .fill(FMTone.border.color)
                    .frame(height: 1)

                HStack(alignment: .bottom, spacing: 6) {
                    Button {
                        let handedOff = draft
                        draft = ""
                        isFocused = false
                        onExpand(handedOff)
                    } label: {
                        Image(systemName: "square.and.pencil")
                            .font(.system(size: 17, weight: .medium))
                            .foregroundStyle(FMTone.inkMuted.color)
                            .frame(
                                width: FMTone.Metrics.minTouchTarget,
                                height: FMTone.Metrics.minTouchTarget
                            )
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("展开全屏编辑")

                    TextField(
                        "",
                        text: $draft,
                        prompt: Text("记点什么…").foregroundStyle(FMTone.inkFaint.color),
                        axis: .vertical
                    )
                    .font(.system(size: FMTone.Metrics.mobileInputFontSize))
                    .foregroundStyle(FMTone.ink.color)
                    .lineLimit(1...4)
                    .textFieldStyle(.plain)
                    .focused($isFocused)
                    .padding(.vertical, 10)
                    .accessibilityLabel("快速记录输入框")

                    Button {
                        if onSubmit(draft) {
                            draft = ""
                        }
                    } label: {
                        Image(systemName: "arrow.up")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(hasContent ? FMTone.inkOnPrimary.color : FMTone.inkFaint.color)
                            .frame(width: 34, height: 34)
                            .background {
                                Circle().fill(hasContent ? FMTone.primary.color : FMTone.subtle.color)
                            }
                            .frame(
                                width: FMTone.Metrics.minTouchTarget,
                                height: FMTone.Metrics.minTouchTarget
                            )
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(!hasContent)
                    .accessibilityLabel("保存记录")
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
            }
            .fmToneOverlaySurface()
        }
    }
#endif
