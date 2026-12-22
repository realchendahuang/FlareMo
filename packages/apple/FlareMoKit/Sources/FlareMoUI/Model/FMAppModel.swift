import FlareMoCore
import FlareMoDesign
import Foundation
import GRDB
import Observation

// 注意：`FlareMoCore` 里有个 `struct Task`（服务端 tasks 表），会遮蔽
// `_Concurrency.Task`。这个文件里凡是要起异步任务都必须写 `_Concurrency.Task`。
import SwiftUI

/// 时间线按天分组的数据结构。
public struct FMDayMemoGroup: Identifiable, Hashable, Sendable {
    public let id: String
    public let title: String
    public let isPinnedSection: Bool
    public let memos: [MemoPresentation]

    public init(id: String, title: String, isPinnedSection: Bool = false, memos: [MemoPresentation]) {
        self.id = id
        self.title = title
        self.isPinnedSection = isPinnedSection
        self.memos = memos
    }
}

/// 非阻塞底部提示条（Undo / 复制反馈），遵守 Tone UI P1-10。
public struct FMToastBanner: Identifiable, Sendable {
    public let id: UUID
    public let message: String
    public let undoTitle: String?
    public let onUndo: (@MainActor () -> Void)?

    public init(
        id: UUID = UUID(),
        message: String,
        undoTitle: String? = nil,
        onUndo: (@MainActor () -> Void)? = nil
    ) {
        self.id = id
        self.message = message
        self.undoTitle = undoTitle
        self.onUndo = onUndo
    }
}

/// App 级数据模型：本地库 → 界面。
///
/// 这一层是 §7.7 那条原则的唯一实现点：**本地 SQLite 是事实源，UI 只是它的响应式视图**。
/// 打开即读本地库，写就是写本地库，同步由 `FMSyncCoordinator` 负责搬运。
@MainActor
@Observable
public final class FMAppModel {
    /// 时间线当前展示的记录（已映射成展示模型）。
    public private(set) var memos: [MemoPresentation] = []
    /// 侧栏 / 顶部统计。
    public private(set) var stats: FMSidebarStats = .placeholder
    /// 归档与回收站条数（用于设置/视图切换展示）。
    public private(set) var archivedCount = 0
    public private(set) var trashedCount = 0
    /// 全部标签（按出现次数排序）。
    public private(set) var tags: [String] = []
    /// 待上送的操作数（离线时也会涨，用来在界面上表达「待同步」）。
    public private(set) var pendingOutboxCount = 0
    /// 当前列表范围（时间线 / 归档 / 回收站）。
    public var activeScope: MemoListScope = .timeline {
        didSet {
            if activeScope != oldValue {
                selectedTag = nil
                restartListObservation()
                refresh()
            }
        }
    }
    /// 当前激活的标签筛选（nil 表示全部）。
    public var selectedTag: String? = nil
    /// 外观偏好（持久化到 UserDefaults，驱动明暗双模即时切换）。
    public var appearance: FMAppearancePreference {
        didSet {
            if appearance != oldValue {
                userDefaults.set(appearance.rawValue, forKey: Self.appearanceStorageKey)
            }
        }
    }
    /// 搜索关键词（空串表示没在搜索）。
    public var searchQuery: String = "" {
        didSet { if searchQuery != oldValue { runSearch() } }
    }
    /// 搜索结果。为空且 `searchQuery` 非空时表示「没有匹配的记录」。
    public private(set) var searchResults: [MemoPresentation] = []
    /// 当前详情页展示的记录（nil 表示没打开详情）。
    public private(set) var openMemo: MemoPresentation?
    /// 详情页的评论（按时间正序）。
    public private(set) var openMemoComments: [MemoPresentation] = []
    /// 菜单命令总线（macOS 菜单栏）。
    public var pendingCommand: FMAppCommand?
    /// 打开或读写本地库失败时的原因。非 nil 时界面展示错误态并提供重试。
    public private(set) var openFailure: String?
    /// 非阻塞底部提示条（Undo / 已复制）。
    public private(set) var toast: FMToastBanner?

    // MARK: 今日回顾状态

    public private(set) var reviewItems: [TodayReviewItem] = []
    public private(set) var reviewCursor: Int = 0
    public private(set) var reviewFinished = false
    public private(set) var reviewLoading = false
    public private(set) var reviewError: String?
    public private(set) var reviewSourceIsOnline = false
    private var reviewLoadedDate: String?

    private var database: AppDatabase?
    private var memoStore: MemoStore?
    private let injectedDirectory: URL?
    private let userDefaults: UserDefaults
    private let isPreview: Bool
    /// 当前打开的本地库 slug（供测试与多实例验证观测）。
    public private(set) var currentStorageSlug: String = "default"

