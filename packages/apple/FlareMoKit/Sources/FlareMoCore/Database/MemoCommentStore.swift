import Foundation
import GRDB

/// 评论的写入路径。
///
/// 服务端**没有独立的 comments 表**：一条评论就是一条完整的 `memos` 行，
/// 加上一条 `memo_relations(memo_id=评论, related_memo_id=父, type='comment')`。
/// 所以这里一次事务里要做三件事：写评论行、写关系、写两条 outbox（create memo + create relation）。
///
/// 单独成文件而不是塞进 `MemoStore`：`MemoStore` 的写路径都是「一条实体 + 一条 outbox」，
/// 评论是唯一需要两个实体配对写入的特例，混在一起会让那个类的职责变糊。
public struct MemoCommentStore: Sendable {
    public let database: AppDatabase
    /// 当前用户的 `users.id`（本地库是当前用户可见的副本，写时仍要填作者）。
    public let userId: String

    public init(database: AppDatabase, userId: String) {
        self.database = database
        self.userId = userId
    }

    /// 给 `memoID` 加一条评论，返回评论本身（它也是一条 memo）。
    @discardableResult
    public func createComment(
        memoID: String,
        content: String,
        now: ISOTimestamp = .now()
    ) throws -> Memo {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw MemoStoreError.emptyContent }
        guard trimmed.count <= MemoStore.maxContentLength else {
            throw MemoStoreError.contentTooLong(trimmed.count)
        }

        let commentID = MemoStore.canonicalID(UUIDv7.generateString())
        let nowString = now.string

        try database.write { db in
            // 父记录必须存在，否则会写出一条孤儿评论。
            guard try Memo.fetchOne(db, key: memoID) != nil else {
                throw MemoStoreError.memoNotFound(memoID)
            }

            let comment = Memo(
                id: commentID,
                userId: userId,
                teamId: nil,
                content: trimmed,
                visibility: .private,
                status: .normal,
                pinned: false,
                source: MemoStore.defaultSource,
                clientId: commentID,
                payload: .empty,
                createdAt: now,
                updatedAt: now,
                version: 1
            )
            try comment.insert(db)

            let relation = MemoRelation(
                memoId: commentID,
                relatedMemoId: memoID,
                type: .comment,
                createdAt: now,
                updatedAt: now
            )
            try relation.insert(db)

            // 单条评论 outbox：推送层直接调服务端 `POST /api/app/memos/:parentId/comments`（含 client_id 幂等）。
            try OutboxItem(
                id: UUIDv7.generateString(),
                op: .create,
                entity: .relation,
                entityId: commentID,
                payload: [
                    "parent_memo_id": .string(memoID),
                    "memo_id": .string(commentID),
                    "related_memo_id": .string(memoID),
                    "type": .string("comment"),
                    "content": .string(trimmed),
                    "client_id": .string(commentID),
                    "created_at": .string(nowString),
                ],
                idempotencyKey: commentID,
                dependsOn: nil,
                attempts: 0,
                nextAttemptAt: nil,
                createdAt: now
            ).insert(db)
        }

        guard let created = try database.read({ db in try Memo.fetchOne(db, key: commentID) }) else {
            throw MemoStoreError.memoNotFound(commentID)
        }
        return created
    }

    /// 将离线创建的本地占位评论 ID 原子替换为服务端返回的真实 ID，避免拉取同步后评论翻倍重复。
    public func reconcileCommentID(localID: String, serverID rawServerID: String) throws {
        let serverID = MemoStore.canonicalID(rawServerID)
        guard !serverID.isEmpty, localID != serverID else { return }

        try database.write { db in
            guard let localMemo = try Memo.fetchOne(db, key: localID) else { return }
            let localRelations = try MemoRelation
                .filter(Column("memo_id") == localID)
                .fetchAll(db)

            // 先删除旧占位关系与旧占位 memo，避免 `UNIQUE(user_id, client_id)` 约束冲突。
            try db.execute(sql: "DELETE FROM memo_relations WHERE memo_id = ?", arguments: [localID])
            try db.execute(sql: "DELETE FROM memos WHERE id = ?", arguments: [localID])

            if try Memo.fetchOne(db, key: serverID) == nil {
                var migrated = localMemo
                migrated.id = serverID
                try migrated.insert(db)
            }

            for relation in localRelations {
                try db.execute(
                    sql: """
                        INSERT INTO memo_relations (
                            memo_id, related_memo_id, type, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(memo_id, related_memo_id, type) DO UPDATE SET
                            created_at = excluded.created_at,
                            updated_at = excluded.updated_at
                        """,
                    arguments: [
                        serverID,
                        relation.relatedMemoId,
                        relation.type.rawValue,
                        relation.createdAt.string,
                        relation.updatedAt.string,
                    ]
                )
            }
        }
    }
}
