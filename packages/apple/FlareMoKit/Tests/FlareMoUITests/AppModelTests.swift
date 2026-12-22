import FlareMoCore
import Foundation
import Testing

@testable import FlareMoUI

/// 端到端验证「界面 → 本地库」这条链：模型写的就是 SQLite，UI 读的就是它。
/// 这层测试替代不了目检，但能守住"接了库之后其实没写进去"这类低级事故。
@MainActor
@Suite("AppModel ↔ 本地库")
struct AppModelTests {
    /// 每个用例一个临时目录，互不干扰。
    private func makeTemporaryDirectory() throws -> URL {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("flaremo-test-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    @Test("新建速记会落进本地库，并且立刻出现在列表里")
    func createPersists() throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let model = FMAppModel(databaseDirectory: directory)
        #expect(model.openFailure == nil, "本地库应当能打开：\(model.openFailure ?? "")")

        #expect(model.createMemo(content: "第一条速记"))
        // 写入后模型会异步刷新（ValueObservation → 主线程），这里给它一次机会。
        model.refresh()

        #expect(model.memos.count == 1)
        #expect(model.memos.first?.content == "第一条速记")
        #expect(model.stats.recordCount == 1)
    }

    @Test("空内容不写库")
    func rejectsEmptyContent() throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let model = FMAppModel(databaseDirectory: directory)
        #expect(model.createMemo(content: "   \n  ") == false)
        model.refresh()
        #expect(model.memos.isEmpty)
    }

    @Test("重开模型能读回上一次写的数据（真的落盘了）")
    func roundTripsAcrossLaunches() throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        do {
            let model = FMAppModel(databaseDirectory: directory)
            #expect(model.createMemo(content: "跨重启还在"))
            model.refresh()
            #expect(model.memos.count == 1)
        }