    /// 实例连接与同步。界面只读它的状态；它自己管 Keychain 与后台循环。
    public let sync: FMSyncCoordinator
    private var listObservation: AnyDatabaseCancellable?
    private var outboxObservation: AnyDatabaseCancellable?
    private var toastDismissTask: _Concurrency.Task<Void, Never>?

    /// 最近一次 `refresh()` 读到的列表指纹：用于跳过同步写入后的重复 `ValueObservation` 回刷。
    private struct ListFingerprint: Equatable {
        let id: String
        let version: Int
        let updatedAt: String
        let status: MemoStatus
        let pinned: Bool
    }
    private var lastObservedScopeFingerprint: [ListFingerprint]?
    /// 单调递增版本号，用于 O(1) 缓存 `dayGroupedMemos`。
    private var memosRevision: UInt64 = 0
    private struct DayGroupCacheKey: Equatable {
        let revision: UInt64
        let scope: MemoListScope
        let selectedTag: String?
        let dayKey: String
        let language: L10n.SupportedLanguage
    }
    @ObservationIgnored private var cachedDayGroupsKey: DayGroupCacheKey?
    @ObservationIgnored private var cachedDayGroups: [FMDayMemoGroup] = []
    /// 测试与性能观测用：记录完整 `refresh()` 执行次数。
    @ObservationIgnored var refreshCountForTesting = 0

    private static let pageSize = 200
    private static let appearanceStorageKey = "app.flaremo.appearance"
    private static let primaryInstanceIDKey = "app.flaremo.primaryInstanceId"
    private static let reviewReviewedKeyPrefix = "app.flaremo.review.reviewed."
    private static let reviewMutedKeyPrefix = "app.flaremo.review.muted."

    /// 预览、快照测试与 `flaremo-preview --window` 用：不碰磁盘。
    public init(previewMemos: [MemoPresentation], stats: FMSidebarStats, tags: [String]) {
        self.injectedDirectory = nil
        self.userDefaults = .standard
        self.database = nil
        self.memoStore = nil
        self.isPreview = true
        self.appearance = Self.loadAppearance(from: .standard)
        self.memos = previewMemos
        self.stats = stats
        self.tags = tags
        self.sync = FMSyncCoordinator(database: nil)
    }

    /// - Parameter databaseDirectory: 指定本地库目录（测试注入临时目录用）；
    ///   传 nil 用 Application Support 下的默认位置。
    public init(
        databaseDirectory: URL? = nil,
        credentialStore: any TokenStoring = KeychainTokenStore(),
        userDefaults: UserDefaults = .standard
    ) {
        self.injectedDirectory = databaseDirectory
        self.userDefaults = userDefaults
        self.isPreview = false
        self.appearance = Self.loadAppearance(from: userDefaults)
        let syncCoordinator = FMSyncCoordinator(database: nil, credentialStore: credentialStore)
        self.sync = syncCoordinator

        openDatabase(forSlug: "default")
        syncCoordinator.onActiveInstanceChanged = { [weak self] active in
            guard let self else { return }
            let targetSlug = self.resolvedStorageSlug(for: active)
            if targetSlug != self.currentStorageSlug {
                self.openDatabase(forSlug: targetSlug)
            }
            await self.sync.rebindDatabase(self.database)
            self.reviewLoadedDate = nil
        }
        _Concurrency.Task { @MainActor [weak self] in
            guard let self else { return }
            await self.sync.rebindDatabase(self.database)
        }
    }

    /// 计算某个实例应当绑定的本地 SQLite 目录 slug：
    /// 首个已连实例永久绑定 `"default"`（确保离线先写再连、及后续新增第 2/3 实例时首实例数据永不丢失），
    /// 其余新增实例各自隔离在 `instances/<storageSlug>/`。
    private func resolvedStorageSlug(for active: StoredCredentials?) -> String {
        guard let active else {
            return "default"
        }
        if let primaryID = userDefaults.string(forKey: Self.primaryInstanceIDKey), !primaryID.isEmpty {
            if primaryID == active.id {
                return "default"
            }
            // 若原首实例已被全部移除且当前无任何历史实例留在列表里，仅当新接入首实例为空库时沿用各自 slug 避免串库；
            // 若旧首实例仍在 instances 里或刚新增次实例，则非首实例严格用自己的 storageSlug。
            return active.storageSlug
        }
        userDefaults.set(active.id, forKey: Self.primaryInstanceIDKey)
        return "default"
    }

    // MARK: - 派生视图数据

    /// 经过标签筛选后的记录列表。
    public var filteredMemos: [MemoPresentation] {
        guard let selectedTag else { return memos }
        return memos.filter { memo in
            memo.tags.contains { tag in
                tag == selectedTag || tag.hasPrefix(selectedTag + "/")
            }
        }
    }

