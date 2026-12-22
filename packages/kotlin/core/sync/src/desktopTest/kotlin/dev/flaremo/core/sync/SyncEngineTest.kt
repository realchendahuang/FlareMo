package dev.flaremo.core.sync

import dev.flaremo.core.db.FlareMoDatabase
import dev.flaremo.core.db.SqliteMemoRepository
import dev.flaremo.core.network.ApiError
import dev.flaremo.core.network.HttpSyncTransport
import dev.flaremo.core.network.HydrateRequest
import dev.flaremo.core.network.HydrateResponse
import dev.flaremo.core.network.PushRequest
import dev.flaremo.core.network.PushResponse
import dev.flaremo.core.network.PushResult
import dev.flaremo.core.network.RemoteMemo
import dev.flaremo.core.network.RemoteRelation
import dev.flaremo.core.network.SyncChange
import dev.flaremo.core.network.SyncChangesPage
import dev.flaremo.core.network.SyncTransport
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest

/**
 * 同步引擎的 JVM 单测（假传输层）。
 *
 * 覆盖六种场景：空页、落库推进水位、删除墓碑、上送成功、409 LWW 覆盖、失败退避。
 * 用假传输层而不是真实实例：单测不该依赖后端是否在跑（与 Apple 端同一原则）。
 */
class SyncEngineTest {
    private val directory: File = createTempDirectory("flaremo-sync-test").toFile()
    private val database = FlareMoDatabase(File(directory, "library.sqlite").absolutePath)
    private val repository = SqliteMemoRepository(database)
    private val transport = FakeTransport()

    @AfterTest
    fun tearDown() {
        database.close()
        directory.deleteRecursively()
    }

    @Test
    fun `空页不补正文也不推进水位`() = runTest {
        transport.pages.addLast(SyncChangesPage(changes = emptyList(), nextSeq = 0))

        val summary = SyncEngine(database, transport).pullOnce()

        assertEquals(0, summary.applied)
        assertEquals(0, summary.nextSince)
        assertEquals(0, database.syncCursor().seq)
        assertTrue(transport.hydrateCalls.isEmpty(), "没有变更就不该发 hydrate")
    }

    @Test
    fun `拉的变更落库后推进水位`() = runTest {
        transport.pages.addLast(
            SyncChangesPage(
                changes = listOf(
                    SyncChange(seq = 41, entity = "memo", entityId = "memo-a", op = "upsert"),
                    SyncChange(seq = 42, entity = "memo", entityId = "memo-b", op = "upsert"),
                ),
                nextSeq = 42,
            ),
        )
        transport.hydration = HydrateResponse(
            memos = listOf(remoteMemo("memo-a", "服务端 A"), remoteMemo("memo-b", "服务端 B")),
        )

        val summary = SyncEngine(database, transport).pullOnce()

        assertEquals(2, summary.applied)
        assertEquals(42, summary.nextSince)
        assertEquals(42, database.syncCursor().seq)
        assertEquals(listOf("memo-a", "memo-b"), transport.hydrateCalls.single().memoIds)
        asserts()

        val listed = repository.list()
        assertEquals(2, listed.size)
        assertEquals(setOf("服务端 A", "服务端 B"), listed.map { it.content }.toSet())
        assertEquals(0, repository.pendingSyncCount(), "远端落库不能产生 outbox 行")
    }

    private fun asserts() {
        assertNotNull(database.memoStatus("memo-a"))
    }