        let reopened = FMAppModel(databaseDirectory: directory)
        reopened.refresh()
        #expect(reopened.memos.count == 1)
        #expect(reopened.memos.first?.content == "跨重启还在")
    }

    @Test("置顶与软删走同一条写路径")
    func pinAndDelete() throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let model = FMAppModel(databaseDirectory: directory)
        #expect(model.createMemo(content: "会被操作的一条"))
        model.refresh()
        let memoID = try #require(model.memos.first?.id)

        model.setPinned(memoID, pinned: true)
        model.refresh()
        #expect(model.memos.first?.isPinned == true)

        model.deleteMemo(memoID)
        model.refresh()
        #expect(model.memos.isEmpty, "软删之后时间线里不该再有它")
    }

    @Test("编辑、标签自动提取与筛选、按天分组、归档与撤销恢复、评论计数全链路")
    func editArchiveUndoTagFilterAndComments() throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let model = FMAppModel(databaseDirectory: directory)
        #expect(model.createMemo(content: "第一条想法 #产品 #iOS"))
        let memoID = try #require(model.memos.first?.id)
        #expect(model.memos.first?.tags == ["产品", "iOS"])
        #expect(model.tags.contains("产品"))

        // 标签筛选
        model.selectedTag = "产品"
        #expect(model.filteredMemos.count == 1)
        model.selectedTag = "不存在"
        #expect(model.filteredMemos.isEmpty)
        model.selectedTag = nil

        // 编辑正文并重算标签
        #expect(model.updateMemo(memoID, content: "编辑后的正文 #设计"))
        #expect(model.memos.first?.content == "编辑后的正文 #设计")
        #expect(model.memos.first?.tags == ["设计"])

        // 评论计数真实更新
        #expect(model.addComment("补一条评论", to: memoID))
        #expect(model.memos.first?.commentCount == 1)

        // 按天分组包含「今天」
        let groups = model.dayGroupedMemos()
        #expect(groups.first?.title == "今天")
        #expect(groups.first?.memos.count == 1)

        // 归档 + 撤销恢复
        model.archiveMemo(memoID)
        #expect(model.memos.isEmpty)
        #expect(model.archivedCount == 1)
        #expect(model.toast?.undoTitle != nil)
        model.toast?.onUndo?()
        #expect(model.memos.count == 1)
        #expect(model.archivedCount == 0)

        // 删除 + 撤销恢复
        model.deleteMemoWithUndo(memoID)
        #expect(model.memos.isEmpty)
        #expect(model.trashedCount == 1)
        model.toast?.onUndo?()
        #expect(model.memos.count == 1)
        #expect(model.trashedCount == 0)
    }

    @Test("待办勾选落库、回收站独立读取不污染时间线、单条彻底删除与清空回收站")
    func checklistToggleAndTrashHardDelete() throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let model = FMAppModel(databaseDirectory: directory)
        #expect(model.createMemo(content: "清单测试\n- [ ] 待办一\n- [x] 待办二"))
        #expect(model.createMemo(content: "另一条准备进回收站"))
        let firstID = try #require(model.memos.first(where: { $0.content.contains("清单测试") })?.id)
        let secondID = try #require(model.memos.first(where: { $0.content.contains("另一条") })?.id)

        // 点击翻转第 0 个待办
        #expect(model.toggleTodo(in: firstID, index: 0))
        #expect(model.memos.first(where: { $0.id == firstID })?.content.contains("- [x] 待办一") == true)

        // 移入回收站后用独立 fetchMemos 读取，不修改 activeScope
        model.deleteMemo(firstID)
        model.deleteMemo(secondID)
        #expect(model.activeScope == .timeline)
        #expect(model.fetchMemos(scope: .trash).count == 2)
        #expect(model.activeScope == .timeline)

        // 单条彻底删除 + 清空回收站
        model.hardDeleteMemo(firstID)
        #expect(model.trashedCount == 1)
        model.emptyTrash()
        #expect(model.trashedCount == 0)
        #expect(model.fetchMemos(scope: .trash).isEmpty)
    }

    @Test("多实例切库无竞态：首实例永久绑定 default 不丢历史，新增次实例严格隔离")
    func multiInstanceSwitchPreservesPrimaryDefaultDatabase() async throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let suiteName = "app.flaremo.test.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let inst1 = StoredCredentials(
            id: "inst-1",
            alias: "实例一",
            authMode: .pat,
            baseURL: URL(string: "https://one.flaremo.test")!,
            accessToken: "pat-1",
            refreshToken: "",
            accessExpiresAt: Date.distantFuture
        )
        let inst2 = StoredCredentials(
            id: "inst-2",
            alias: "实例二",
            authMode: .pat,
            baseURL: URL(string: "https://two.flaremo.test")!,
            accessToken: "pat-2",
            refreshToken: "",
            accessExpiresAt: Date.distantFuture
        )
        let tokenStore = InMemoryMultiInstanceStore(
            collection: MultiInstanceCredentials(activeId: inst1.id, instances: [inst1])
        )

        let model = FMAppModel(
            databaseDirectory: directory,
            credentialStore: tokenStore,
            userDefaults: defaults
        )

        // 1. 首实例恢复会话后永久绑定 default，并在其中写数据
        await model.sync.restoreSession()
        #expect(model.currentStorageSlug == "default")
        #expect(model.createMemo(content: "属于实例一的记录"))
        #expect(model.memos.count == 1)

        // 2. 新增第 2 个实例并切换：切到独立隔离空库，绝不看见实例一的数据
        try await tokenStore.saveAll(MultiInstanceCredentials(activeId: inst1.id, instances: [inst1, inst2]))
        await model.sync.switchInstance(id: inst2.id)
        #expect(model.currentStorageSlug == inst2.storageSlug)
        #expect(model.memos.isEmpty)
        #expect(model.createMemo(content: "属于实例二的记录"))
        #expect(model.memos.count == 1)

        // 3. 切回首实例一：依然打开 default，历史记录完整保留（绝不蒸发）
        await model.sync.switchInstance(id: inst1.id)
        #expect(model.currentStorageSlug == "default")
        #expect(model.memos.count == 1)
        #expect(model.memos.first?.content == "属于实例一的记录")

        // 4. 退后台立即暂停自动同步循环
        model.sync.handleScenePhase(.background)
        #expect(model.sync.isAutoSyncRunning == false)
    }

    @Test("写路径合并冗余 refresh、缓存 dayGroupedMemos、以及回顾与 Block LRU 缓存")
    func coalescedRefreshMemoizedGroupingAndReviewLifecycle() async throws {
        let directory = try makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }

        let suiteName = "app.flaremo.review.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let model = FMAppModel(databaseDirectory: directory, userDefaults: defaults)
        try await _Concurrency.Task.sleep(for: .milliseconds(50))
        let baselineRefreshes = model.refreshCountForTesting

        #expect(model.createMemo(content: "今日速记 #效率"))
        try await _Concurrency.Task.sleep(for: .milliseconds(50))
        // 同步写路径只应触发 1 次完整 refresh，不应因 list/outbox 两个 observation 再叠 2 次冗余全量刷新
        #expect(model.refreshCountForTesting == baselineRefreshes + 1)
        #expect(model.pendingOutboxCount == 1)

        // dayGroupedMemos 缓存命中且随写入失效
        let firstGroups = model.dayGroupedMemos()
        let secondGroups = model.dayGroupedMemos()
        #expect(firstGroups == secondGroups)
        #expect(model.createMemo(content: "第二条 #效率"))
        let updatedGroups = model.dayGroupedMemos()
        #expect(updatedGroups.first?.memos.count == 2)

        // FMBlockParseCache 命中且有界
        FMBlockParseCache.clear()
        let parsedA = FMBlockParseCache.contents(for: "# 标题\n\n正文 **加粗**")
        let parsedB = FMBlockParseCache.contents(for: "# 标题\n\n正文 **加粗**")
        #expect(parsedA == parsedB)
        #expect(FMBlockParseCache.count == 1)

        // MemoTimeLabel 遵循语言设置且复用缓存
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(secondsFromGMT: 0)!
        let oldDate = utc.date(from: DateComponents(year: 2024, month: 3, day: 15, hour: 9, minute: 30))!
        let nowDate = utc.date(from: DateComponents(year: 2026, month: 12, day: 20, hour: 12))!
        #expect(MemoTimeLabel.string(for: oldDate, now: nowDate, calendar: utc, language: .zhHans) == "2024年3月15日")
        #expect(MemoTimeLabel.string(for: oldDate, now: nowDate, calendar: utc, language: .enUS) == "Mar 15, 2024")

        // FMSyncCoordinator 结构化错误文案
        #expect(FMSyncCoordinator.friendlySyncError(kind: .unauthorized).contains("凭证"))
        #expect(FMSyncCoordinator.friendlySyncError(kind: .retryable).contains("网络"))
    }
}

private actor InMemoryMultiInstanceStore: MultiInstanceTokenStoring {
    private var collection: MultiInstanceCredentials

    init(collection: MultiInstanceCredentials) {
        self.collection = collection
    }

    func loadAll() async throws -> MultiInstanceCredentials {
        collection
    }

    func saveAll(_ collection: MultiInstanceCredentials) async throws {
        self.collection = collection
    }

    func load() async throws -> StoredCredentials? {
        collection.active
    }

    func save(_ credentials: StoredCredentials) async throws {
        collection.upsert(credentials)
    }

    func clear() async throws {
        collection = MultiInstanceCredentials()
    }
}