    /// 按「置顶 + 自然日（今天 / 昨天 / M月d日）」分组的时间线（带 O(1) 缓存，避免高频 `body` 重算）。
    public func dayGroupedMemos(now: Date = .now, calendar: Calendar = .current) -> [FMDayMemoGroup] {
        let dayKey = LocalReviewDeckBuilder.localDateString(now, calendar: calendar)
        let cacheKey = DayGroupCacheKey(
            revision: memosRevision,
            scope: activeScope,
            selectedTag: selectedTag,
            dayKey: dayKey,
            language: L10n.language
        )
        if calendar == .current, cachedDayGroupsKey == cacheKey {
            return cachedDayGroups
        }

        let items = filteredMemos
        guard !items.isEmpty else {
            if calendar == .current {
                cachedDayGroupsKey = cacheKey
                cachedDayGroups = []
            }
            return []
        }

        var groups: [FMDayMemoGroup] = []
        let pinned = items.filter(\.isPinned)
        let regular = items.filter { !$0.isPinned }

        if !pinned.isEmpty && activeScope == .timeline {
            groups.append(
                FMDayMemoGroup(
                    id: "pinned",
                    title: L10n.Memo.pinned,
                    isPinnedSection: true,
                    memos: pinned
                )
            )
        }

        let orderedRegular = activeScope == .timeline ? regular : items
        var buckets: [(key: String, title: String, items: [MemoPresentation])] = []
        var indexByKey: [String: Int] = [:]

        for memo in orderedRegular {
            let dayStart = calendar.startOfDay(for: memo.createdAt)
            let key = LocalReviewDeckBuilder.localDateString(dayStart, calendar: calendar)
            if let idx = indexByKey[key] {
                buckets[idx].items.append(memo)
            } else {
                indexByKey[key] = buckets.count
                buckets.append((key: key, title: Self.daySectionTitle(for: dayStart, now: now, calendar: calendar), items: [memo]))
            }
        }

        for bucket in buckets {
            groups.append(FMDayMemoGroup(id: bucket.key, title: bucket.title, memos: bucket.items))
        }
        if calendar == .current {
            cachedDayGroupsKey = cacheKey
            cachedDayGroups = groups
        }
        return groups
    }

    // MARK: - 写入与编辑

    /// 新建一条记录。同步写本地 SQLite + outbox，UI 立刻可见。
    @discardableResult
    public func createMemo(content: String) -> Bool {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        guard let memoStore else {
            guard isPreview else { return false }
            let extractedTags = MemoTagExtractor.extract(from: trimmed)
            memos.insert(
                MemoPresentation(
                    id: MemoStore.canonicalID(UUIDv7.generateString()),
                    content: trimmed,
                    createdAt: .now,
                    tags: extractedTags
                ),
                at: 0
            )
            memosRevision &+= 1
            return true
        }
        do {
            try memoStore.create(content: trimmed)
            openFailure = nil
            refresh()
            return true
        } catch {
            openFailure = "保存记录失败：\(error.localizedDescription)"
            return false
        }
    }

    /// 编辑已有记录正文，自动重新提取 `#标签` 并入 outbox。
    @discardableResult
    public func updateMemo(_ memoID: String, content: String) -> Bool {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        guard let memoStore else {
            guard isPreview else { return false }
            if let idx = memos.firstIndex(where: { $0.id == memoID }) {
                let old = memos[idx]
                let updated = MemoPresentation(
                    id: old.id,
                    content: trimmed,
                    createdAt: old.createdAt,
                    tags: MemoTagExtractor.extract(from: trimmed),
                    isPinned: old.isPinned,
                    commentCount: old.commentCount,
                    hasAttachment: old.hasAttachment
                )
                memos[idx] = updated
                memosRevision &+= 1
                if openMemo?.id == memoID { openMemo = updated }
            }
            return true
        }
        do {
            try memoStore.update(id: memoID, content: trimmed)
            openFailure = nil
            refresh()
            if openMemo?.id == memoID {
                openDetail(memoID: memoID)
            }
            return true
        } catch {
            openFailure = "保存变更失败：\(error.localizedDescription)"
            return false
        }
    }

    public func setPinned(_ memoID: String, pinned: Bool) {
        guard let memoStore else {
            guard isPreview, let idx = memos.firstIndex(where: { $0.id == memoID }) else { return }
            let old = memos[idx]
            let updated = MemoPresentation(
                id: old.id, content: old.content, createdAt: old.createdAt,
                tags: old.tags, isPinned: pinned, commentCount: old.commentCount, hasAttachment: old.hasAttachment
            )
            memos[idx] = updated
            memosRevision &+= 1
            if openMemo?.id == memoID { openMemo = updated }
            return
        }
        do {
            try memoStore.setPinned(id: memoID, isPinned: pinned)
            refresh()
            if openMemo?.id == memoID { openDetail(memoID: memoID) }
        } catch {
            openFailure = "更新置顶状态失败：\(error.localizedDescription)"
        }
    }

