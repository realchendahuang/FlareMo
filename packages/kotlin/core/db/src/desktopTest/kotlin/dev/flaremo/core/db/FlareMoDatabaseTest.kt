package dev.flaremo.core.db

import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * 本地库的端到端行为：建库、写入、编辑、归档、软删与撤销、FTS5/LIKE 搜索、回顾标记与去重。
 */
class FlareMoDatabaseTest {
    private val directory: File = createTempDirectory("flaremo-db-test").toFile()
    private val database = FlareMoDatabase(File(directory, "library.sqlite").absolutePath)
    private val repository = SqliteMemoRepository(database)

    @AfterTest
    fun tearDown() {
        database.close()
        directory.deleteRecursively()
    }

    @Test
    fun `新建的记录会落库并带 memos 前缀的 UUIDv7`() {
        val created = repository.create("第一条记录 #产品")
        assertEquals(1, repository.count())
        val listed = repository.list()
        assertEquals(1, listed.size)
        assertEquals(created.id, listed.first().id)
        assertEquals("第一条记录 #产品", listed.first().content)
        assertEquals(listOf("产品"), listed.first().tags)

        assertTrue(created.id.startsWith("memos/"))
        val uuidPart = created.id.removePrefix("memos/")
        assertEquals(36, uuidPart.length)
        assertEquals('7', uuidPart[14])
    }

    @Test
    fun `写入同时入队 outbox`() {
        repository.create("要同步的一条")
        assertEquals(1, repository.pendingSyncCount())
    }

    @Test
    fun `编辑记录会更新正文标签并入队 update`() {
        // 连续重复 20 次验证同毫秒内 create 与 update 恒定按 rowid 保序，杜绝随机 UUIDv7 尾数倒序 flake
        repeat(20) { idx ->
            val created = repository.create("旧正文 #$idx")
            val updated = repository.update(created.id, "新正文 #定稿", listOf("发布"))
            assertNotNull(updated)
            assertEquals("新正文 #定稿", updated.content)
            assertEquals(listOf("发布", "定稿"), updated.tags)
            val forMemo = database.outboxAll().filter { it.entityId == created.id }
            assertEquals(listOf("create", "update"), forMemo.map { it.op })
        }
    }

    @Test
    fun `置顶会改变排序并落库`() {
        val first = repository.create("先写的")
        repository.create("后写的")
        repository.setPinned(first.id, true)

        val listed = repository.list()
        assertEquals(first.id, listed.first().id, "置顶的应当排在最前")
        assertTrue(listed.first().pinned)
    }

    @Test
    fun `归档与取消归档会正确切换列表`() {
        val memo = repository.create("阶段总结 #复盘")
        repository.setArchived(memo.id, true)
        assertEquals(0, repository.list().size)
        assertEquals(1, repository.listArchived().size)
        assertTrue(repository.listArchived().single().isArchived)

        repository.setArchived(memo.id, false)
        assertEquals(1, repository.list().size)
        assertEquals(0, repository.listArchived().size)
    }

    @Test
    fun `软删后可撤销恢复且离线不残留多余 delete outbox`() {
        val memo = repository.create("会被删掉的一条")
        repository.delete(memo.id)
        assertEquals(0, repository.list().size)
        assertEquals(0, repository.count())
        assertEquals("trashed", database.memoStatus(memo.id))

        assertTrue(repository.restore(memo.id))
        assertEquals(1, repository.list().size)
        assertNull(database.memoDeletedAt(memo.id))
        assertTrue(database.outboxAll().none { it.op == "delete" })
    }

