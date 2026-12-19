package dev.flaremo.core.network

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * 服务端增量同步契约（docs/native-clients.md §4.4），与 Apple 端
 * `Sources/FlareMoCore/Sync/SyncContract.swift` 逐字段对齐。
 */

@Serializable
data class SyncChange(
    val seq: Int,
    /** memo / attachment / article / relation */
    val entity: String,
    @SerialName("entity_id") val entityId: String,
    /** upsert / delete */
    val op: String,
    val version: Int = 1,
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class SyncChangesPage(
    val changes: List<SyncChange> = emptyList(),
    @SerialName("next_seq") val nextSeq: Int,
    @SerialName("has_more") val hasMore: Boolean = false,
)

@Serializable
data class HydrateRequest(
    @SerialName("memo_ids") val memoIds: List<String> = emptyList(),
    @SerialName("attachment_ids") val attachmentIds: List<String> = emptyList(),
    @SerialName("article_ids") val articleIds: List<String> = emptyList(),
    @SerialName("relation_ids") val relationIds: List<String> = emptyList(),
)

@Serializable
data class RemoteMemo(
    val id: String,
    @SerialName("user_id") val userId: String = "",
    @SerialName("team_id") val teamId: String? = null,
    val content: String = "",
    val visibility: String = "private",
    val status: String = "normal",
    val pinned: Boolean = false,
    val source: String = "device",
    @SerialName("client_id") val clientId: String? = null,
    val payload: JsonElement? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
    @SerialName("deleted_at") val deletedAt: String? = null,
    val version: Int = 1,
)

@Serializable
data class RemoteRelation(
    val id: String = "",
    @SerialName("memo_id") val memoId: String,
    @SerialName("related_memo_id") val relatedMemoId: String,
    val type: String = "comment",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class HydrateResponse(
    val memos: List<RemoteMemo> = emptyList(),
    val relations: List<RemoteRelation> = emptyList(),
)

@Serializable
data class PushOperation(
    val idempotencyKey: String,
    /** create / update / delete / hard_delete / create_comment */
    val op: String,
    /** memo / relation */
    val entity: String,
    val entityId: String,
    val clientId: String? = null,
    val expectedVersion: Int? = null,
    val payload: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class PushRequest(val operations: List<PushOperation>)

@Serializable
data class PushResult(
    val idempotencyKey: String,
    val status: String,
    val version: Int? = null,
    val message: String? = null,
    /** 冲突时服务端最新正文，或 `create_comment` 成功后服务端创建的真实评论行。 */
    val serverMemo: RemoteMemo? = null,
)

@Serializable
data class PushResponse(val results: List<PushResult>)