    /// 归档记录（附带非阻塞撤销条）。
    public func archiveMemo(_ memoID: String, offerUndo: Bool = true) {
        guard let memoStore else {
            guard isPreview else { return }
            memos.removeAll { $0.id == memoID }
            memosRevision &+= 1
            return
        }
        do {
            try memoStore.archive(id: memoID)
            refresh()
            if offerUndo {
                showToast("已归档记录", undoTitle: "撤销") { [weak self] in
                    self?.unarchiveMemo(memoID)
                }
            }
        } catch {
            openFailure = "归档失败：\(error.localizedDescription)"
        }
    }

    /// 取消归档（移回时间线）。
    public func unarchiveMemo(_ memoID: String) {
        guard let memoStore else { return }
        do {
            try memoStore.unarchive(id: memoID)
            refresh()
            showToast("已移回时间线")
        } catch {
            openFailure = "恢复归档失败：\(error.localizedDescription)"
        }
    }

    /// 软删（保持原有签名兼容 macOS 与单测）。
    public func deleteMemo(_ memoID: String) {
        guard let memoStore else {
            guard isPreview else { return }
            memos.removeAll { $0.id == memoID }
            memosRevision &+= 1
            return
        }
        do {
            try memoStore.softDelete(id: memoID)
            refresh()
        } catch {
            openFailure = "移入回收站失败：\(error.localizedDescription)"
        }
    }

    /// 软删并弹出非阻塞撤销条（Tone UI P1-10：可逆动作直接执行 + Undo）。
    public func deleteMemoWithUndo(_ memoID: String) {
        deleteMemo(memoID)
        showToast("已移入回收站", undoTitle: "撤销") { [weak self] in
            self?.restoreMemo(memoID)
        }
    }

    /// 翻转指定记录里第 `todoIndex` 个 Markdown 待办项（`[ ]` ↔ `[x]`），同步落库并入队 outbox。
    @discardableResult
    public func toggleTodo(in memoID: String, index todoIndex: Int) -> Bool {
        let sourceContent: String?
        if let memoStore, let stored = try? memoStore.memo(id: memoID) {
            sourceContent = stored.content
        } else {
            sourceContent = memos.first(where: { $0.id == memoID })?.content
                ?? (openMemo?.id == memoID ? openMemo?.content : nil)
        }
        guard let sourceContent,
              let toggled = MemoTagExtractor.togglingTodo(in: sourceContent, at: todoIndex)
        else { return false }
        return updateMemo(memoID, content: toggled)
    }

    /// 独立读取指定范围（归档 / 回收站）的记录列表，不修改全局 `activeScope`。
    public func fetchMemos(scope: MemoListScope) -> [MemoPresentation] {
        guard let memoStore else { return [] }
        do {
            let page = try memoStore.list(scope: scope, limit: Self.pageSize)
            let counts = try memoStore.commentCounts(for: page.memos.map(\.id))
            return page.memos.map { Self.presentation(from: $0, commentCount: counts[$0.id] ?? 0) }
        } catch {
            openFailure = "读取记录失败：\(error.localizedDescription)"
            return []
        }
    }

    /// 彻底删除单条记录（不可撤销，调用前由界面弹出二次确认）。
    public func hardDeleteMemo(_ memoID: String) {
        guard let memoStore else {
            guard isPreview else { return }
            memos.removeAll { $0.id == memoID }
            memosRevision &+= 1
            return
        }
        do {
            try memoStore.hardDelete(id: memoID)
            if openMemo?.id == memoID { closeDetail() }
            refresh()
            showToast("已彻底删除记录")
        } catch {
            openFailure = "彻底删除失败：\(error.localizedDescription)"
        }
    }

    /// 清空回收站（不可撤销，调用前由界面弹出二次确认）。
    public func emptyTrash() {
        guard let memoStore else { return }
        do {
            let removed = try memoStore.emptyTrash()
            refresh()
            if removed > 0 {
                showToast("已清空回收站（\(removed) 条）")
            }
        } catch {
            openFailure = "清空回收站失败：\(error.localizedDescription)"
        }
    }

    /// 从回收站或归档恢复记录。
    public func restoreMemo(_ memoID: String) {
        guard let memoStore else { return }
        do {
            try memoStore.restore(id: memoID)
            refresh()
            showToast("已恢复记录")
        } catch {
            openFailure = "恢复失败：\(error.localizedDescription)"
        }
    }

    /// 消费一条菜单命令。
    public func consumeCommand(_ command: FMAppCommand) {
        if pendingCommand == command { pendingCommand = nil }
    }

    // MARK: - 非阻塞提示条 / 撤销

    public func showToast(_ message: String, undoTitle: String? = nil, onUndo: (@MainActor () -> Void)? = nil) {
        toastDismissTask?.cancel()
        let banner = FMToastBanner(message: message, undoTitle: undoTitle, onUndo: onUndo)
        toast = banner
        toastDismissTask = _Concurrency.Task { [weak self] in
            try? await _Concurrency.Task.sleep(for: .seconds(4.5))
            guard !_Concurrency.Task.isCancelled else { return }
            if self?.toast?.id == banner.id {
                self?.toast = nil
            }
        }
    }