    @Test
    fun `删除变更落墓碑但不硬删行`() = runTest {
        // 第一页：先把一行同步下来。
        transport.pages.addLast(
            SyncChangesPage(
                changes = listOf(SyncChange(seq = 10, entity = "memo", entityId = "memo-x", op = "upsert")),
                nextSeq = 10,
            ),
        )
        transport.hydration = HydrateResponse(memos = listOf(remoteMemo("memo-x", "会被删")))
        val engine = SyncEngine(database, transport)
        engine.pullOnce()
        assertEquals(1, repository.count())

        // 第二页：服务端说它没了。
        transport.pages.addLast(
            SyncChangesPage(
                changes = listOf(SyncChange(seq = 11, entity = "memo", entityId = "memo-x", op = "delete")),
                nextSeq = 11,
            ),
        )
        val summary = engine.pullOnce()

        assertEquals(11, database.syncCursor().seq)
        assertEquals(0, repository.count(), "墓碑不再出现在时间线")
        assertEquals("trashed", database.memoStatus("memo-x"), "行还在，只是变墓碑")
        assertNotNull(database.memoDeletedAt("memo-x"))
        assertEquals(1, summary.applied)
    }

    @Test
    fun `上送成功删掉 outbox 行`() = runTest {
        val memo = repository.create("离线写的")
        assertEquals(1, repository.pendingSyncCount())
        val key = database.outboxAll().single().idempotencyKey
        transport.pushResponder = { request ->
            PushResponse(request.operations.map { PushResult(it.idempotencyKey, "applied", version = 1) })
        }

        val summary = SyncEngine(database, transport).pushOnce()

        assertEquals(1, summary.attempted)
        assertEquals(1, summary.applied)
        assertEquals(0, repository.pendingSyncCount())
        val operation = transport.pushRequests.single().operations.single()
        assertEquals("create", operation.op)
        assertEquals(memo.id, operation.entityId)
        assertTrue(operation.payload.toString().contains(memo.content), "create 的 body 要带正文")
    }

    @Test
    fun `409 冲突用服务端版本覆盖本地后删行`() = runTest {
        val memo = repository.create("本地的版本")
        repository.setPinned(memo.id, true) // 再入一条 update
        val key = database.outboxAll().first().idempotencyKey
        transport.pushResponder = {
            PushResponse(
                listOf(
                    PushResult(
                        idempotencyKey = key,
                        status = "conflict",
                        version = 7,
                        serverMemo = remoteMemo(memo.id, "服务端的版本", version = 7),
                    ),
                ),
            )
        }

        val summary = SyncEngine(database, transport).pushOnce(limit = 1)

        assertEquals(1, summary.conflicts)
        val listed = repository.list()
        assertEquals("服务端的版本", listed.single().content, "LWW：服务端赢")
        assertEquals(1, repository.pendingSyncCount(), "只应删掉这一条冲突行，另一条留着")
    }

    @Test
    fun `上送失败按指数退避并跳过未到时间的行`() = runTest {
        repository.create("会失败的")
        transport.pushResponder = { request ->
            PushResponse(
                request.operations.map {
                    PushResult(it.idempotencyKey, "error", message = "HTTP 500")
                },
            )
        }

        val summary = SyncEngine(database, transport).pushOnce()

        assertEquals(1, summary.retried)
        val row = database.outboxAll().single()
        assertEquals(1, row.attempts)
        assertNotNull(row.nextAttemptAt, "失败要写下次重试时间")
        assertNull(database.outboxNextBatch().firstOrNull(), "未到重试时间的行不该被取到")

        // 第二轮：同一时刻再跑，取不到这批行，不发请求。
        val second = SyncEngine(database, transport).pushOnce()
        assertEquals(0, second.attempted)
        assertNotEquals(0, repository.pendingSyncCount())
    }

