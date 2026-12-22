import Foundation

/// 同步引擎（§4.4 / §4.5 / §7.5 的同一套算法，Android 与 Windows 将来照着实现）。
///
/// 两条独立的水位：
/// - **拉**：`since` 游标单调推进，只前进不后退；
/// - **推**：outbox 单写者串行上送，成功删行、失败退避。
///
/// 引擎本身不持状态，水位全在本地库里——这样进程被杀也不会丢进度。
public struct SyncEngine: Sendable {
    public let database: AppDatabase
    public let transport: any SyncTransport
    public let outbox: OutboxStore
    public let syncState: SyncStateStore
    public let remoteApply: RemoteApplyStore

    public init(database: AppDatabase, transport: any SyncTransport) {
        self.database = database
        self.transport = transport
        self.outbox = OutboxStore(database: database)
        self.syncState = SyncStateStore(database: database)
        self.remoteApply = RemoteApplyStore(database: database)
    }

    /// 一轮完整同步：先拉（排空所有增量分页），再推（连续送完就绪 outbox 批次）。
    ///
    /// 顺序不是随意的：先拉能把服务端的最新版本取回来，后面推的时候
    /// `expected_version` 才是准的，冲突会显著变少。
    public func runOnce(pageLimit: Int = 200, pushLimit: Int = 20) async -> SyncRunSummary {
        var summary = SyncRunSummary()
        do {
            summary.pull = try await pullAllPages(pageLimit: pageLimit)
        } catch SyncError.cursorExpired {
            // 服务端 410：游标早于裁剪窗口，清空事实层（保留 outbox/blobs）后全量重拉。
            do {
                _ = try database.prepareFullResync()
                summary.pull = try await pullAllPages(pageLimit: pageLimit)
            } catch {
                summary.pullErrorKind = Self.classify(error)
                summary.pullError = String(describing: error)
                return summary
            }
        } catch {
            summary.pullErrorKind = Self.classify(error)
            summary.pullError = String(describing: error)
            return summary
        }
        do {
            summary.push = try await pushAllBatches(limit: pushLimit)
        } catch {
            summary.pushErrorKind = Self.classify(error)
            summary.pushError = String(describing: error)
        }
        return summary
    }

    private func pullAllPages(pageLimit: Int, maxPages: Int = 20) async throws -> PullSummary {
        var totalApplied = 0
        var lastNextSince = 0
        var hasMore = false
        for _ in 0..<maxPages {
            let page = try await pullOnce(pageLimit: pageLimit)
            totalApplied += page.applied
            lastNextSince = page.nextSince
            hasMore = page.hasMore
            if !page.hasMore || page.applied == 0 {
                break
            }
        }
        return PullSummary(applied: totalApplied, nextSince: lastNextSince, hasMore: hasMore)
    }

    private func pushAllBatches(limit: Int, maxBatches: Int = 10) async throws -> PushSummary {
        var totalAttempted = 0
        var totalApplied = 0
        var totalConflicts = 0
        var totalRetried = 0
        for _ in 0..<maxBatches {
            let batch = try await pushOnce(limit: limit)
            totalAttempted += batch.attempted
            totalApplied += batch.applied
            totalConflicts += batch.conflicts
            totalRetried += batch.retried
            // 没有剩余项或本批全部进入退避时立即收手，避免死循环。
            if batch.attempted < limit || (batch.applied == 0 && batch.conflicts == 0) {
                break
            }
        }
        return PushSummary(
            attempted: totalAttempted,
            applied: totalApplied,
            conflicts: totalConflicts,
            retried: totalRetried
        )
    }

    // MARK: 拉