    public func dismissToast() {
        toastDismissTask?.cancel()
        toastDismissTask = nil
        toast = nil
    }

    // MARK: - 详情与评论

    public func openDetail(memoID: String) {
        guard let memoStore else {
            guard isPreview else { return }
            openMemo = memos.first { $0.id == memoID }
            openMemoComments = []
            return
        }
        do {
            guard let memo = try memoStore.memo(id: memoID) else {
                openMemo = nil
                openMemoComments = []
                return
            }
            let comments = try memoStore.comments(for: memoID)
            openMemo = Self.presentation(from: memo, commentCount: comments.count)
            openMemoComments = comments.map { Self.presentation(from: $0, commentCount: 0) }
        } catch {
            openFailure = "读取记录详情失败：\(error.localizedDescription)"
        }
    }

    public func closeDetail() {
        openMemo = nil
        openMemoComments = []
    }

    @discardableResult
    public func addComment(_ content: String, to memoID: String? = nil) -> Bool {
        let targetID = memoID ?? openMemo?.id
        guard let memoStore, let targetID else { return false }
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        do {
            try MemoCommentStore(database: memoStore.database, userId: memoStore.userId)
                .createComment(memoID: targetID, content: trimmed)
            refresh()
            if openMemo?.id == targetID {
                openDetail(memoID: targetID)
            }
            return true
        } catch {
            openFailure = "发送评论失败：\(error.localizedDescription)"
            return false
        }
    }

    // MARK: - 今日回顾

    public var currentReviewItem: TodayReviewItem? {
        guard !reviewFinished, reviewCursor >= 0, reviewCursor < reviewItems.count else { return nil }
        return reviewItems[reviewCursor]
    }

    public func loadTodayReview(force: Bool = false) async {
        let today = LocalReviewDeckBuilder.localDateString()
        if !force, reviewLoadedDate == today, !reviewItems.isEmpty {
            return
        }
        reviewLoading = true
        reviewError = nil

        let tzOffsetMinutes = TimeZone.current.secondsFromGMT() / 60

        // 1. 已连接实例优先走服务端 `/api/app/review/today`
        if sync.activeInstance != nil {
            do {
                if let remote = try await sync.fetchTodayReview(date: today, tzOffset: tzOffsetMinutes) {
                    applyReviewDeck(remote.items, date: today, isOnline: true)
                    reviewLoading = false
                    return
                }
            } catch {
                // 断网或服务端异常时静默降级到本地回顾池；若本地也没有才显示错误提示
                let localFallback = buildLocalReviewDeck(today: today)
                if !localFallback.isEmpty {
                    applyReviewDeck(localFallback, date: today, isOnline: false)
                    reviewLoading = false
                    return
                }
                reviewError = "暂时无法拉取今日回顾，请检查网络后重试。"
                reviewLoading = false
                return
            }
        }

        // 2. 离线 / 未连接实例：基于本地 SQLite 的确定性回顾挑选器
        let localDeck = buildLocalReviewDeck(today: today)
        applyReviewDeck(localDeck, date: today, isOnline: false)
        reviewLoading = false
    }

    public func reviewNext() {
        guard let item = currentReviewItem else { return }
        let today = LocalReviewDeckBuilder.localDateString()
        if !item.reviewed {
            markItemReviewed(item.memo.id, date: today)
        }
        if reviewCursor >= reviewItems.count - 1 {
            reviewFinished = true
        } else {
            reviewCursor += 1
        }
    }

    public func reviewPrevious() {
        if reviewFinished {
            reviewFinished = false
            reviewCursor = max(0, reviewItems.count - 1)
            return
        }
        if reviewCursor > 0 {
            reviewCursor -= 1
        }
    }

    public func reviewJump(to index: Int) {
        guard index >= 0, index < reviewItems.count else { return }
        reviewFinished = false
        reviewCursor = index
    }

    public func reviewReadAgain() {
        guard !reviewItems.isEmpty else { return }
        reviewFinished = false
        reviewCursor = 0
    }

    public func reviewArchiveCurrent() {
        guard let item = currentReviewItem else { return }
        let memoID = MemoStore.canonicalID(item.memo.id)
        let removedIndex = reviewCursor
        let removedItem = item

        if let memoStore {
            _ = try? memoStore.archive(id: memoID)
            refresh()
        }
        dropReviewItem(at: removedIndex)
        showToast("已归档该记录", undoTitle: "撤销") { [weak self] in
            guard let self else { return }
            if let memoStore = self.memoStore {
                _ = try? memoStore.unarchive(id: memoID)
                self.refresh()
            }
            self.reinsertReviewItem(removedItem, at: removedIndex)
        }
    }

