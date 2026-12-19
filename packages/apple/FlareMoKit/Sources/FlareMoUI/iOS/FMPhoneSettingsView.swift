#if os(iOS)
    import FlareMoCore
    import FlareMoDesign
    import SwiftUI
    import UIKit

    /// iOS 设置屏：实例管理与多实例切换、外观明暗、同步状态、归档/回收站入口与版本信息。
    ///
    /// 零横向溢出、零卡片套娃、所有行 >= 44pt、所有数字 tabular-nums、破坏性移除配确认对话。
    public struct FMPhoneSettingsView: View {
        private let model: FMAppModel
        @State private var connectSheetPresented = false
        @State private var instanceToRemove: StoredCredentials?
        @State private var instanceToRename: StoredCredentials?
        @State private var renameDraft = ""

        public init(model: FMAppModel) {
            self.model = model
        }

        public var body: some View {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    section(title: "实例与同步") {
                        instanceSection
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("外观")
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(FMTone.inkMuted.color)
                            .padding(.horizontal, 4)

                        appearanceSection
                    }

                    section(title: "记录库") {
                        librarySection
                    }

                    section(title: "关于") {
                        aboutSection
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 40)
            }
            .background(FMTone.canvas.color.ignoresSafeArea())
            .navigationTitle("设置")
            .navigationBarTitleDisplayMode(.large)
            .sheet(isPresented: $connectSheetPresented) {
                FMConnectInstanceSheet(sync: model.sync)
                    .preferredColorScheme(model.appearance.colorScheme)
            }
            .confirmationDialog(
                "移除实例？",
                isPresented: Binding(
                    get: { instanceToRemove != nil },
                    set: { if !$0 { instanceToRemove = nil } }
                ),
                titleVisibility: .visible
            ) {
                Button("移除实例", role: .destructive) {
                    if let target = instanceToRemove {
                        instanceToRemove = nil
                        _Concurrency.Task {
                            await model.sync.removeInstance(id: target.id)
                            model.showToast("已移除实例")
                        }
                    }
                }
                Button("取消", role: .cancel) {
                    instanceToRemove = nil
                }
            } message: {
                if let target = instanceToRemove {
                    Text("将清除本机保存的「\(target.displayTitle)」登录凭证，云端记录不会被删除。")
                }
            }
            .alert("重命名实例", isPresented: Binding(
                get: { instanceToRename != nil },
                set: { if !$0 { instanceToRename = nil } }
            )) {
                TextField("实例名称", text: $renameDraft)
                Button("保存") {
                    if let target = instanceToRename {
                        let draft = renameDraft
                        instanceToRename = nil
                        _Concurrency.Task {
                            await model.sync.renameInstance(id: target.id, alias: draft)
                        }
                    }
                }
                Button("取消", role: .cancel) {
                    instanceToRename = nil
                }
            }
        }

        // MARK: 通用分组外壳（单层纸面 + 1px 发丝线，无嵌套卡片）

        private func section<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
            VStack(alignment: .leading, spacing: 8) {
                Text(title)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(FMTone.inkMuted.color)
                    .padding(.horizontal, 4)

                VStack(spacing: 0) {
                    content()
                }
                .fmToneCard(cornerRadius: FMTone.Radius.lg)
            }
        }

        private var hairline: some View {
            Rectangle()
                .fill(FMTone.border.color)
                .frame(height: 1)
                .padding(.leading, 16)
        }

        // MARK: 实例与同步

        @ViewBuilder
        private var instanceSection: some View {
            if model.sync.instances.isEmpty {
                VStack(alignment: .leading, spacing: 14) {
                    Text("仅保存在本机")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(FMTone.ink.color)

                    Button {
                        connectSheetPresented = true
                    } label: {
                        Text("连接实例")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(FMTonePrimaryButtonStyle())
                }
                .padding(16)
            } else {
                ForEach(Array(model.sync.instances.enumerated()), id: \.element.id) { index, instance in
                    if index > 0 { hairline }
                    instanceRow(instance)
                }

                hairline
                syncStatusRow

                if case let .failed(message) = model.sync.state {
                    hairline
                    HStack(alignment: .center, spacing: 10) {
                        Image(systemName: "exclamationmark.triangle")
                            .font(.system(size: 14))
                            .foregroundStyle(FMTone.dangerInk.color)
                        Text(message)
                            .font(.system(size: 13))
                            .foregroundStyle(FMTone.dangerInk.color)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Button("重试") {
                            _Concurrency.Task { await model.sync.syncNow() }
                        }
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(FMTone.ink.color)
                        .frame(minWidth: FMTone.Metrics.minTouchTarget, minHeight: FMTone.Metrics.minTouchTarget)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(FMTone.dangerSoft.color)
                }

                hairline

                HStack(spacing: 0) {
                    Button {
                        _Concurrency.Task { await model.sync.syncNow() }
                    } label: {
                        HStack(spacing: 6) {
                            if model.sync.state == .syncing {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "arrow.triangle.2.circlepath")
                                    .font(.system(size: 14, weight: .medium))
                            }
                            Text(model.sync.state == .syncing ? "正在同步…" : "立即同步")
                                .font(.system(size: 15, weight: .medium))
                        }
                        .foregroundStyle(FMTone.ink.color)
                        .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget + 4)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(model.sync.state == .syncing)

                    Rectangle()
                        .fill(FMTone.border.color)
                        .frame(width: 1, height: 22)

                    Button {
                        connectSheetPresented = true
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "plus")
                                .font(.system(size: 14, weight: .medium))
                            Text("添加实例")
                                .font(.system(size: 15, weight: .medium))
                        }
                        .foregroundStyle(FMTone.ink.color)
                        .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget + 4)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }

        private func instanceRow(_ instance: StoredCredentials) -> some View {
            let isActive = model.sync.activeInstance?.id == instance.id
            return HStack(spacing: 12) {
                Button {
                    guard !isActive else { return }
                    _Concurrency.Task { await model.sync.switchInstance(id: instance.id) }
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: isActive ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 17))
                            .foregroundStyle(isActive ? FMTone.ink.color : FMTone.inkFaint.color)
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(instance.displayTitle)
                                    .font(.system(size: 15, weight: isActive ? .semibold : .regular))
                                    .foregroundStyle(FMTone.ink.color)
                                    .lineLimit(1)
                                Text(instance.authMode == .pat ? "PAT" : "配对码")
                                    .font(.system(size: 12, weight: .medium))
                                    .foregroundStyle(FMTone.inkMuted.color)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 1)
                                    .background {
                                        RoundedRectangle(cornerRadius: FMTone.Radius.sm, style: .continuous)
                                            .fill(FMTone.subtle.color)
                                    }
                            }
                            Text(instance.baseURL.absoluteString)
                                .font(.system(size: 12))
                                .foregroundStyle(FMTone.inkMuted.color)
                                .lineLimit(1)
                                .truncationMode(.middle)
                        }

                        Spacer(minLength: 0)
                    }
                    .frame(minHeight: FMTone.Metrics.minTouchTarget + 8)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(instance.displayTitle)，\(isActive ? "当前实例" : "点击切换")")

                Menu {
                    if !isActive {
                        Button("切换到此实例") {
                            _Concurrency.Task { await model.sync.switchInstance(id: instance.id) }
                        }
                    }
                    Button("重命名实例") {
                        renameDraft = instance.alias ?? ""
                        instanceToRename = instance
                    }
                    Button("移除实例", role: .destructive) {
                        instanceToRemove = instance
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(FMTone.inkMuted.color)
                        .frame(width: FMTone.Metrics.minTouchTarget, height: FMTone.Metrics.minTouchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("管理实例 \(instance.displayTitle)")
            }
            .padding(.leading, 16)
            .padding(.trailing, 6)
            .padding(.vertical, 4)
        }

        private var syncStatusRow: some View {
            HStack(spacing: 12) {
                Text("上次同步")
                    .font(.system(size: 15))
                    .foregroundStyle(FMTone.ink.color)

                Spacer(minLength: 8)

                VStack(alignment: .trailing, spacing: 2) {
                    Text(model.sync.lastSyncedAt.map(FMDateLabel.string) ?? "尚未同步")
                        .font(.system(size: 13).monospacedDigit())
                        .foregroundStyle(FMTone.inkMuted.color)
                    if model.pendingOutboxCount > 0 {
                        Text("\(model.pendingOutboxCount) 条待上传")
                            .font(.system(size: 12).monospacedDigit())
                            .foregroundStyle(FMTone.accent.color)
                    } else if let summary = model.sync.lastSummary {
                        Text(summary)
                            .font(.system(size: 12).monospacedDigit())
                            .foregroundStyle(FMTone.inkMuted.color)
                    }
                }
            }
            .padding(.horizontal, 16)
            .frame(minHeight: FMTone.Metrics.minTouchTarget + 6)
        }

        // MARK: 外观（暗色选中项用微抬升 #222220 + 1px 顶高光，绝不与 Pure Ink 主 CTA 抢焦点）

        private var appearanceSection: some View {
            HStack(spacing: 6) {
                ForEach(FMAppearancePreference.allCases) { option in
                    let selected = model.appearance == option
                    Button {
                        model.appearance = option
                    } label: {
                        Text(option.title)
                            .font(.system(size: 14, weight: selected ? .semibold : .regular))
                            .foregroundStyle(selected ? FMTone.ink.color : FMTone.inkMuted.color)
                            .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget)
                            .modifier(AppearanceSegmentHighlight(isSelected: selected))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? [.isSelected] : [])
                }
            }
            .padding(6)
            .background {
                RoundedRectangle(cornerRadius: FMTone.Radius.lg, style: .continuous)
                    .fill(FMTone.subtle.color)
            }
        }

        // MARK: 记录库（归档 / 回收站）

        private var librarySection: some View {
            Group {
                NavigationLink {
                    FMPhoneScopeListView(model: model, scope: .archive)
                } label: {
                    libraryRow(title: "已归档", count: model.archivedCount, systemImage: "archivebox")
                }
                .buttonStyle(.plain)

                hairline

                NavigationLink {
                    FMPhoneScopeListView(model: model, scope: .trash)
                } label: {
                    libraryRow(title: "回收站", count: model.trashedCount, systemImage: "trash")
                }
                .buttonStyle(.plain)
            }
        }

        private func libraryRow(title: String, count: Int, systemImage: String) -> some View {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .font(.system(size: 15))
                    .foregroundStyle(FMTone.inkMuted.color)
                    .frame(width: 22)
                Text(title)
                    .font(.system(size: 15))
                    .foregroundStyle(FMTone.ink.color)
                Spacer()
                Text("\(count)")
                    .font(.system(size: 14).monospacedDigit())
                    .foregroundStyle(FMTone.inkMuted.color)
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(FMTone.inkFaint.color)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: FMTone.Metrics.minTouchTarget + 4)
            .contentShape(Rectangle())
        }

        // MARK: 关于

        private var aboutSection: some View {
            Group {
                infoRow(title: "版本", value: FMAppInfo.version)
                if let serverVersion = model.sync.instanceVersion {
                    hairline
                    infoRow(title: "服务端版本", value: serverVersion)
                }
            }
        }

        private func infoRow(title: String, value: String) -> some View {
            HStack {
                Text(title)
                    .font(.system(size: 15))
                    .foregroundStyle(FMTone.ink.color)
                Spacer()
                Text(value)
                    .font(.system(size: 14).monospacedDigit())
                    .foregroundStyle(FMTone.inkMuted.color)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: FMTone.Metrics.minTouchTarget + 4)
        }
    }

    private struct AppearanceSegmentHighlight: ViewModifier {
        let isSelected: Bool

        @ViewBuilder
        func body(content: Content) -> some View {
            if isSelected {
                content.fmToneSelectedSegment(cornerRadius: FMTone.Radius.md)
            } else {
                content
            }
        }
    }

    /// 归档与回收站二级页面（独立数据源不污染全局 `model.activeScope`，支持查看正文、一键恢复、单条彻底删除与清空回收站）。
    public struct FMPhoneScopeListView: View {
        private let model: FMAppModel
        private let scope: MemoListScope

        @State private var items: [MemoPresentation] = []
        @State private var inspectedMemo: MemoPresentation?
        @State private var memoToHardDelete: MemoPresentation?
        @State private var emptyTrashConfirmPresented = false

        public init(model: FMAppModel, scope: MemoListScope) {
            self.model = model
            self.scope = scope
        }

        public var body: some View {
            ScrollView {
                if items.isEmpty {
                    VStack(spacing: 10) {
                        Image(systemName: scope == .archive ? "archivebox" : "trash")
                            .font(.system(size: 24))
                            .foregroundStyle(FMTone.inkMuted.color)
                        Text(scope == .archive ? "没有已归档的记录" : "回收站为空")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(FMTone.ink.color)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 64)
                } else {
                    LazyVStack(spacing: 12) {
                        ForEach(items) { memo in
                            FMPhoneMemoCard(
                                memo: memo,
                                isArchivedOrTrashed: true,
                                onOpen: { inspectedMemo = memo },
                                onRestore: {
                                    model.restoreMemo(memo.id)
                                    reload()
                                },
                                onHardDelete: scope == .trash ? { memoToHardDelete = memo } : nil,
                                onCopy: {
                                    UIPasteboard.general.string = memo.content
                                    model.showToast("已复制记录")
                                }
                            )
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                }
            }
            .background(FMTone.canvas.color.ignoresSafeArea())
            .navigationTitle(scope == .archive ? "已归档" : "回收站")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(.hidden, for: .tabBar)
            .toolbar {
                if scope == .trash && !items.isEmpty {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button {
                            emptyTrashConfirmPresented = true
                        } label: {
                            Text("清空")
                                .font(.system(size: 15, weight: .medium))
                                .foregroundStyle(FMTone.dangerInk.color)
                                .frame(minWidth: FMTone.Metrics.minTouchTarget, minHeight: FMTone.Metrics.minTouchTarget)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .onAppear { reload() }
            .onChange(of: model.archivedCount) { _, _ in reload() }
            .onChange(of: model.trashedCount) { _, _ in reload() }
            .sheet(item: $inspectedMemo) { memo in
                NavigationStack {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            Text(MemoTimeLabel.string(for: memo.createdAt))
                                .font(.system(size: 13).monospacedDigit())
                                .foregroundStyle(FMTone.inkMuted.color)

                            FMBlockView(markdown: memo.content, textColor: FMTone.ink.color)
                                .frame(maxWidth: .infinity, alignment: .leading)

                            VStack(spacing: 10) {
                                Button {
                                    model.restoreMemo(memo.id)
                                    inspectedMemo = nil
                                    reload()
                                } label: {
                                    Text("恢复到时间线")
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(FMTonePrimaryButtonStyle())

                                Button {
                                    UIPasteboard.general.string = memo.content
                                    model.showToast("已复制记录")
                                } label: {
                                    Text("复制正文")
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(FMToneSecondaryButtonStyle())

                                if scope == .trash {
                                    Button(role: .destructive) {
                                        inspectedMemo = nil
                                        memoToHardDelete = memo
                                    } label: {
                                        Text("彻底删除")
                                            .font(.system(size: 15, weight: .medium))
                                            .foregroundStyle(FMTone.dangerInk.color)
                                            .frame(maxWidth: .infinity, minHeight: FMTone.Metrics.minTouchTarget)
                                            .contentShape(Rectangle())
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            .padding(.top, 8)
                        }
                        .padding(20)
                    }
                    .background(FMTone.canvas.color.ignoresSafeArea())
                    .navigationTitle(scope == .archive ? "已归档记录" : "回收站记录")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button {
                                inspectedMemo = nil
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
            .confirmationDialog(
                "彻底删除这条记录？",
                isPresented: Binding(
                    get: { memoToHardDelete != nil },
                    set: { if !$0 { memoToHardDelete = nil } }
                ),
                titleVisibility: .visible
            ) {
                Button("彻底删除", role: .destructive) {
                    if let target = memoToHardDelete {
                        memoToHardDelete = nil
                        model.hardDeleteMemo(target.id)
                        reload()
                    }
                }
                Button("取消", role: .cancel) { memoToHardDelete = nil }
            } message: {
                Text("彻底删除后无法恢复。")
            }
            .confirmationDialog(
                "清空回收站？",
                isPresented: $emptyTrashConfirmPresented,
                titleVisibility: .visible
            ) {
                Button("清空全部 \(items.count) 条记录", role: .destructive) {
                    model.emptyTrash()
                    reload()
                }
                Button("取消", role: .cancel) {}
            } message: {
                Text("回收站中的记录将被永久删除且无法恢复。")
            }
        }

        private func reload() {
            items = model.fetchMemos(scope: scope)
        }
    }
#endif
