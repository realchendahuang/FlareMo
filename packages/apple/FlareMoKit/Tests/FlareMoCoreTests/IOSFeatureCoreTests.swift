import Foundation
import Testing
@testable import FlareMoCore

@Suite("iOS 核心契约与离线能力")
struct IOSFeatureCoreTests {

    @Test("MemoTagExtractor：提取中英文与层级标签，跳过代码块与链接锚点")
    func tagExtraction() {
        let markdown = """
        # 一级标题不是标签
        今天整理 #产品/设计 与 #Swift，重复 #产品/设计 不再出现，末尾斜杠 #读书/ 应规范化。
        行内代码 `#notTag` 和链接 [文档](https://flaremo.app/docs#intro) 里的井号不是标签。
        ```swift
        // #codeTag 不应被提取
        ```
        """
        let tags = MemoTagExtractor.extract(from: markdown)
        #expect(tags == ["产品/设计", "Swift", "读书"])
    }

    @Test("MemoStore：canonicalID/bareID、自动提取标签、归档/恢复与真实评论计数")
    func storeArchiveTagsAndCommentCounts() throws {
        let database = try TestDatabase.make()
        defer { TestDatabase.destroy(database) }
        let store = MemoStore(database: database, userId: "user-1")

        let created = try store.create(content: "初稿内容 #产品 #iOS", now: TestTime.t0)
        #expect(created.id.hasPrefix("memos/"))
        #expect(MemoStore.bareID(created.id).count == 36)
        #expect(created.payload.tags == ["产品", "iOS"])

        let edited = try store.update(id: created.id, content: "修改后的正文 #设计", now: TestTime.t1)
        #expect(edited.payload.tags == ["设计"])

        _ = try MemoCommentStore(database: database, userId: "user-1")
            .createComment(memoID: created.id, content: "第一条评论", now: TestTime.t1)
        let counts = try store.commentCounts(for: [created.id])
        #expect(counts[created.id] == 1)

        let archived = try store.archive(id: created.id, now: TestTime.t2)
        #expect(archived.status == .archived)
        #expect(try store.count(scope: .timeline) == 0)
        #expect(try store.count(scope: .archive) == 1)

        let unarchived = try store.unarchive(id: created.id, now: TestTime.t3)
        #expect(unarchived.status == .normal)
        #expect(try store.count(scope: .timeline) == 1)
    }

    @Test("URLSessionSyncTransport：PATCH 剥离 memos/ 前缀且支持 401 刷新重试与评论上送")
    func transportStripsPrefixAndRefreshesOn401() async throws {
        let server = APIStubServer()
        // 第一次 PATCH 返回 401，刷新后重试返回 200
        server.enqueue(appError: "Unauthorized", status: 401)
        server.enqueue(json: #"{"id":"memos/0199aa00-0000-7000-8000-000000000001","user_id":"u1","content":"ok","visibility":"private","status":"archived","pinned":false,"source":"apple","payload":{},"created_at":"2026-11-08T10:00:00.000Z","updated_at":"2026-11-08T10:00:00.000Z","version":2}"#)
        // 评论上送 POST /api/app/memos/:id/comments
        server.enqueue(json: #"{"id":"memos/0199aa00-0000-7000-8000-000000000002"}"#)

        let transport = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: server.baseURL,
                accessToken: { "token-old" },
                onUnauthorizedRefresh: { "token-new" },
                session: server.makeSession()
            )
        )

        let memoID = "memos/0199aa00-0000-7000-8000-000000000001"
        let response = try await transport.push(
            PushRequest(operations: [
                PushOperation(
                    idempotencyKey: "k1",
                    op: "update",
                    entity: "memo",
                    entityId: memoID,
                    clientId: memoID,
                    expectedVersion: 1,
                    payload: ["status": .string("archived")]
                ),
                PushOperation(
                    idempotencyKey: "k2",
                    op: "create",
                    entity: "relation",
                    entityId: "memos/0199aa00-0000-7000-8000-000000000002",
                    clientId: "memos/0199aa00-0000-7000-8000-000000000002",
                    expectedVersion: nil,
                    payload: [
                        "parent_memo_id": .string(memoID),
                        "content": .string("补一句评论"),
                        "type": .string("comment"),
                    ]
                ),
            ])
        )

        #expect(response.results.count == 2)
        #expect(response.results[0].status == "applied")
        #expect(response.results[1].status == "applied")

        let requests = server.requests
        #expect(requests.count == 3)
        // 严禁拼成 /api/app/memos/memos/<uuid>
        #expect(requests[0].path == "/api/app/memos/0199aa00-0000-7000-8000-000000000001")
        #expect(requests[1].path == "/api/app/memos/0199aa00-0000-7000-8000-000000000001")
        #expect(requests[1].header("Authorization") == "Bearer token-new")
        #expect(requests[2].path == "/api/app/memos/0199aa00-0000-7000-8000-000000000001/comments")
    }