    public func reviewMuteCurrent() {
        guard let item = currentReviewItem else { return }
        let memoID = MemoStore.canonicalID(item.memo.id)
        let today = LocalReviewDeckBuilder.localDateString()
        let removedIndex = reviewCursor
        let removedItem = item

        addLocalMuted(memoID)
        _Concurrency.Task { [weak self] in
            await self?.sync.markReview(memoId: memoID, date: today, action: .mute)
        }
        dropReviewItem(at: removedIndex)
        showToast("将不再回顾这条记录", undoTitle: "撤销") { [weak self] in
            guard let self else { return }
            self.removeLocalMuted(memoID)
            _Concurrency.Task { [weak self] in
                await self?.sync.markReview(memoId: memoID, date: today, action: .unmute)
            }
            self.reinsertReviewItem(removedItem, at: removedIndex)
        }
    }

    // MARK: - 搜索

    private func runSearch() {
        let query = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else {
            searchResults = []
            return
        }
        guard let memoStore else {
            guard isPreview else {
                searchResults = []
                return
            }
            searchResults = memos.filter { $0.content.localizedCaseInsensitiveContains(query) }
            return
        }
        do {
            let page = try memoStore.search(query, limit: 50)
            let counts = (try? memoStore.commentCounts(for: page.memos.map(\.id))) ?? [:]
            searchResults = page.memos.map { Self.presentation(from: $0, commentCount: counts[$0.id] ?? 0) }
        } catch {
            openFailure = "搜索失败：\(error.localizedDescription)"
        }
    }

    // MARK: - 本地库与观察

    private func openDatabase(forSlug slug: String) {
        listObservation?.cancel()
        outboxObservation?.cancel()
        currentStorageSlug = slug
        selectedTag = nil
        closeDetail()
        do {
            let root: URL
            if let injectedDirectory {
                root = injectedDirectory
            } else {
                root = try Self.applicationSupportDirectory()
            }
            let directory = slug == "default"
                ? root
                : root.appendingPathComponent("instances", isDirectory: true).appendingPathComponent(slug, isDirectory: true)
            let database = try AppDatabase.open(inDirectory: directory)
            self.database = database
            let store = MemoStore(database: database, userId: Self.localUserId)
            self.memoStore = store
            self.openFailure = nil

            #if DEBUG
                seedDemoRecordsIfRequested(in: store)
            #endif

            startObserving(store: store)
            refresh()
        } catch {
            self.database = nil
            self.memoStore = nil
            self.openFailure = "无法打开本地数据库：\(error.localizedDescription)"
        }
    }

    private func restartListObservation() {
        guard let memoStore else { return }
        listObservation?.cancel()
        lastObservedScopeFingerprint = nil
        guard let database else { return }
        let observation = memoStore.observeList(scope: activeScope, limit: Self.pageSize)
        self.listObservation = observation.start(
            in: database.pool,
            scheduling: .immediate,
            onError: { [weak self] error in
                _Concurrency.Task { @MainActor in self?.openFailure = error.localizedDescription }
            },
            onChange: { [weak self] observedMemos in
                let fingerprint = observedMemos.map {
                    ListFingerprint(
                        id: $0.id,
                        version: $0.version,
                        updatedAt: $0.updatedAt.string,
                        status: $0.status,
                        pinned: $0.pinned
                    )
                }
                _Concurrency.Task { @MainActor in
                    guard let self else { return }
                    // 同步写路径已经立刻 refresh 过同一快照时跳过冗余全量重查；后台同步落库时指纹不同会立即刷新。
                    guard self.lastObservedScopeFingerprint != fingerprint else { return }
                    self.refresh()
                }
            }
        )
    }

    private func startObserving(store: MemoStore) {
        guard let database else { return }
        restartListObservation()

        let outboxObservation = OutboxStore(database: database).observePendingCount()
        self.outboxObservation = outboxObservation.start(
            in: database.pool,
            scheduling: .immediate,
            onError: { [weak self] error in
                _Concurrency.Task { @MainActor in self?.openFailure = error.localizedDescription }
            },
            onChange: { [weak self] pendingCount in
                _Concurrency.Task { @MainActor in
                    guard let self else { return }
                    if self.pendingOutboxCount != pendingCount {
                        self.pendingOutboxCount = pendingCount
                    }
                }
            }
        )
    }