    @Test
    fun `本地搜索同时覆盖中文两字三字英文两字母与标签操作符`() {
        val a = repository.create("设计系统架构图 AI 助手 #产品")
        val b = repository.create("同步引擎离线队列测试 #工程")
        repository.setPinned(a.id, true)
        repository.setArchived(b.id, true)

        // 中文两字（LIKE 降级）
        assertEquals(listOf(a.id), repository.search("设计").map { it.id })
        // 中文三字（FTS5 trigram）
        assertEquals(listOf(a.id), repository.search("架构图").map { it.id })
        // 英文两字母（LIKE 降级，大小写不敏感）
        assertEquals(listOf(a.id), repository.search("ai").map { it.id })
        // 英文三字+ / 归档范围
        assertEquals(listOf(b.id), repository.search("in:archive 同步引擎").map { it.id })
        // 置顶 + 标签组合
        assertEquals(listOf(a.id), repository.search("is:pinned #产品").map { it.id })
        // 负向用例
        assertTrue(repository.search("完全不存在的关键词").isEmpty())
    }

    @Test
    fun `回收站列表恢复彻底删除与清空行为正确`() {
        // 1. 仅本地未同步的记录彻底删除：直接清除本地与 outbox，不再多发 hard_delete
        val localOnly = repository.create("本地未同步草稿")
        repository.delete(localOnly.id)
        assertEquals(1, repository.trashedCount())
        assertEquals(localOnly.id, repository.listTrashed().single().id)
        repository.hardDelete(localOnly.id)
        assertEquals(0, repository.trashedCount())
        assertNull(database.memoStatus(localOnly.id))
        assertTrue(database.outboxAll().none { it.entityId == localOnly.id })

        // 2. 远端已存在的记录软删后彻底删除：应入队 hard_delete
        database.applyRemoteMemos(
            listOf(
                RemoteMemoRow(
                    id = "memos/synced-trash-1",
                    content = "远端同步记录一",
                    status = "normal",
                    pinned = false,
                    source = "web",
                    tags = emptyList(),
                    payloadJson = "{}",
                    createdAt = "2026-12-01T08:00:00.000Z",
                    updatedAt = "2026-12-01T08:00:00.000Z",
                    deletedAt = null,
                    version = 1,
                ),
                RemoteMemoRow(
                    id = "memos/synced-trash-2",
                    content = "远端同步记录二",
                    status = "normal",
                    pinned = false,
                    source = "web",
                    tags = emptyList(),
                    payloadJson = "{}",
                    createdAt = "2026-12-02T08:00:00.000Z",
                    updatedAt = "2026-12-02T08:00:00.000Z",
                    deletedAt = null,
                    version = 1,
                ),
            ),
        )
        repository.delete("memos/synced-trash-1")
        repository.delete("memos/synced-trash-2")
        assertEquals(2, repository.trashedCount())

        val cleared = repository.emptyTrash()
        assertEquals(2, cleared)
        assertEquals(0, repository.trashedCount())
        val hardDeleteOps = database.outboxAll().filter { it.op == "hard_delete" }.map { it.entityId }.toSet()
        assertEquals(setOf("memos/synced-trash-1", "memos/synced-trash-2"), hardDeleteOps)

        // 3. 含评论的父记录被彻底删除 / 清空回收站后，子评论行与关系必须级联清零，绝不泄漏为孤儿记录或污染计数
        val withComments = repository.create("带评论即将清空的父记录")
        val c1 = repository.addComment(withComments.id, "第一条子评论")
        val c2 = repository.addComment(withComments.id, "第二条子评论")
        assertNotNull(c1)
        assertNotNull(c2)
        assertEquals(1, repository.count())

        repository.delete(withComments.id)
        assertEquals(0, repository.count())
        assertEquals(1, repository.trashedCount())

        assertEquals(1, repository.emptyTrash())
        assertEquals(0, repository.count(), "清空含评论父记录后总记录数必须归 0")
        assertEquals(0, repository.trashedCount())
        assertTrue(repository.list().isEmpty(), "子评论不得失去关系后冒充普通记录出现在时间线")
        assertTrue(repository.listComments(withComments.id).isEmpty())
        assertNull(database.memoStatus(c1.id), "子评论行本身也必须被级联清除")
        assertNull(database.memoStatus(c2.id))
        assertTrue(database.outboxAll().none { it.entityId == c1.id || it.entityId == c2.id })
    }