    @Test("URLSessionSyncTransport：401 刷新遇瞬态网络错误返回 .retryable 而非误判 .unauthorized；非 push 404 不泄漏内部错误")
    func transport401NetworkErrorIsRetryableAndFetch404MapsToSyncError() async throws {
        let server = APIStubServer()
        server.enqueue(appError: "Unauthorized", status: 401)
        let transportOfflineRefresh = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: server.baseURL,
                accessToken: { "token-old" },
                onUnauthorizedRefresh: { throw FlareMoAPIError.transport("offline") },
                session: server.makeSession()
            )
        )
        do {
            _ = try await transportOfflineRefresh.fetchChanges(since: 0, limit: 10)
            Issue.record("应当抛出 SyncError.retryable")
        } catch let error as SyncError {
            guard case .retryable = error else {
                Issue.record("断网刷新失败不应误判为 \(error)")
                return
            }
        }

        // fetchChanges 遇到 404 必须抛出 SyncError.retryable，不能泄漏内部 SyncHTTPFailure
        server.enqueue(appError: "Not Found", status: 404)
        let transport404 = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: server.baseURL,
                accessToken: { "token-ok" },
                session: server.makeSession()
            )
        )
        do {
            _ = try await transport404.fetchChanges(since: 0, limit: 10)
            Issue.record("应当抛出 SyncError.retryable")
        } catch let error as SyncError {
            guard case .retryable(let message) = error else {
                Issue.record("期望 .retryable，实际 \(error)")
                return
            }
            #expect(message.contains("404"))
        }

        // 取消必须透传 CancellationError
        let transportCancel = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: server.baseURL,
                accessToken: { throw CancellationError() },
                session: server.makeSession()
            )
        )
        do {
            _ = try await transportCancel.fetchChanges(since: 0, limit: 10)
            Issue.record("应当透传 CancellationError")
        } catch is CancellationError {
            // 预期
        }
    }

    @Test("PAT 凭据直连验证与 v1→v2 多实例迁移")
    func patConnectAndMultiInstanceMigration() async throws {
        let server = APIStubServer()
        server.enqueue(json: APIFixtures.health)
        let store = InMemoryTokenStore()
        let client = FlareMoAPIClient(
            baseURL: server.baseURL,
            session: server.makeSession(),
            credentialStore: store
        )

        let (saved, health) = try await client.connectWithPAT("memos_pat_direct", alias: "主实例")
        #expect(health.ok)
        #expect(saved.authMode == .pat)
        #expect(saved.alias == "主实例")
        #expect(saved.isAccessTokenFresh())
        #expect(try await client.currentAccessToken() == "memos_pat_direct")

        // PAT 收到 forceRefresh 不能打 /connect/token，应直接返回 .unauthorized
        await expectAPIError(.unauthorized) {
            _ = try await client.tokenManager.forceRefresh()
        }
        #expect(server.requestCount == 1)

        // 验证 v1 单实例 JSON 无损升为 v2 多实例集合
        let legacyJSON = """
        {"baseURL":"https://flaremo.kosx.ai","accessToken":"tok","refreshToken":"ref","accessExpiresAt":"2026-12-31T00:00:00Z"}
        """
        let migrated = try KeychainTokenStore.decodeCollection(from: Data(legacyJSON.utf8))
        #expect(migrated.instances.count == 1)
        #expect(migrated.active?.authMode == .device)
        #expect(migrated.active?.baseURL.absoluteString == "https://flaremo.kosx.ai")

        // 移动端省略 https:// 时自动补全
        let autoHTTPS = try FlareMoAPIClient.normalizeUserInputURL("flaremo.kosx.ai/")
        #expect(autoHTTPS.absoluteString == "https://flaremo.kosx.ai")
    }

    @Test("LocalReviewDeckBuilder：往年今日优先、跳过 2 天内记录、遵循不再回顾过滤")
    func localReviewDeckSelection() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let today = calendar.date(from: DateComponents(year: 2026, month: 12, day: 20, hour: 12))!

        func memo(id: String, daysAgo: Int, status: MemoStatus = .normal) -> Memo {
            let date = calendar.date(byAdding: .day, value: -daysAgo, to: today)!
            let ts = ISOTimestamp(date: date)
            return Memo(
                id: "memos/\(id)",
                userId: "u1",
                content: "记录 \(id)",
                status: status,
                createdAt: ts,
                updatedAt: ts
            )
        }

        let memos = [
            memo(id: "today", daysAgo: 0),
            memo(id: "yesterday", daysAgo: 1),
            memo(id: "week", daysAgo: 7),
            memo(id: "month", daysAgo: 30),
            memo(id: "muted", daysAgo: 60),
            memo(id: "archived", daysAgo: 150, status: .archived),
            memo(id: "one-year", daysAgo: 365),
        ]

        let deck = LocalReviewDeckBuilder.build(
            from: memos,
            today: today,
            calendar: calendar,
            mutedIDs: ["memos/muted"]
        )

        #expect(deck.first?.memo.id == "memos/one-year")
        #expect(deck.first?.reason == .years(1))
        let ids = Set(deck.map(\.memo.id))
        #expect(!ids.contains("memos/today"))
        #expect(!ids.contains("memos/yesterday"))
        #expect(!ids.contains("memos/muted"))
        #expect(!ids.contains("memos/archived"))
        #expect(ids.contains("memos/week"))
        #expect(ids.contains("memos/month"))
    }

    @Test("离线评论推送后原子替换服务端 ID，拉回同步后绝不翻倍重复")
    func offlineCommentReconcilesServerIDWithoutDuplication() async throws {
        let database = try TestDatabase.make()
        defer { TestDatabase.destroy(database) }

        let memoStore = MemoStore(database: database, userId: "u1")
        let parent = try memoStore.create(content: "父记录", now: TestTime.t0)
        // 清空父记录 create outbox，专注测评论推送
        let outbox = OutboxStore(database: database)
        for item in try outbox.all() { try outbox.complete(id: item.id) }

        let localComment = try MemoCommentStore(database: database, userId: "u1")
            .createComment(memoID: parent.id, content: "离线补一句", now: TestTime.t1)
        let serverCommentID = "memos/0199cc00-0000-7000-8000-000000000099"
        #expect(localComment.id != serverCommentID)

        let server = APIStubServer()
        // POST /api/app/memos/:bareParent/comments 返回服务端真实 name
        server.enqueue(json: """
            {"name":"\(serverCommentID)","content":"离线补一句","createTime":"2026-11-08T10:01:00.000Z"}
            """)
        let transport = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: server.baseURL,
                accessToken: { "tok" },
                session: server.makeSession()
            )
        )
        let engine = SyncEngine(database: database, transport: transport)
        let push = try await engine.pushOnce(limit: 10)
        #expect(push.applied == 1)

        // 本地占位 ID 已被原子迁移为服务端 ID
        #expect(try memoStore.memo(id: localComment.id) == nil)
        #expect(try memoStore.memo(id: serverCommentID)?.content == "离线补一句")

        // 模拟下次增量 pull 拉回服务端同一条评论与关系：详情评论总数必须仍为 1
        let remoteApply = RemoteApplyStore(database: database)
        try remoteApply.apply(memos: [
            RemoteMemo(
                id: serverCommentID,
                userId: "u1",
                teamId: nil,
                content: "离线补一句",
                visibility: "private",
                status: "normal",
                pinned: false,
                source: "apple",
                clientId: localComment.id,
                payload: .empty,
                createdAt: TestTime.t1.string,
                updatedAt: TestTime.t1.string,
                deletedAt: nil,
                version: 1
            )
        ])
        try remoteApply.apply(relations: [
            RemoteRelation(
                id: "rel-1",
                memoId: serverCommentID,
                relatedMemoId: parent.id,
                type: "comment",
                createdAt: TestTime.t1.string,
                updatedAt: TestTime.t1.string,
                version: 1
            )
        ])

        let comments = try memoStore.comments(for: parent.id)
        #expect(comments.count == 1)
        #expect(comments.first?.id == serverCommentID)
    }

    @Test("MemoStore 彻底删除与清空回收站，并向远端发 DELETE ?hard=true（404 幂等）")
    func hardDeleteAndEmptyTrash() async throws {
        let database = try TestDatabase.make()
        defer { TestDatabase.destroy(database) }

        let store = MemoStore(database: database, userId: "u1")
        let outbox = OutboxStore(database: database)

        // 1. 纯本地未同步过的新建记录：彻底删除直接本地移除，不再排队远端 DELETE
        let localOnly = try store.create(content: "未同步记录", now: TestTime.t0)
        try store.softDelete(id: localOnly.id, now: TestTime.t1)
        try store.hardDelete(id: localOnly.id, now: TestTime.t2)
        #expect(try store.memo(id: localOnly.id) == nil)
        #expect(try outbox.pendingCount() == 0)

        // 2. 已同步记录（无 pending create）：清空回收站应排队 DELETE ?hard=true
        let synced = try store.create(content: "已同步记录", now: TestTime.t0)
        for item in try outbox.all() { try outbox.complete(id: item.id) }
        try store.softDelete(id: synced.id, now: TestTime.t1)
        let emptied = try store.emptyTrash(now: TestTime.t2)
        #expect(emptied == 1)
        #expect(try store.count(scope: .trash) == 0)

        let server = APIStubServer()
        server.enqueue(appError: "Not Found", status: 404) // 404 对 delete 视为幂等完成
        let transport = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: server.baseURL,
                accessToken: { "tok" },
                session: server.makeSession()
            )
        )
        let engine = SyncEngine(database: database, transport: transport)
        let push = try await engine.pushOnce(limit: 10)
        #expect(push.applied == 1)
        let req = try #require(server.requests.first)
        #expect(req.method == "DELETE")
        #expect(req.path == "/api/app/memos/\(MemoStore.bareID(synced.id))")
        #expect(req.url?.query == "hard=true")
    }

    @Test("末尾纯标签行剥离与 Markdown 待办勾选翻转（跳过代码块）")
    func trailingTagLineStrippingAndTodoToggle() {
        let sample = """
        主要记录内容
        - [ ] 第一项
        ```markdown
        - [ ] 代码块内不可翻转
        ```
        - [x] 第二项

        #产品 #架构
        """
        let stripped = MemoTagExtractor.strippingTrailingTagOnlyLines(from: sample)
        #expect(!stripped.contains("#产品"))
        #expect(stripped.contains("- [x] 第二项"))

        // 整条只有标签时不剥成空串
        #expect(MemoTagExtractor.strippingTrailingTagOnlyLines(from: "#单独标签") == "#单独标签")

        // 翻转第 0 个与第 1 个待办（自动跳过围栏代码块内的 `- [ ]`）
        let toggled0 = MemoTagExtractor.togglingTodo(in: sample, at: 0)
        #expect(toggled0?.contains("- [x] 第一项") == true)
        #expect(toggled0?.contains("- [ ] 代码块内不可翻转") == true)

        let toggled1 = MemoTagExtractor.togglingTodo(in: sample, at: 1)
        #expect(toggled1?.contains("- [ ] 第二项") == true)
        #expect(toggled1?.contains("- [ ] 第一项") == true)
    }

    @Test("hardDelete 与 emptyTrash 级联清理全部子评论与 memo_relations，零孤儿行且计数归零")
    func hardDeleteCascadesChildCommentsWithoutOrphans() throws {
        let database = try TestDatabase.make()
        defer { TestDatabase.destroy(database) }

        let store = MemoStore(database: database, userId: "u1")
        let commentStore = MemoCommentStore(database: database, userId: "u1")
        let outbox = OutboxStore(database: database)

        let p1 = try store.create(content: "带评论记录一", now: TestTime.t0)
        let p2 = try store.create(content: "带评论记录二", now: TestTime.t0)
        _ = try commentStore.createComment(memoID: p1.id, content: "评论 1A", now: TestTime.t1)
        _ = try commentStore.createComment(memoID: p1.id, content: "评论 1B", now: TestTime.t1)
        _ = try commentStore.createComment(memoID: p2.id, content: "评论 2A", now: TestTime.t1)

        // 评论绝不计入 timeline 计数
        #expect(try store.count(scope: .timeline) == 2)
        #expect(try store.commentCounts(for: [p1.id, p2.id]) == [p1.id: 2, p2.id: 1])

        // 软删两条父记录
        try store.softDelete(id: p1.id, now: TestTime.t2)
        try store.softDelete(id: p2.id, now: TestTime.t2)
        #expect(try store.count(scope: .timeline) == 0)
        #expect(try store.count(scope: .trash) == 2)

        // 彻底删除 p1，再清空回收站删 p2
        try store.hardDelete(id: p1.id, now: TestTime.t3)
        let emptied = try store.emptyTrash(now: TestTime.t3)
        #expect(emptied == 1)

        // 验证数据库底层：memos 行数 = 0、memo_relations 行数 = 0、outbox 队列 = 0（零孤儿！）
        let rawMemoRows = try database.read { db in try Int.fetchOne(db, sql: "SELECT COUNT(*) FROM memos") ?? -1 }
        let rawRelationRows = try database.read { db in try Int.fetchOne(db, sql: "SELECT COUNT(*) FROM memo_relations") ?? -1 }
        #expect(rawMemoRows == 0)
        #expect(rawRelationRows == 0)
        #expect(try outbox.pendingCount() == 0)
        #expect(try store.count(scope: .timeline) == 0)
        #expect(try store.count(scope: .archive) == 0)
        #expect(try store.count(scope: .trash) == 0)
    }
}
