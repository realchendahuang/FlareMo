package dev.flaremo.core.db

/**
 * 同步层用的行记录。
 */
data class SyncCursor(
    val seq: Int = 0,
    val generation: Int = 0,
)

/** outbox 里的一行待上送操作。 */
data class OutboxRow(
    val id: String,
    val op: String,
    val entity: String,
    val entityId: String,
    val payload: String,
    val idempotencyKey: String,
    val attempts: Int = 0,
    val nextAttemptAt: String? = null,
    val createdAt: String = "",
)

/** hydrate 回来的 memo 行（已摊平成本地库的列）。 */
data class RemoteMemoRow(
    val id: String,
    val content: String,
    val status: String,
    val pinned: Boolean,
    val source: String,
    val tags: List<String>,
    val payloadJson: String,
    val createdAt: String,
    val updatedAt: String,
    val deletedAt: String?,
    val version: Int,
)

/** hydrate 回来的关系行（如评论关联）。 */
data class RemoteRelationRow(
    val memoId: String,
    val relatedMemoId: String,
    val type: String,
    val createdAt: String,
    val updatedAt: String,
)