    @Test
    fun `评论读写统计与服务端 ID 替换不产生重复评论且不污染时间线`() {
        val parent = repository.create("主记录 #讨论")
        val added = repository.addComment(parent.id, "第一条离线评论")
        assertNotNull(added)

        // 评论不污染时间线或标签统计，但主记录 commentCount 准确反映数量
        assertEquals(1, repository.list().size)
        assertEquals(1, repository.list().single().commentCount)
        assertEquals(1, repository.listComments(parent.id).size)
        assertEquals("第一条离线评论", repository.listComments(parent.id).single().content)
        assertTrue(database.outboxAll().any { it.op == "create_comment" && it.entityId == added.id })

        // 服务端返回规范 ID 后替换本地占位 ID，不能产生重复评论
        database.replaceLocalCommentId(
            localCommentId = added.id,
            serverMemo = RemoteMemoRow(
                id = "memos/server-comment-900",
                content = "第一条离线评论",
                status = "normal",
                pinned = false,
                source = "android",
                tags = emptyList(),
                payloadJson = "{}",
                createdAt = added.createdAt,
                updatedAt = added.updatedAt,
                deletedAt = null,
                version = 1,
            ),
            parentMemoId = parent.id,
        )
        val afterReplace = repository.listComments(parent.id)
        assertEquals(1, afterReplace.size)
        assertEquals("memos/server-comment-900", afterReplace.single().id)
        assertEquals(1, repository.getById(parent.id)?.commentCount)
    }

    @Test
    fun `回顾候选严格排除近两天新记录按往年今日与阶梯排序并支持已读与不再提示撤销`() {
        val today = "2026-12-20"
        // 今天与昨天刚写的新记录绝不能出现在回顾流中
        database.insertMemo("memos/fresh-today", "今天刚写", emptyList(), "2026-12-20T04:00:00.000Z", "android")
        database.insertMemo("memos/fresh-yesterday", "昨天刚写", emptyList(), "2026-12-19T04:00:00.000Z", "android")
        assertTrue(repository.reviewDeck(today).isEmpty(), "不足 2 天的新记录不得进入回顾")

        // 插入往年今日 + 7 天前 + 21 天前 + 90 天前记录
        database.insertMemo("memos/on-this-day", "去年今天", emptyList(), "2025-12-20T04:00:00.000Z", "android")
        database.insertMemo("memos/days-7", "七天前记录", emptyList(), "2026-12-13T04:00:00.000Z", "android")
        database.insertMemo("memos/days-21", "二十一天前记录", emptyList(), "2026-11-29T04:00:00.000Z", "android")

        val deck = repository.reviewDeck(today)
        assertEquals(3, deck.size)
        assertEquals("memos/on-this-day", deck[0].memo.id)
        assertEquals("on_this_day", deck[0].reason)
        assertEquals("memos/days-7", deck[1].memo.id)

        repository.markReviewed("memos/on-this-day", today)
        assertEquals(1, repository.reviewedCountToday(today))
        assertEquals(listOf("memos/days-7", "memos/days-21"), repository.reviewCandidates(today).map { it.id })

        repository.unmarkReviewed("memos/on-this-day", today)
        assertEquals(0, repository.reviewedCountToday(today))
        assertEquals(3, repository.reviewCandidates(today).size)

        repository.muteFromReview("memos/days-21", today)
        assertFalse(repository.reviewCandidates(today).any { it.id == "memos/days-21" })
        repository.unmuteFromReview("memos/days-21")
        assertEquals(3, repository.reviewCandidates(today).size)
    }