    /// 重读当前范围的列表、统计、标签与待同步计数。
    public func refresh() {
        guard let memoStore else { return }
        refreshCountForTesting += 1
        do {
            let scopePage = try memoStore.list(scope: activeScope, limit: Self.pageSize)
            lastObservedScopeFingerprint = scopePage.memos.map {
                ListFingerprint(
                    id: $0.id,
                    version: $0.version,
                    updatedAt: $0.updatedAt.string,
                    status: $0.status,
                    pinned: $0.pinned
                )
            }
            let counts = try memoStore.commentCounts(for: scopePage.memos.map(\.id))
            memos = scopePage.memos.map { Self.presentation(from: $0, commentCount: counts[$0.id] ?? 0) }
            memosRevision &+= 1

            let timelinePage = activeScope == .timeline
                ? scopePage
                : try memoStore.list(scope: .timeline, limit: Self.pageSize)
            let tagStats = Self.tagFrequency(timelinePage.memos)

            stats = FMSidebarStats(
                recordCount: try memoStore.count(scope: .timeline),
                tagCount: tagStats.count,
                streakDays: Self.streakDays(from: timelinePage.memos)
            )
            archivedCount = try memoStore.count(scope: .archive)
            trashedCount = try memoStore.count(scope: .trash)
            tags = tagStats.map(\.name)
            if let database {
                pendingOutboxCount = try OutboxStore(database: database).pendingCount()
            }
            if !searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                runSearch()
            }
        } catch {
            openFailure = "读取本地记录失败：\(error.localizedDescription)"
        }
    }

    // MARK: - 回顾辅助

    private func buildLocalReviewDeck(today: String) -> [TodayReviewItem] {
        guard let memoStore else { return [] }
        let allNormal = (try? memoStore.list(scope: .timeline, limit: 500).memos) ?? []
        return LocalReviewDeckBuilder.build(
            from: allNormal,
            reviewedIDs: localReviewedIDs(for: today),
            mutedIDs: localMutedIDs()
        )
    }

    private func applyReviewDeck(_ items: [TodayReviewItem], date: String, isOnline: Bool) {
        reviewItems = items
        reviewLoadedDate = date
        reviewSourceIsOnline = isOnline
        if let firstUnread = items.firstIndex(where: { !$0.reviewed }) {
            reviewCursor = firstUnread
            reviewFinished = false
        } else {
            reviewCursor = max(0, items.count - 1)
            reviewFinished = !items.isEmpty
        }
    }

    private func markItemReviewed(_ memoID: String, date: String) {
        if let idx = reviewItems.firstIndex(where: { $0.memo.id == memoID }) {
            reviewItems[idx].reviewed = true
        }
        var reviewed = localReviewedIDs(for: date)
        reviewed.insert(memoID)
        userDefaults.set(Array(reviewed), forKey: Self.reviewReviewedKeyPrefix + currentStorageSlug + "." + date)
        _Concurrency.Task { [weak self] in
            await self?.sync.markReview(memoId: memoID, date: date, action: .reviewed)
        }
    }

    private func dropReviewItem(at index: Int) {
        guard index >= 0, index < reviewItems.count else { return }
        reviewItems.remove(at: index)
        if reviewItems.isEmpty {
            reviewCursor = 0
            reviewFinished = false
        } else if index >= reviewItems.count {
            reviewCursor = reviewItems.count - 1
            reviewFinished = true
        } else {
            reviewCursor = index
        }
    }

    private func reinsertReviewItem(_ item: TodayReviewItem, at index: Int) {
        let clamped = min(max(0, index), reviewItems.count)
        reviewItems.insert(item, at: clamped)
        reviewCursor = clamped
        reviewFinished = false
    }

    private func localReviewedIDs(for date: String) -> Set<String> {
        let key = Self.reviewReviewedKeyPrefix + currentStorageSlug + "." + date
        return Set(userDefaults.stringArray(forKey: key) ?? [])
    }

    private func localMutedIDs() -> Set<String> {
        let key = Self.reviewMutedKeyPrefix + currentStorageSlug
        return Set(userDefaults.stringArray(forKey: key) ?? [])
    }

    private func addLocalMuted(_ id: String) {
        let key = Self.reviewMutedKeyPrefix + currentStorageSlug
        var set = localMutedIDs()
        set.insert(id)
        userDefaults.set(Array(set), forKey: key)
    }

    private func removeLocalMuted(_ id: String) {
        let key = Self.reviewMutedKeyPrefix + currentStorageSlug
        var set = localMutedIDs()
        set.remove(id)
        userDefaults.set(Array(set), forKey: key)
    }

    // MARK: - 映射与格式化

    private static func presentation(from memo: Memo, commentCount: Int) -> MemoPresentation {
        let tags = (memo.payload.tags?.isEmpty == false)
            ? (memo.payload.tags ?? [])
            : MemoTagExtractor.extract(from: memo.content)
        return MemoPresentation(
            id: memo.id,
            content: memo.content,
            createdAt: memo.createdAt.date,
            tags: tags,
            isPinned: memo.pinned,
            commentCount: commentCount,
            hasAttachment: memo.payload.extras["has_attachment"]?.boolValue ?? false
        )
    }

    private static func daySectionTitle(for date: Date, now: Date, calendar: Calendar) -> String {
        let language = L10n.language
        if calendar.isDateInToday(date) { return language == .zhHans ? "今天" : "Today" }
        if calendar.isDateInYesterday(date) { return language == .zhHans ? "昨天" : "Yesterday" }
        if calendar.isDate(date, equalTo: now, toGranularity: .year) {
            return FMDateFormatterCache.string(
                from: date,
                zhFormat: "M月d日 EEEE",
                enFormat: "EEE, MMM d",
                language: language,
                calendar: calendar
            )
        }
        return FMDateFormatterCache.string(
            from: date,
            zhFormat: "yyyy年M月d日",
            enFormat: "MMM d, yyyy",
            language: language,
            calendar: calendar
        )
    }

    private static func tagFrequency(_ memos: [Memo]) -> [(name: String, count: Int)] {
        var frequency: [String: Int] = [:]
        for memo in memos {
            let memoTags = (memo.payload.tags?.isEmpty == false)
                ? (memo.payload.tags ?? [])
                : MemoTagExtractor.extract(from: memo.content)
            for tag in memoTags {
                frequency[tag, default: 0] += 1
            }
        }
        return frequency
            .map { (name: $0.key, count: $0.value) }
            .sorted { $0.count == $1.count ? $0.name < $1.name : $0.count > $1.count }
    }

    private static func streakDays(from memos: [Memo], calendar: Calendar = .current) -> Int {
        let days = Set(memos.map { calendar.startOfDay(for: $0.createdAt.date) })
        var streak = 0
        var cursor = calendar.startOfDay(for: .now)
        while days.contains(cursor) {
            streak += 1
            guard let previous = calendar.date(byAdding: .day, value: -1, to: cursor) else { break }
            cursor = previous
        }
        return streak
    }

    private static func loadAppearance(from defaults: UserDefaults) -> FMAppearancePreference {
        guard let raw = defaults.string(forKey: appearanceStorageKey),
              let saved = FMAppearancePreference(rawValue: raw)
        else { return .system }
        return saved
    }

    private static func applicationSupportDirectory() throws -> URL {
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        return base.appendingPathComponent("FlareMo", isDirectory: true)
    }

    private static let localUserId = "local-user"

    #if DEBUG
        /// 仅在启动参数显式传入 `-FLAREMO_SEED_DEMO` 且本地库为空时注入测试夹具（供模拟器多屏联调与截图验证；普通启动绝不展示示例数据）。
        private func seedDemoRecordsIfRequested(in store: MemoStore) {
            guard ProcessInfo.processInfo.arguments.contains("-FLAREMO_SEED_DEMO") else { return }
            guard (try? store.count(scope: .timeline)) == 0 else { return }

            let calendar = Calendar.current
            let now = Date()
            let samples: [(offsetDays: Int, pinned: Bool, text: String)] = [
                (0, true, "本地 SQLite 是唯一事实源，网络只负责搬运增量变化。\n\n- [x] `memos/<uuid>` 规范化与同步去重\n- [ ] 完成明暗双模真机级走查\n\n#产品 #架构"),
                (0, false, "Tone UI 原则：**简约不简单，克制不放肆**。90% Radix Sand 中性表面托起阅读，9% Pure Ink 承担焦点，最多 1% 留给品牌点缀。\n\n> 凡删去后不影响理解与操作的界面元素，一律不留。\n\n#设计"),
                (-1, false, "整理本周阅读摘录：写记录最重要的不是分类体系有多复杂，而是打开就能零阻力写下第一句话。\n\n#阅读 #随笔"),
                (-7, false, "一周前的思考：把高频动作放在眼前，低频设置收进次级页，避免首屏被开关和徽章淹没。\n\n#产品"),
                (-30, false, "上个月记录的备忘：增量同步游标走单调 `seq`，收到 `410` 时保留 outbox 并全量重建事实层。\n\n```swift\nlet page = try await transport.fetchChanges(since: state.seq, limit: 200)\n```\n\n#工程"),
                (-365, false, "一年前的今天：决定用原生 SwiftUI 与 Kotlin Compose 打造安静、轻快、离线优先的个人记录工具。\n\n#里程碑"),
            ]

            for sample in samples {
                let date = calendar.date(byAdding: .day, value: sample.offsetDays, to: now) ?? now
                let timestamp = ISOTimestamp(date: date)
                if let memo = try? store.create(content: sample.text, now: timestamp) {
                    if sample.pinned {
                        _ = try? store.setPinned(id: memo.id, isPinned: true, now: timestamp)
                    }
                    if sample.offsetDays == 0 && sample.pinned {
                        _ = try? MemoCommentStore(database: store.database, userId: store.userId)
                            .createComment(memoID: memo.id, content: "这条置顶记录已同步验证评论计数与详情排版。", now: timestamp)
                    }
                }
            }
        }
    #endif
}

extension JSONValue {
    fileprivate var boolValue: Bool? {
        if case let .bool(value) = self { return value }
        return nil
    }
}