    @Test
    fun `评论上送回填服务端 ID 后再拉取关系变更不产生重复评论`() = runTest {
        val parent = repository.create("带评论的主记录")
        val localComment = repository.addComment(parent.id, "离线评论内容")!!
        val commentKey = database.outboxAll().first { it.op == "create_comment" }.idempotencyKey

        transport.pushResponder = { request ->
            PushResponse(
                request.operations.map { op ->
                    if (op.idempotencyKey == commentKey) {
                        PushResult(
                            idempotencyKey = op.idempotencyKey,
                            status = "applied",
                            version = 1,
                            serverMemo = remoteMemo("memos/srv-comment-1", "离线评论内容"),
                        )
                    } else {
                        PushResult(op.idempotencyKey, "applied", version = 1)
                    }
                },
            )
        }

        val engine = SyncEngine(database, transport)
        val pushed = engine.pushOnce()
        assertEquals(2, pushed.applied)
        assertEquals(listOf("memos/srv-comment-1"), repository.listComments(parent.id).map { it.id })

        // 随后服务端下发该评论的 relation + memo 变更，列表仍应只有 1 条不重复
        transport.pages.addLast(
            SyncChangesPage(
                changes = listOf(
                    SyncChange(seq = 20, entity = "memo", entityId = "memos/srv-comment-1", op = "upsert"),
                    SyncChange(seq = 21, entity = "relation", entityId = "${parent.id}->memos/srv-comment-1", op = "upsert"),
                ),
                nextSeq = 21,
            ),
        )
        transport.hydration = HydrateResponse(
            memos = listOf(remoteMemo("memos/srv-comment-1", "离线评论内容")),
            relations = listOf(
                RemoteRelation(
                    memoId = "memos/srv-comment-1",
                    relatedMemoId = parent.id,
                    type = "COMMENT",
                ),
            ),
        )
        engine.pullOnce()

        val finalComments = repository.listComments(parent.id)
        assertEquals(1, finalComments.size)
        assertEquals("memos/srv-comment-1", finalComments.single().id)
        assertEquals(1, repository.list().size, "评论不应作为独立记录出现在时间线")
    }

    @Test
    fun `同页先删后恢复按 seq 归并保留恢复记录而不被墓碑覆写`() = runTest {
        transport.pages.addLast(
            SyncChangesPage(
                changes = listOf(
                    SyncChange(seq = 10, entity = "memo", entityId = "memos/restored-1", op = "delete"),
                    SyncChange(seq = 11, entity = "memo", entityId = "memos/restored-1", op = "upsert"),
                    SyncChange(seq = 12, entity = "memo", entityId = "memos/deleted-2", op = "upsert"),
                    SyncChange(seq = 13, entity = "memo", entityId = "memos/deleted-2", op = "delete"),
                ),
                nextSeq = 13,
            ),
        )
        // 先放一条旧的 deleted-2 在本地验证它被墓碑
        database.applyRemoteMemos(listOf(remoteMemo("memos/deleted-2", "旧内容").toRow()))
        transport.hydration = HydrateResponse(
            memos = listOf(remoteMemo("memos/restored-1", "已恢复的正文", version = 2)),
        )

        SyncEngine(database, transport).pullOnce()

        assertEquals(listOf("memos/restored-1"), transport.hydrateCalls.single().memoIds)
        assertEquals("normal", database.memoStatus("memos/restored-1"))
        assertNull(database.memoDeletedAt("memos/restored-1"))
        assertEquals("trashed", database.memoStatus("memos/deleted-2"))
        assertNotNull(database.memoDeletedAt("memos/deleted-2"))
    }

    @Test
    fun `远端 relation delete 变更清除本地评论关系且空页 nextSeq 推进游标`() = runTest {
        val parent = repository.create("父记录")
        database.applyRemoteMemos(listOf(remoteMemo("memos/c-1", "评论正文").toRow()))
        database.applyRemoteRelations(
            listOf(
                RemoteRelation(
                    memoId = "memos/c-1",
                    relatedMemoId = parent.id,
                    type = "COMMENT",
                    createdAt = "2026-12-20T01:00:00.000Z",
                ).toRow(),
            ),
        )
        assertEquals(1, repository.listComments(parent.id).size)

        transport.pages.addLast(
            SyncChangesPage(
                changes = listOf(
                    SyncChange(seq = 30, entity = "relation", entityId = "memos/c-1", op = "delete"),
                ),
                nextSeq = 30,
            ),
        )
        val engine = SyncEngine(database, transport)
        engine.pullOnce()
        assertTrue(repository.listComments(parent.id).isEmpty())
        assertEquals(30, database.syncCursor().seq)

        // 空页但 nextSeq 更大时游标仍需前进
        transport.pages.addLast(SyncChangesPage(changes = emptyList(), nextSeq = 45))
        val emptySummary = engine.pullOnce()
        assertEquals(45, emptySummary.nextSince)
        assertEquals(45, database.syncCursor().seq)
    }