    @Test
    fun `远端落库会自动合并旧版裸 UUID 本地行不产生重复`() {
        val bareId = "0199aa00-0000-7000-8000-000000000999"
        database.insertMemo(
            id = bareId,
            content = "旧版裸ID记录",
            tags = emptyList(),
            now = "2026-12-19T10:00:00.000Z",
            source = "android",
        )
        database.applyRemoteMemos(
            listOf(
                RemoteMemoRow(
                    id = "memos/$bareId",
                    content = "服务端规范ID记录",
                    status = "normal",
                    pinned = false,
                    source = "android",
                    tags = listOf("同步"),
                    payloadJson = "{}",
                    createdAt = "2026-12-19T10:00:00.000Z",
                    updatedAt = "2026-12-19T10:01:00.000Z",
                    deletedAt = null,
                    version = 2,
                ),
            ),
        )
        val listed = repository.list()
        assertEquals(1, listed.size)
        assertEquals("memos/$bareId", listed.single().id)
        assertEquals("服务端规范ID记录", listed.single().content)
        assertFalse(listed.any { it.id == bareId })
    }

    @Test
    fun `重开数据库能读回之前写的数据`() {
        repository.create("跨重启还在")
        database.close()

        val reopened = FlareMoDatabase(File(directory, "library.sqlite").absolutePath)
        try {
            val listed = SqliteMemoRepository(reopened).list()
            assertEquals(1, listed.size)
            assertEquals("跨重启还在", listed.first().content)
        } finally {
            reopened.close()
        }
    }

    @Test
    fun `搜索支持嵌套标签前缀特殊通配符转义与附件过滤`() {
        val nested = repository.create("笔记 100% 完成_测试 #读书/笔记")
        val withAttach = RemoteMemoRow(
            id = "memos/attach-1",
            content = "带附件记录",
            status = "normal",
            pinned = false,
            source = "web",
            tags = listOf("资料"),
            payloadJson = """{"attachment_ids":["att/1"]}""",
            createdAt = "2026-12-19T10:00:00.000Z",
            updatedAt = "2026-12-19T10:00:00.000Z",
            deletedAt = null,
            version = 1,
        )
        database.applyRemoteMemos(listOf(withAttach))

        // 父标签 #读书 命中子标签 #读书/笔记
        assertEquals(listOf(nested.id), repository.search("#读书").map { it.id })
        // 含 LIKE 通配符的词条精确匹配而不误命中无关记录
        assertEquals(listOf(nested.id), repository.search("100%").map { it.id })
        assertEquals(listOf(nested.id), repository.search("完成_测试").map { it.id })
        // has:attachment 操作符过滤
        assertEquals(listOf("memos/attach-1"), repository.search("has:attachment").map { it.id })
    }

    @Test
    fun `远端关系大小写归一化且支持远端删除评论关系`() {
        val parent = repository.create("父记录")
        database.applyRemoteMemos(
            listOf(
                RemoteMemoRow(
                    id = "memos/remote-comment-1",
                    content = "远端评论",
                    status = "normal",
                    pinned = false,
                    source = "web",
                    tags = emptyList(),
                    payloadJson = "{}",
                    createdAt = "2026-12-19T10:00:00.000Z",
                    updatedAt = "2026-12-19T10:00:00.000Z",
                    deletedAt = null,
                    version = 1,
                ),
            ),
        )
        database.applyRemoteRelations(
            listOf(
                RemoteRelationRow(
                    memoId = "memos/remote-comment-1",
                    relatedMemoId = parent.id,
                    type = "COMMENT",
                    createdAt = "2026-12-19T10:00:00.000Z",
                    updatedAt = "2026-12-19T10:00:00.000Z",
                ),
            ),
        )
        assertEquals(1, repository.listComments(parent.id).size)
        assertEquals(1, repository.getById(parent.id)?.commentCount)
        // 评论不污染时间线
        assertEquals(listOf(parent.id), repository.list().map { it.id })

        // 远端删除关系后，父记录评论列表与计数归零
        database.deleteRemoteRelations(listOf("memos/remote-comment-1"))
        assertTrue(repository.listComments(parent.id).isEmpty())
        assertEquals(0, repository.getById(parent.id)?.commentCount)
    }
}
