package dev.flaremo.core.sync

import dev.flaremo.core.db.FlareMoDatabase
import dev.flaremo.core.db.OutboxRow
import dev.flaremo.core.db.RemoteMemoRow
import dev.flaremo.core.db.RemoteRelationRow
import dev.flaremo.core.network.ApiError
import dev.flaremo.core.network.FlareMoJson
import dev.flaremo.core.network.HydrateRequest
import dev.flaremo.core.network.HydrateResponse
import dev.flaremo.core.network.NetworkErrorMessages
import dev.flaremo.core.network.PushOperation
import dev.flaremo.core.network.PushRequest
import dev.flaremo.core.network.PushResponse
import dev.flaremo.core.network.RemoteMemo
import dev.flaremo.core.network.RemoteRelation
import dev.flaremo.core.network.SyncTransport
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * 同步引擎（§4.4 / §4.5 / §7.5）：
 * - 拉：`since` 单调游标，同时 hydrate `memo` 与 `relation`（评论关联）
 * - 推：outbox 严格按 `(created_at, rowid)` 串行上送；`create_comment` 成功后原子替换本地占位 ID 防重复
 */
class SyncEngine(
    private val database: FlareMoDatabase,
    private val transport: SyncTransport,
) {
    suspend fun runOnce(
        pageLimit: Int = 200,
        pushLimit: Int = 20,
        maxPullPages: Int = 20,
    ): SyncRunSummary {
        var summary = SyncRunSummary()
        summary = try {
            summary.copy(pull = pullAll(pageLimit = pageLimit, maxPages = maxPullPages))
        } catch (error: ApiError.CursorExpired) {
            database.prepareFullResync()
            try {
                summary.copy(pull = pullAll(pageLimit = pageLimit, maxPages = maxPullPages))
            } catch (retryError: CancellationException) {
                throw retryError
            } catch (retryError: ApiError.Unauthorized) {
                throw retryError
            } catch (retryError: Throwable) {
                summary.copy(pullError = NetworkErrorMessages.toUserMessage(retryError))
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: ApiError.Unauthorized) {
            throw error
        } catch (error: Throwable) {
            summary.copy(pullError = NetworkErrorMessages.toUserMessage(error))
        }

        summary = try {
            summary.copy(push = pushOnce(pushLimit))
        } catch (error: CancellationException) {
            throw error
        } catch (error: ApiError.Unauthorized) {
            throw error
        } catch (error: Throwable) {
            summary.copy(pushError = NetworkErrorMessages.toUserMessage(error))
        }
        return summary
    }

    suspend fun pullAll(pageLimit: Int = 200, maxPages: Int = 20): PullSummary {
        var totalApplied = 0
        var latestSince = database.syncCursor().seq
        var hasMore = false
        for (pageIndex in 0 until maxPages) {
            val page = pullOnce(pageLimit)
            totalApplied += page.applied
            latestSince = page.nextSince
            hasMore = page.hasMore
            if (!page.hasMore || page.applied == 0) {
                break
            }
        }
        return PullSummary(applied = totalApplied, nextSince = latestSince, hasMore = hasMore)
    }

    suspend fun pullOnce(pageLimit: Int = 200): PullSummary {
        val cursor = database.syncCursor()
        val page = transport.fetchChanges(since = cursor.seq, limit = pageLimit)

        if (page.changes.isEmpty()) {
            if (page.nextSeq > cursor.seq) {
                database.advanceSeq(page.nextSeq)
            }
            database.recordPull()
            return PullSummary(
                applied = 0,
                nextSince = maxOf(cursor.seq, page.nextSeq),
                hasMore = page.hasMore,
            )
        }

        // 按 seq 顺序归并同一实体的最终操作，避免同页内「先删后恢复/更新」被后执行的删除覆写。
        val finalMemoOp = LinkedHashMap<String, String>()
        val finalRelationOp = LinkedHashMap<String, String>()
        for (change in page.changes.sortedBy { it.seq }) {
            when (change.entity) {
                "memo" -> finalMemoOp[change.entityId] = change.op
                "relation" -> finalRelationOp[change.entityId] = change.op
            }
        }

        val memoIds = finalMemoOp.filterValues { it != "delete" }.keys.toList()
        val deletedMemoIds = finalMemoOp.filterValues { it == "delete" }.keys.toList()
        val relationIds = finalRelationOp.filterValues { it != "delete" }.keys.toList()
        val deletedRelationIds = finalRelationOp.filterValues { it == "delete" }.keys.toList()

        if (memoIds.isNotEmpty()) {
            for (chunk in memoIds.chunked(180)) {
                val hydration: HydrateResponse = transport.hydrate(HydrateRequest(memoIds = chunk))
                database.applyRemoteMemos(hydration.memos.map(RemoteMemo::toRow))
                if (hydration.relations.isNotEmpty()) {
                    database.applyRemoteRelations(hydration.relations.map(RemoteRelation::toRow))
                }
            }
        }

        if (relationIds.isNotEmpty()) {
            for (chunk in relationIds.chunked(180)) {
                val hydration: HydrateResponse = transport.hydrate(HydrateRequest(relationIds = chunk))
                if (hydration.memos.isNotEmpty()) {
                    database.applyRemoteMemos(hydration.memos.map(RemoteMemo::toRow))
                }
                if (hydration.relations.isNotEmpty()) {
                    database.applyRemoteRelations(hydration.relations.map(RemoteRelation::toRow))
                }
            }
        }

        if (deletedMemoIds.isNotEmpty()) {
            database.markRemoteDeleted(deletedMemoIds, database.currentIsoTimestamp())
        }

        if (deletedRelationIds.isNotEmpty()) {
            database.deleteRemoteRelations(deletedRelationIds)
        }

        database.advanceSeq(page.nextSeq)
        database.recordPull()
        return PullSummary(
            applied = page.changes.size,
            nextSince = page.nextSeq,
            hasMore = page.hasMore,
        )
    }

    suspend fun pushOnce(limit: Int = 20): PushSummary {
        val batch = database.outboxNextBatch(limit = limit)
        if (batch.isEmpty()) {
            return PushSummary(attempted = 0, applied = 0, conflicts = 0, retried = 0)
        }

        val operations = batch.map(::operationOf)
        val response: PushResponse = try {
            transport.push(PushRequest(operations))
        } catch (error: CancellationException) {
            throw error
        } catch (error: ApiError.Unauthorized) {
            throw error
        } catch (error: Throwable) {
            batch.forEach { database.outboxRecordFailure(it.id) }
            return PushSummary(attempted = batch.size, applied = 0, conflicts = 0, retried = batch.size)
        }

        val resultsByKey = response.results.associateBy { it.idempotencyKey }
        val opsByKey = operations.associateBy { it.idempotencyKey }
        var applied = 0
        var conflicts = 0
        var retried = 0

        for (item in batch) {
            val result = resultsByKey[item.idempotencyKey]
            if (result == null) {
                database.outboxRecordFailure(item.id)
                retried += 1
                continue
            }
            when (result.status) {
                "applied", "duplicate" -> {
                    val serverMemo = result.serverMemo
                    if (item.op == "create_comment" && serverMemo != null) {
                        val parentId = (opsByKey[item.idempotencyKey]?.payload?.get("parent_memo_id") as? JsonPrimitive)
                            ?.contentOrNull
                        if (!parentId.isNullOrBlank()) {
                            database.replaceLocalCommentId(
                                localCommentId = item.entityId,
                                serverMemo = serverMemo.toRow(),
                                parentMemoId = parentId,
                            )
                        }
                    }
                    database.outboxComplete(item.id)
                    applied += 1
                }
                "conflict" -> {
                    result.serverMemo?.let { remote ->
                        database.applyRemoteMemos(listOf(remote.toRow()))
                    }
                    database.outboxComplete(item.id)
                    conflicts += 1
                }
                else -> {
                    database.outboxRecordFailure(item.id)
                    retried += 1
                }
            }
        }

        database.recordPush()
        return PushSummary(
            attempted = batch.size,
            applied = applied,
            conflicts = conflicts,
            retried = retried,
        )
    }

    private fun operationOf(item: OutboxRow): PushOperation {
        val payload = runCatching {
            FlareMoJson.parseToJsonElement(item.payload) as? JsonObject
        }.getOrNull() ?: JsonObject(emptyMap())
        val clientId = (payload["client_id"] as? JsonPrimitive)?.contentOrNull
        val expectedVersion = (payload["expected_version"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull()
        return PushOperation(
            idempotencyKey = item.idempotencyKey,
            op = item.op,
            entity = item.entity,
            entityId = item.entityId,
            clientId = clientId,
            expectedVersion = expectedVersion,
            payload = payload,
        )
    }
}

data class PullSummary(
    val applied: Int,
    val nextSince: Int,
    val hasMore: Boolean,
)

data class PushSummary(
    val attempted: Int,
    val applied: Int,
    val conflicts: Int,
    val retried: Int,
)

data class SyncRunSummary(
    val pull: PullSummary? = null,
    val push: PushSummary? = null,
    val pullError: String? = null,
    val pushError: String? = null,
)

internal fun RemoteMemo.toRow(): RemoteMemoRow {
    val payloadObject = payload as? JsonObject
    val tags = payloadObject?.get("tags")
        ?.let { element ->
            (element as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
        }
        .orEmpty()
    val normalizedStatus = status.lowercase()
    return RemoteMemoRow(
        id = id,
        content = content,
        status = if (deletedAt != null && normalizedStatus == "normal") "trashed" else normalizedStatus,
        pinned = pinned,
        source = source,
        tags = tags,
        payloadJson = payloadObject?.toString() ?: "{}",
        createdAt = createdAt,
        updatedAt = updatedAt,
        deletedAt = deletedAt,
        version = version,
    )
}

internal fun RemoteRelation.toRow(): RemoteRelationRow = RemoteRelationRow(
    memoId = memoId,
    relatedMemoId = relatedMemoId,
    type = type.lowercase(),
    createdAt = createdAt,
    updatedAt = updatedAt.ifBlank { createdAt },
)