    /// 拉一轮：取一页变更 → 补正文 → 事务落库 → 推进水位。
    ///
    /// 顺序必须是「先落库、再推进水位」：如果先推进水位再落库，
    /// 中途崩溃就会永久丢掉这批变更。
    @discardableResult
    public func pullOnce(pageLimit: Int = 200) async throws -> PullSummary {
        let state = try syncState.current()
        let page = try await transport.fetchChanges(since: state.seq, limit: pageLimit)

        guard !page.changes.isEmpty else {
            if page.nextSeq > state.seq {
                try syncState.advanceSeq(to: page.nextSeq)
            }
            try syncState.recordPull()
            return PullSummary(applied: 0, nextSince: max(state.seq, page.nextSeq), hasMore: page.hasMore)
        }

        // 按 seq 顺序归并同一页内同一实体的最终操作：
        // 若同一条 memo 先 delete 后 upsert（恢复），最终状态是 upsert，绝不能在 hydrate 后再被墓碑覆盖。
        let orderedChanges = page.changes.sorted { $0.seq < $1.seq }
        var latestMemoChange: [String: (op: String, version: Int)] = [:]
        var latestRelationOp: [String: String] = [:]
        for change in orderedChanges {
            switch change.entity {
            case "memo":
                latestMemoChange[change.entityId] = (change.op, change.version)
            case "relation":
                latestRelationOp[change.entityId] = change.op
            default:
                break
            }
        }

        // 拉回 memo 与 relation 正文；单次 hydrate 服务端上限 200 id，按 180 分片。
        let memoIDs = latestMemoChange
            .compactMap { $0.value.op != "delete" ? $0.key : nil }
            .sorted()
        let relationIDs = latestRelationOp
            .compactMap { $0.value != "delete" ? $0.key : nil }
            .sorted()

        for chunk in Self.chunked(memoIDs, size: 180) {
            let hydration = try await transport.hydrate(HydrateRequest(memoIds: chunk))
            try remoteApply.apply(memos: hydration.memos)
            try remoteApply.apply(relations: hydration.relations)
        }
        for chunk in Self.chunked(relationIDs, size: 180) {
            let hydration = try await transport.hydrate(HydrateRequest(relationIds: chunk))
            try remoteApply.apply(relations: hydration.relations)
        }

        // 删除也是变更：服务端 hydrate 不会返回已删除的行，这里按最终状态落墓碑/删关系。
        let deletedMemos = latestMemoChange
            .compactMap { $0.value.op == "delete" ? (id: $0.key, version: $0.value.version) : nil }
            .sorted { $0.id < $1.id }
        if !deletedMemos.isEmpty {
            try markDeleted(memos: deletedMemos)
        }

        let deletedRelationMemoIDs = latestRelationOp
            .compactMap { $0.value == "delete" ? $0.key : nil }
            .sorted()
        if !deletedRelationMemoIDs.isEmpty {
            try deleteRelations(memoIDs: deletedRelationMemoIDs)
        }

        try syncState.advanceSeq(to: page.nextSeq)
        try syncState.recordPull()
        return PullSummary(
            applied: page.changes.count,
            nextSince: page.nextSeq,
            hasMore: page.hasMore
        )
    }

    /// 服务端说这条没了：本地落墓碑（保留行，等 30 天清理），版本号对齐服务端而不盲目自增。
    private func markDeleted(memos: [(id: String, version: Int)]) throws {
        try database.write { db in
            let nowString = ISOTimestamp.now().string
            for entry in memos {
                try db.execute(
                    sql: """
                        UPDATE memos
                        SET status = 'trashed',
                            deleted_at = COALESCE(deleted_at, ?),
                            version = MAX(version, ?)
                        WHERE id = ?
                        """,
                    arguments: [nowString, entry.version, entry.id]
                )
            }
        }
    }

    /// 服务端删除关系行（如删除评论）：清理本地 `memo_relations` 防止孤儿关系残留。
    private func deleteRelations(memoIDs: [String]) throws {
        try database.write { db in
            for memoID in memoIDs {
                try db.execute(
                    sql: "DELETE FROM memo_relations WHERE memo_id = ?",
                    arguments: [memoID]
                )
            }
        }
    }

    // MARK: 推