    @Test
    fun `410 游标过期触发全量重建并重新拉取`() = runTest {
        database.applyRemoteMemos(listOf(remoteMemo("memos/stale", "旧库残影").toRow()))
        database.advanceSeq(99)

        var fetchCount = 0
        val resyncTransport = object : SyncTransport {
            override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage {
                fetchCount += 1
                if (fetchCount == 1) throw ApiError.CursorExpired()
                assertEquals(0, since, "全量重建后必须从 since=0 重新拉取")
                return SyncChangesPage(
                    changes = listOf(SyncChange(seq = 5, entity = "memo", entityId = "memos/fresh", op = "upsert")),
                    nextSeq = 5,
                )
            }

            override suspend fun hydrate(request: HydrateRequest) =
                HydrateResponse(memos = listOf(remoteMemo("memos/fresh", "重建后的新记录")))

            override suspend fun push(request: PushRequest) = PushResponse(emptyList())
        }

        val summary = SyncEngine(database, resyncTransport).runOnce()
        assertNull(summary.pullError)
        assertEquals(2, fetchCount)
        assertEquals(5, database.syncCursor().seq)
        assertEquals(1, database.syncCursor().generation)
        assertEquals(listOf("memos/fresh"), repository.list().map { it.id })
    }

    @Test
    fun `MemoDto 响应兼容解析并在 409 冲突时 LWW 覆写本地`() = runTest {
        val memo = repository.create("本地草稿")
        val key = database.outboxAll().single().idempotencyKey
        val serverDtoJson = """
            {
              "name": "${memo.id}",
              "content": "服务端最新 LWW 正文",
              "state": "NORMAL",
              "visibility": "PRIVATE",
              "pinned": true,
              "create_time": "2026-12-20T01:00:00.000Z",
              "update_time": "2026-12-20T03:00:00.000Z",
              "version": 5
            }
        """.trimIndent()
        val parsed = HttpSyncTransport.parseMemoResponse(serverDtoJson)
        assertNotNull(parsed)
        assertEquals("normal", parsed.status)
        assertEquals("private", parsed.visibility)
        transport.pushResponder = {
            PushResponse(listOf(PushResult(key, "conflict", version = parsed.version, serverMemo = parsed)))
        }

        val pushed = SyncEngine(database, transport).pushOnce()
        assertEquals(1, pushed.conflicts)
        val saved = repository.getById(memo.id)
        assertEquals("服务端最新 LWW 正文", saved?.content)
        assertTrue(saved?.pinned == true)
        assertEquals(listOf(memo.id), repository.list().map { it.id }, "大写 state 归一化后记录仍留在 normal 时间线")
    }
}

/** 假传输层：页面/补正文/上送结果都由测试摆好。 */
private class FakeTransport : SyncTransport {
    val pages = ArrayDeque<SyncChangesPage>()
    var hydration: HydrateResponse = HydrateResponse()
    val hydrateCalls = mutableListOf<HydrateRequest>()
    val pushRequests = mutableListOf<PushRequest>()
    var pushResponder: (PushRequest) -> PushResponse = { PushResponse(emptyList()) }

    override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage =
        pages.removeFirstOrNull() ?: SyncChangesPage(changes = emptyList(), nextSeq = since)

    override suspend fun hydrate(request: HydrateRequest): HydrateResponse {
        hydrateCalls += request
        return hydration
    }

    override suspend fun push(request: PushRequest): PushResponse {
        pushRequests += request
        return pushResponder(request)
    }
}

private fun remoteMemo(id: String, content: String, version: Int = 1) = RemoteMemo(
    id = id,
    content = content,
    createdAt = "2026-11-09T00:00:00.000Z",
    updatedAt = "2026-11-09T00:00:00.000Z",
    version = version,
)