    /// 推一轮：取一批 outbox → 上送 → 按结果删行 / 退避 / LWW 覆盖。
    @discardableResult
    public func pushOnce(limit: Int = 20) async throws -> PushSummary {
        let batch = try outbox.nextBatch(limit: limit)
        guard !batch.isEmpty else {
            return PushSummary(attempted: 0, applied: 0, conflicts: 0, retried: 0)
        }

        let operations = batch.map(Self.operation(from:))
        let response = try await transport.push(PushRequest(operations: operations))

        var applied = 0
        var conflicts = 0
        var retried = 0

        let resultsByKey = Dictionary(uniqueKeysWithValues: response.results.map { ($0.idempotencyKey, $0) })
        for item in batch {
            guard let result = resultsByKey[item.idempotencyKey] else {
                // 服务端没回这条：当失败处理，别把操作丢了。
                try outbox.recordFailure(id: item.id)
                retried += 1
                continue
            }
            switch result.status {
            case "applied", "duplicate":
                if item.entity == .relation,
                   item.op == .create,
                   let serverID = result.serverEntityId,
                   !serverID.isEmpty,
                   serverID != item.entityId
                {
                    try MemoCommentStore(database: database, userId: "")
                        .reconcileCommentID(localID: item.entityId, serverID: serverID)
                }
                try outbox.complete(id: item.id)
                applied += 1
            case "conflict":
                // LWW：服务端赢，覆盖本地后删掉 outbox 行（§4.5）。
                if let serverMemo = result.serverMemo {
                    try remoteApply.apply(memos: [serverMemo])
                }
                try outbox.complete(id: item.id)
                conflicts += 1
            default:
                try outbox.recordFailure(id: item.id)
                retried += 1
            }
        }

        try syncState.recordPush()
        return PushSummary(
            attempted: batch.count,
            applied: applied,
            conflicts: conflicts,
            retried: retried
        )
    }

    /// JSONValue 是个封闭枚举，这里就地取值，避免为同步层给模型加一堆便利属性。
    private static func stringValue(_ value: JSONValue?) -> String? {
        if case let .string(text) = value { return text }
        return nil
    }

    private static func intValue(_ value: JSONValue?) -> Int? {
        if case let .int(number) = value { return number }
        if case let .double(number) = value { return Int(number) }
        return nil
    }

    private static func chunked(_ items: [String], size: Int) -> [[String]] {
        guard !items.isEmpty, size > 0 else { return [] }
        var chunks: [[String]] = []
        var offset = 0
        while offset < items.count {
            let end = min(offset + size, items.count)
            chunks.append(Array(items[offset..<end]))
            offset = end
        }
        return chunks
    }

    private static func operation(from item: OutboxItem) -> PushOperation {
        PushOperation(
            idempotencyKey: item.idempotencyKey,
            op: item.op.rawValue,
            entity: item.entity.rawValue,
            entityId: item.entityId,
            clientId: Self.stringValue(item.payload["client_id"]) ?? item.entityId,
            expectedVersion: Self.intValue(item.payload["expected_version"]),
            payload: item.payload
        )
    }
    private static func classify(_ error: any Error) -> SyncFailureKind {
        if error is CancellationError {
            return .cancelled
        }
        if let syncError = error as? SyncError {
            switch syncError {
            case .unauthorized: return .unauthorized
            case .retryable: return .retryable
            case .cursorExpired: return .cursorExpired
            }
        }
        if let apiError = error as? FlareMoAPIError {
            switch apiError {
            case .unauthorized, .notAuthenticated: return .unauthorized
            case .transport: return .retryable
            default: return .other
            }
        }
        return .other
    }
}

// MARK: - 结果

/// 同步失败的结构化分类，供 UI 层精确映射文案与动作（避免对 debugDescription 做子串匹配）。
public enum SyncFailureKind: Sendable, Equatable {
    case unauthorized
    case retryable
    case cursorExpired
    case cancelled
    case other
}

public struct PullSummary: Sendable, Equatable {
    public var applied: Int
    public var nextSince: Int
    public var hasMore: Bool
}

public struct PushSummary: Sendable, Equatable {
    public var attempted: Int
    public var applied: Int
    public var conflicts: Int
    public var retried: Int
}

public struct SyncRunSummary: Sendable, Equatable {
    public var pull: PullSummary?
    public var push: PushSummary?
    public var pullError: String?
    public var pushError: String?
    public var pullErrorKind: SyncFailureKind?
    public var pushErrorKind: SyncFailureKind?

    public init() {}
}
