package dev.flaremo.core.db

import androidx.sqlite.SQLiteConnection
import androidx.sqlite.SQLiteStatement
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.MemoComment
import dev.flaremo.core.model.MemoStatus
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.model.SearchQueryParser
import dev.flaremo.core.model.SearchScope
import dev.flaremo.core.model.TagSummary
import kotlin.math.abs
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/**
 * 本地 SQLite（androidx.sqlite + BundledSQLiteDriver）。
 *
 * 所有公开方法均通过 [dbLock] 互斥，避免主线程 Compose 读取与后台同步线程写入发生 SQLiteConnection 竞态。
 * Outbox 严格按 `(created_at, rowid)` 排序，杜绝同毫秒 `create` / `update` 倒挂。
 */
class FlareMoDatabase(private val path: String) {
    private val dbLock = DbLock()
    private val connection: SQLiteConnection = BundledSQLiteDriver().open(path)
    private var ftsAvailable: Boolean = false

    init {
        dbLock.withLock {
            configure()
            migrateIfNeeded()
            createSchema()
        }
    }

    // MARK: 连接参数

    private fun configure() {
        exec("PRAGMA journal_mode=WAL")
        exec("PRAGMA synchronous=NORMAL")
        exec("PRAGMA foreign_keys=ON")
        exec("PRAGMA busy_timeout=5000")
        exec("PRAGMA temp_store=MEMORY")
    }

    /**
     * 本地库是副本（§7.7）：
     * - v2/v3 → v4 保留 `memos`/`outbox`/`sync_state`/`review_marks`/`app_settings`，仅增建新表；
     * - 其他更老版本则整库重建。
     */
    private fun migrateIfNeeded() {
        val current = queryLong("PRAGMA user_version")
        if (current != 0L && current < 2L) {
            exec("DROP TABLE IF EXISTS memos")
            exec("DROP TABLE IF EXISTS memo_relations")
            exec("DROP TABLE IF EXISTS memos_fts")
            exec("DROP TABLE IF EXISTS outbox")
            exec("DROP TABLE IF EXISTS sync_state")
            exec("DROP TABLE IF EXISTS review_marks")
            exec("DROP TABLE IF EXISTS app_settings")
        }
        exec("PRAGMA user_version=$SCHEMA_VERSION")
    }

    private fun createSchema() {
        exec(Schema.CREATE_MEMOS)
        exec(Schema.CREATE_MEMOS_TIMELINE_INDEX)
        exec(Schema.CREATE_MEMO_RELATIONS)
        exec(Schema.CREATE_MEMO_RELATIONS_PARENT_INDEX)
        exec(Schema.CREATE_OUTBOX)
        exec(Schema.CREATE_OUTBOX_ENTITY_OP_INDEX)
        exec(Schema.CREATE_SYNC_STATE)
        exec(Schema.SEED_SYNC_STATE)
        exec(Schema.CREATE_REVIEW_MARKS)
        exec(Schema.CREATE_REVIEW_MARKS_DATE_ACTION_INDEX)
        exec(Schema.CREATE_APP_SETTINGS)

        ftsAvailable = runCatching {
            exec(Schema.CREATE_MEMOS_FTS)
            val memoCount = queryLong("SELECT COUNT(*) FROM memos")
            val ftsCount = queryLong("SELECT COUNT(*) FROM memos_fts")
            if (memoCount != ftsCount) {
                rebuildFtsIndexLocked()
            }
            true
        }.getOrDefault(false)
    }

    // MARK: 时钟

    fun currentIsoTimestamp(): String = nowIso()

    fun currentEpochMillis(): Long = currentTimeMillis()

    // MARK: 读（排除评论行，评论只挂在父记录详情里）

    fun listMemos(limit: Int = 200): List<Memo> = dbLock.withLock {
        queryMemosLocked(
            sql = """
                SELECT m.id, m.content, m.pinned, m.tags, m.created_at, m.updated_at, m.status, m.deleted_at,
                       (SELECT COUNT(*) FROM memo_relations r
                        JOIN memos c ON c.id = r.memo_id
                        WHERE r.related_memo_id = m.id AND r.type = 'comment'
                          AND c.deleted_at IS NULL AND c.status != 'trashed') AS comment_count
                FROM memos m
                WHERE m.status = 'normal'
                  AND m.deleted_at IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM memo_relations r
                      WHERE r.memo_id = m.id AND r.type = 'comment'
                  )
                ORDER BY m.pinned DESC, m.created_at DESC, m.id DESC
                LIMIT ?
            """,
            bind = { it.bindInt(1, limit) },
        )
    }

    fun listArchivedMemos(limit: Int = 200): List<Memo> = dbLock.withLock {
        queryMemosLocked(
            sql = """
                SELECT m.id, m.content, m.pinned, m.tags, m.created_at, m.updated_at, m.status, m.deleted_at,
                       (SELECT COUNT(*) FROM memo_relations r
                        JOIN memos c ON c.id = r.memo_id
                        WHERE r.related_memo_id = m.id AND r.type = 'comment'
                          AND c.deleted_at IS NULL AND c.status != 'trashed') AS comment_count
                FROM memos m
                WHERE m.status = 'archived'
                  AND m.deleted_at IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM memo_relations r
                      WHERE r.memo_id = m.id AND r.type = 'comment'
                  )
                ORDER BY m.updated_at DESC, m.id DESC
                LIMIT ?
            """,
            bind = { it.bindInt(1, limit) },
        )
    }

    fun listTrashedMemos(limit: Int = 200): List<Memo> = dbLock.withLock {
        queryMemosLocked(
            sql = """
                SELECT m.id, m.content, m.pinned, m.tags, m.created_at, m.updated_at, m.status, m.deleted_at, 0
                FROM memos m
                WHERE (m.status = 'trashed' OR m.deleted_at IS NOT NULL)
                  AND NOT EXISTS (
                      SELECT 1 FROM memo_relations r
                      WHERE r.memo_id = m.id AND r.type = 'comment'
                  )
                ORDER BY COALESCE(m.deleted_at, m.updated_at) DESC, m.id DESC
                LIMIT ?
            """,
            bind = { it.bindInt(1, limit) },
        )
    }

    fun getMemo(id: String): Memo? = dbLock.withLock {
        for (candidate in idCandidates(id)) {
            val found = queryMemosLocked(
                sql = """
                    SELECT m.id, m.content, m.pinned, m.tags, m.created_at, m.updated_at, m.status, m.deleted_at,
                           (SELECT COUNT(*) FROM memo_relations r
                            JOIN memos c ON c.id = r.memo_id
                            WHERE r.related_memo_id = m.id AND r.type = 'comment'
                              AND c.deleted_at IS NULL AND c.status != 'trashed') AS comment_count
                    FROM memos m
                    WHERE m.id = ?
                    LIMIT 1
                """,
                bind = { it.bindText(1, candidate) },
            ).firstOrNull()
            if (found != null) return@withLock found
        }
        null
    }

    fun countMemos(): Int = dbLock.withLock {
        queryLong(
            """
            SELECT COUNT(*) FROM memos m
            WHERE m.status = 'normal' AND m.deleted_at IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM memo_relations r
                  WHERE r.memo_id = m.id AND r.type = 'comment'
              )
            """,
        ).toInt()
    }

    fun countArchivedMemos(): Int = dbLock.withLock {
        queryLong(
            """
            SELECT COUNT(*) FROM memos m
            WHERE m.status = 'archived' AND m.deleted_at IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM memo_relations r
                  WHERE r.memo_id = m.id AND r.type = 'comment'
              )
            """,
        ).toInt()
    }

    fun countTrashedMemos(): Int = dbLock.withLock {
        queryLong(
            """
            SELECT COUNT(*) FROM memos m
            WHERE (m.status = 'trashed' OR m.deleted_at IS NOT NULL)
              AND NOT EXISTS (
                  SELECT 1 FROM memo_relations r
                  WHERE r.memo_id = m.id AND r.type = 'comment'
              )
            """,
        ).toInt()
    }

    fun pendingOutboxCount(): Int = dbLock.withLock {
        queryLong("SELECT COUNT(*) FROM outbox").toInt()
    }

    fun listTags(): List<TagSummary> = dbLock.withLock {
        val statement = connection.prepare(
            """
            SELECT m.tags FROM memos m
            WHERE m.status = 'normal' AND m.deleted_at IS NULL AND m.tags != ''
              AND NOT EXISTS (
                  SELECT 1 FROM memo_relations r
                  WHERE r.memo_id = m.id AND r.type = 'comment'
              )
            """,
        )
        val counts = LinkedHashMap<String, Int>()
        try {
            while (statement.step()) {
                val raw = statement.getText(0)
                if (raw.isEmpty()) continue
                for (tag in raw.split('\n')) {
                    val trimmed = tag.trim()
                    if (trimmed.isNotEmpty()) {
                        counts[trimmed] = (counts[trimmed] ?: 0) + 1
                    }
                }
            }
        } finally {
            statement.close()
        }
        counts.entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
            .map { TagSummary(name = it.key, count = it.value) }
    }

    /**
     * 本地搜索（对齐 §7.4）：
     * - 支持 `is:pinned`、`in:timeline|archive|trash`、`#tag` / `tag:foo`
     * - >=3 字符词条走 FTS5 `trigram`（若可用），<3 字符（中文 1-2 字 / 英文 2 字母）降级 `LIKE`
     */
    fun searchMemos(
        query: String,
        tag: String? = null,
        limit: Int = 200,
    ): List<Memo> = dbLock.withLock {
        val parsed = SearchQueryParser.parse(query)
        val requiredTags = buildList {
            if (!tag.isNullOrBlank()) add(tag.trim().trimStart('#'))
            addAll(parsed.tags)
        }.distinct()

        val bindings = mutableListOf<(SQLiteStatement, Int) -> Unit>()
        val sql = buildSearchSqlLocked(
            parsed = parsed,
            requiredTags = requiredTags,
            allowFts = ftsAvailable,
            bindings = bindings,
        )
        runCatching {
            queryMemosLocked(sql) { stmt ->
                bindings.forEachIndexed { idx, binder -> binder(stmt, idx + 1) }
                stmt.bindInt(bindings.size + 1, limit)
            }
        }.getOrElse {
            val fallbackBindings = mutableListOf<(SQLiteStatement, Int) -> Unit>()
            val fallbackSql = buildSearchSqlLocked(
                parsed = parsed,
                requiredTags = requiredTags,
                allowFts = false,
                bindings = fallbackBindings,
            )
            queryMemosLocked(fallbackSql) { stmt ->
                fallbackBindings.forEachIndexed { idx, binder -> binder(stmt, idx + 1) }
                stmt.bindInt(fallbackBindings.size + 1, limit)
            }
        }
    }

    private fun buildSearchSqlLocked(
        parsed: dev.flaremo.core.model.ParsedSearchQuery,
        requiredTags: List<String>,
        allowFts: Boolean,
        bindings: MutableList<(SQLiteStatement, Int) -> Unit>,
    ): String {
        val whereClauses = mutableListOf(
            "NOT EXISTS (SELECT 1 FROM memo_relations r WHERE r.memo_id = m.id AND r.type = 'comment')",
        )

        when (parsed.scope) {
            SearchScope.ACTIVE_AND_ARCHIVED -> {
                whereClauses += "m.status IN ('normal', 'archived') AND m.deleted_at IS NULL"
            }
            SearchScope.TIMELINE -> {
                whereClauses += "m.status = 'normal' AND m.deleted_at IS NULL"
            }
            SearchScope.ARCHIVE -> {
                whereClauses += "m.status = 'archived' AND m.deleted_at IS NULL"
            }
            SearchScope.TRASH -> {
                whereClauses += "(m.status = 'trashed' OR m.deleted_at IS NOT NULL)"
            }
        }

        if (parsed.pinnedOnly) whereClauses += "m.pinned = 1"
        if (parsed.hasAttachmentOnly) whereClauses += "m.payload LIKE '%attachment%'"

        for (requiredTag in requiredTags) {
            val escaped = escapeLike(requiredTag.lowercase())
            whereClauses += "(LOWER('\n' || m.tags || '\n') LIKE ? ESCAPE '\\' OR LOWER('\n' || m.tags || '\n') LIKE ? ESCAPE '\\')"
            bindings += { stmt, idx -> stmt.bindText(idx, "%\n$escaped\n%") }
            bindings += { stmt, idx -> stmt.bindText(idx, "%\n$escaped/%") }
        }

        for (term in parsed.terms) {
            val useFts = allowFts && term.length >= 3 && !term.all { !it.isLetterOrDigit() }
            if (useFts) {
                val ftsLiteral = "\"${term.replace("\"", "\"\"")}\""
                whereClauses += "m.id IN (SELECT memo_id FROM memos_fts WHERE memos_fts MATCH ?)"
                bindings += { stmt, idx -> stmt.bindText(idx, ftsLiteral) }
            } else {
                val likePattern = "%${escapeLike(term.lowercase())}%"
                whereClauses += "(LOWER(m.content) LIKE ? ESCAPE '\\' OR LOWER(m.tags) LIKE ? ESCAPE '\\')"
                bindings += { stmt, idx -> stmt.bindText(idx, likePattern) }
                bindings += { stmt, idx -> stmt.bindText(idx, likePattern) }
            }
        }

        return """
            SELECT m.id, m.content, m.pinned, m.tags, m.created_at, m.updated_at, m.status, m.deleted_at,
                   (SELECT COUNT(*) FROM memo_relations r
                    JOIN memos c ON c.id = r.memo_id
                    WHERE r.related_memo_id = m.id AND r.type = 'comment'
                      AND c.deleted_at IS NULL AND c.status != 'trashed') AS comment_count
            FROM memos m
            WHERE ${whereClauses.joinToString(" AND ")}
            ORDER BY m.pinned DESC, m.created_at DESC, m.id DESC
            LIMIT ?
        """
    }

    // MARK: 评论（`memo_relations`）

    fun listComments(parentMemoId: String): List<MemoComment> = dbLock.withLock {
        val sql = """
            SELECT c.id, r.related_memo_id, c.content, c.created_at, c.updated_at
            FROM memo_relations r
            JOIN memos c ON c.id = r.memo_id
            WHERE r.related_memo_id = ?
              AND r.type = 'comment'
              AND c.deleted_at IS NULL
              AND c.status != 'trashed'
            ORDER BY c.created_at ASC, c.id ASC
        """
        val stmt = connection.prepare(sql)
        try {
            stmt.bindText(1, parentMemoId)
            val result = mutableListOf<MemoComment>()
            while (stmt.step()) {
                result += MemoComment(
                    id = stmt.getText(0),
                    parentMemoId = stmt.getText(1),
                    content = stmt.getText(2),
                    createdAt = stmt.getText(3),
                    updatedAt = stmt.getText(4),
                )
            }
            result
        } finally {
            stmt.close()
        }
    }

    /**
     * 新增一条本地评论：
     * 写本地占位 `memos` 行 + `memo_relations(type='comment')` + 单条 `create_comment` outbox 行。
     * 上送成功拿到服务端真实 ID 后由 [replaceLocalCommentId] 原子替换，绝不产生双份重复评论。
     */
    fun addComment(
        parentMemoId: String,
        content: String,
        source: String = "android",
    ): MemoComment = dbLock.withLock {
        val commentId = "memos/${Ids.uuidV7()}"
        val now = nowIso()
        val clientId = commentId.removePrefix("memos/")
        val storedPayload = buildJsonObject {
            put("client_id", clientId)
        }
        val outboxPayload = buildJsonObject {
            put("parent_memo_id", parentMemoId)
            put("content", content)
            put("client_id", clientId)
        }

        exec("BEGIN IMMEDIATE")
        try {
            val insMemo = connection.prepare(
                """
                INSERT INTO memos (
                    id, content, status, pinned, source, tags, payload,
                    created_at, updated_at, deleted_at, version
                ) VALUES (?, ?, 'normal', 0, ?, '', ?, ?, ?, NULL, 1)
                """,
            )
            try {
                insMemo.bindText(1, commentId)
                insMemo.bindText(2, content)
                insMemo.bindText(3, source)
                insMemo.bindText(4, storedPayload.toString())
                insMemo.bindText(5, now)
                insMemo.bindText(6, now)
                insMemo.step()
            } finally {
                insMemo.close()
            }

            val insRel = connection.prepare(
                """
                INSERT OR REPLACE INTO memo_relations (
                    memo_id, related_memo_id, type, created_at, updated_at
                ) VALUES (?, ?, 'comment', ?, ?)
                """,
            )
            try {
                insRel.bindText(1, commentId)
                insRel.bindText(2, parentMemoId)
                insRel.bindText(3, now)
                insRel.bindText(4, now)
                insRel.step()
            } finally {
                insRel.close()
            }

            enqueueOutbox(
                op = "create_comment",
                entity = "relation",
                entityId = commentId,
                payload = outboxPayload.toString(),
                idempotencyKey = commentId,
                createdAt = now,
            )
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }

        MemoComment(
            id = commentId,
            parentMemoId = parentMemoId,
            content = content,
            createdAt = now,
            updatedAt = now,
        )
    }

    /**
     * 服务端创建评论成功后，把本地占位 ID 原子替换为服务端真实 `memos/<server-uuid>`，
     * 避免下次同步拉回服务端行时同一评论出现两条。
     */
    fun replaceLocalCommentId(
        localCommentId: String,
        serverMemo: RemoteMemoRow,
        parentMemoId: String,
    ): Unit = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            if (localCommentId != serverMemo.id) {
                val delRel = connection.prepare(
                    "DELETE FROM memo_relations WHERE memo_id = ? AND related_memo_id = ? AND type = 'comment'",
                )
                try {
                    delRel.bindText(1, localCommentId)
                    delRel.bindText(2, parentMemoId)
                    delRel.step()
                } finally {
                    delRel.close()
                }
                val delMemo = connection.prepare("DELETE FROM memos WHERE id = ?")
                try {
                    delMemo.bindText(1, localCommentId)
                    delMemo.step()
                } finally {
                    delMemo.close()
                }
                if (ftsAvailable) {
                    val delFts = connection.prepare("DELETE FROM memos_fts WHERE memo_id = ?")
                    try {
                        delFts.bindText(1, localCommentId)
                        delFts.step()
                    } finally {
                        delFts.close()
                    }
                }
            }

            val upsertMemo = connection.prepare(
                """
                INSERT INTO memos (
                    id, content, status, pinned, source, tags, payload,
                    created_at, updated_at, deleted_at, version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    content = excluded.content,
                    status = excluded.status,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at,
                    version = excluded.version
                """,
            )
            try {
                upsertMemo.bindText(1, serverMemo.id)
                upsertMemo.bindText(2, serverMemo.content)
                upsertMemo.bindText(3, serverMemo.status)
                upsertMemo.bindInt(4, if (serverMemo.pinned) 1 else 0)
                upsertMemo.bindText(5, serverMemo.source)
                upsertMemo.bindText(6, serverMemo.tags.joinToString("\n"))
                upsertMemo.bindText(7, serverMemo.payloadJson)
                upsertMemo.bindText(8, serverMemo.createdAt)
                upsertMemo.bindText(9, serverMemo.updatedAt)
                if (serverMemo.deletedAt == null) upsertMemo.bindNull(10) else upsertMemo.bindText(10, serverMemo.deletedAt)
                upsertMemo.bindInt(11, serverMemo.version)
                upsertMemo.step()
            } finally {
                upsertMemo.close()
            }

            val upsertRel = connection.prepare(
                """
                INSERT OR REPLACE INTO memo_relations (
                    memo_id, related_memo_id, type, created_at, updated_at
                ) VALUES (?, ?, 'comment', ?, ?)
                """,
            )
            try {
                upsertRel.bindText(1, serverMemo.id)
                upsertRel.bindText(2, parentMemoId)
                upsertRel.bindText(3, serverMemo.createdAt)
                upsertRel.bindText(4, serverMemo.updatedAt)
                upsertRel.step()
            } finally {
                upsertRel.close()
            }

            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    fun applyRemoteRelations(relations: List<RemoteRelationRow>): Unit = dbLock.withLock {
        if (relations.isEmpty()) return@withLock
        exec("BEGIN IMMEDIATE")
        try {
            val stmt = connection.prepare(
                """
                INSERT OR REPLACE INTO memo_relations (
                    memo_id, related_memo_id, type, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?)
                """,
            )
            try {
                for (rel in relations) {
                    stmt.bindText(1, rel.memoId)
                    stmt.bindText(2, rel.relatedMemoId)
                    stmt.bindText(3, rel.type.lowercase())
                    stmt.bindText(4, rel.createdAt)
                    stmt.bindText(5, rel.updatedAt)
                    stmt.step()
                    stmt.reset()
                    stmt.clearBindings()
                }
            } finally {
                stmt.close()
            }
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    /** 删除服务端已移除的关联关系（`sync_changes` 中 `entity='relation'` 的 `entity_id` 即子记录 `memo_id`）。 */
    fun deleteRemoteRelations(memoIds: List<String>): Unit = dbLock.withLock {
        if (memoIds.isEmpty()) return@withLock
        exec("BEGIN IMMEDIATE")
        try {
            val stmt = connection.prepare("DELETE FROM memo_relations WHERE memo_id = ?")
            try {
                for (rawId in memoIds) {
                    for (candidate in idCandidates(rawId)) {
                        stmt.bindText(1, candidate)
                        stmt.step()
                        stmt.reset()
                        stmt.clearBindings()
                    }
                }
            } finally {
                stmt.close()
            }
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    // MARK: 今日回顾（严格遵循 >= 2 天门槛 + 往年今日 + [7, 21, 60, 150, 300] 天阶梯，上限 7 条）

    fun reviewDeck(todayDate: String, limit: Int = 7): List<ReviewEntry> = dbLock.withLock {
        val raw = queryMemosLocked(
            sql = """
                SELECT m.id, m.content, m.pinned, m.tags, m.created_at, m.updated_at, m.status, m.deleted_at, 0
                FROM memos m
                WHERE m.status = 'normal'
                  AND m.deleted_at IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM memo_relations r
                      WHERE r.memo_id = m.id AND r.type = 'comment'
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM review_marks rm
                      WHERE rm.memo_id = m.id AND rm.action = 'muted'
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM review_marks rm
                      WHERE rm.memo_id = m.id AND rm.review_date = ? AND rm.action = 'reviewed'
                  )
                ORDER BY m.created_at ASC, m.id ASC
                LIMIT 500
            """,
            bind = { it.bindText(1, todayDate) },
        )

        val monthDay = if (todayDate.length >= 10) todayDate.substring(5, 10) else ""
        val ladderDays = listOf(7L, 21L, 60L, 150L, 300L)

        data class Scored(val memo: Memo, val bucket: Int, val distance: Long, val reason: String)

        val eligible = raw.mapNotNull { memo ->
            val createdLocal = isoToLocalDate(memo.createdAt)
            val ageDays = daysBetweenLocalDates(createdLocal, todayDate)
            // 硬性规则（orbital/DECISIONS.md）：今天与昨天（<2 天）绝不算回顾
            if (ageDays < 2L) return@mapNotNull null

            val isOnThisDay = monthDay.isNotEmpty() &&
                createdLocal.length >= 10 &&
                createdLocal.substring(5, 10) == monthDay &&
                ageDays >= 360L
            if (isOnThisDay) {
                return@mapNotNull Scored(memo = memo, bucket = 0, distance = 0L, reason = "on_this_day")
            }

            val nearestMilestone = ladderDays.minByOrNull { abs(ageDays - it) } ?: 7L
            val distance = abs(ageDays - nearestMilestone)
            val tolerance = when (nearestMilestone) {
                7L -> 2L
                21L -> 4L
                60L -> 8L
                150L -> 15L
                else -> 25L
            }
            if (distance <= tolerance) {
                Scored(memo = memo, bucket = 1, distance = distance, reason = "ladder_${nearestMilestone}d")
            } else {
                Scored(memo = memo, bucket = 2, distance = distance, reason = "memory")
            }
        }

        eligible
            .sortedWith(
                compareBy<Scored>(
                    { it.bucket },
                    { it.distance },
                    { (it.memo.id + todayDate).hashCode() },
                ),
            )
            .take(limit.coerceIn(1, 7))
            .map { ReviewEntry(memo = it.memo, reason = it.reason, reviewed = false) }
    }

    fun reviewCandidates(todayDate: String, limit: Int = 7): List<Memo> =
        reviewDeck(todayDate = todayDate, limit = limit).map { it.memo }

    fun markReview(memoId: String, reviewDate: String, action: String): Unit = dbLock.withLock {
        val now = nowIso()
        val effectiveDate = if (action == "muted") "all" else reviewDate
        val stmt = connection.prepare(
            """
            INSERT OR REPLACE INTO review_marks (memo_id, review_date, action, updated_at)
            VALUES (?, ?, ?, ?)
            """,
        )
        try {
            stmt.bindText(1, memoId)
            stmt.bindText(2, effectiveDate)
            stmt.bindText(3, action)
            stmt.bindText(4, now)
            stmt.step()
        } finally {
            stmt.close()
        }
    }

    fun clearReviewMark(memoId: String, reviewDate: String, action: String): Unit = dbLock.withLock {
        val effectiveDate = if (action == "muted") "all" else reviewDate
        val stmt = connection.prepare(
            "DELETE FROM review_marks WHERE memo_id = ? AND review_date = ? AND action = ?",
        )
        try {
            stmt.bindText(1, memoId)
            stmt.bindText(2, effectiveDate)
            stmt.bindText(3, action)
            stmt.step()
        } finally {
            stmt.close()
        }
    }

    fun reviewedCount(reviewDate: String): Int = dbLock.withLock {
        val stmt = connection.prepare(
            "SELECT COUNT(*) FROM review_marks WHERE review_date = ? AND action = 'reviewed'",
        )
        try {
            stmt.bindText(1, reviewDate)
            if (stmt.step()) stmt.getInt(0) else 0
        } finally {
            stmt.close()
        }
    }

    // MARK: 写（本地动作 = 实体 + FTS + outbox 一个事务）

    fun insertMemo(
        id: String,
        content: String,
        tags: List<String>,
        now: String,
        source: String,
    ) = dbLock.withLock {
        val normalizedTags = tags.map { it.trim().trimStart('#') }.filter { it.isNotEmpty() }.distinct()
        val payload = buildJsonObject {
            put("id", id)
            put("content", content)
            put("visibility", "private")
            put("source", source)
            put("created_at", now)
            put("updated_at", now)
            putJsonObject("payload") {
                put("client_id", id.removePrefix("memos/"))
                if (normalizedTags.isNotEmpty()) {
                    putJsonArray("tags") { normalizedTags.forEach { add(it) } }
                }
            }
        }
        val storedPayload = buildJsonObject {
            put("client_id", id.removePrefix("memos/"))
            if (normalizedTags.isNotEmpty()) {
                putJsonArray("tags") { normalizedTags.forEach { add(it) } }
            }
        }

        exec("BEGIN IMMEDIATE")
        try {
            val insert = connection.prepare(
                """
                INSERT INTO memos (
                    id, content, status, pinned, source, tags, payload,
                    created_at, updated_at, deleted_at, version
                ) VALUES (?, ?, 'normal', 0, ?, ?, ?, ?, ?, NULL, 1)
                """,
            )
            try {
                insert.bindText(1, id)
                insert.bindText(2, content)
                insert.bindText(3, source)
                insert.bindText(4, normalizedTags.joinToString("\n"))
                insert.bindText(5, storedPayload.toString())
                insert.bindText(6, now)
                insert.bindText(7, now)
                insert.step()
            } finally {
                insert.close()
            }

            upsertFtsLocked(id, content, normalizedTags.joinToString(" "))

            enqueueOutbox(
                op = "create",
                entity = "memo",
                entityId = id,
                payload = payload.toString(),
                idempotencyKey = id,
                createdAt = now,
            )
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    fun updateMemo(
        id: String,
        content: String,
        tags: List<String>,
        now: String = nowIso(),
    ): Memo? = dbLock.withLock {
        val normalizedTags = tags.map { it.trim().trimStart('#') }.filter { it.isNotEmpty() }.distinct()
        exec("BEGIN IMMEDIATE")
        try {
            val version = queryMemoVersion(id)
            if (version == null) {
                exec("ROLLBACK")
                return@withLock null
            }
            val storedPayload = buildJsonObject {
                putJsonArray("tags") { normalizedTags.forEach { add(it) } }
            }
            val update = connection.prepare(
                """
                UPDATE memos
                SET content = ?, tags = ?, payload = ?, updated_at = ?, version = version + 1
                WHERE id = ?
                """,
            )
            try {
                update.bindText(1, content)
                update.bindText(2, normalizedTags.joinToString("\n"))
                update.bindText(3, storedPayload.toString())
                update.bindText(4, now)
                update.bindText(5, id)
                update.step()
            } finally {
                update.close()
            }

            upsertFtsLocked(id, content, normalizedTags.joinToString(" "))

            val outboxPayload = buildJsonObject {
                put("content", content)
                putJsonObject("payload") {
                    putJsonArray("tags") { normalizedTags.forEach { add(it) } }
                }
                put("expected_version", version)
            }
            enqueueOutbox(
                op = "update",
                entity = "memo",
                entityId = id,
                payload = outboxPayload.toString(),
                idempotencyKey = Ids.uuidV7(),
                createdAt = now,
            )
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
        getMemo(id)
    }

    fun setPinned(id: String, pinned: Boolean) = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            val version = queryMemoVersion(id)
            if (version == null) {
                exec("ROLLBACK")
                return@withLock
            }
            val now = nowIso()
            val update = connection.prepare(
                "UPDATE memos SET pinned = ?, updated_at = ?, version = version + 1 WHERE id = ?",
            )
            try {
                update.bindInt(1, if (pinned) 1 else 0)
                update.bindText(2, now)
                update.bindText(3, id)
                update.step()
            } finally {
                update.close()
            }
            val payload = buildJsonObject {
                put("pinned", pinned)
                put("expected_version", version)
            }
            enqueueOutbox(
                op = "update",
                entity = "memo",
                entityId = id,
                payload = payload.toString(),
                idempotencyKey = Ids.uuidV7(),
                createdAt = now,
            )
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    fun setArchived(id: String, archived: Boolean) = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            val version = queryMemoVersion(id)
            if (version == null) {
                exec("ROLLBACK")
                return@withLock
            }
            val now = nowIso()
            val targetStatus = if (archived) MemoStatus.ARCHIVED.wireValue else MemoStatus.NORMAL.wireValue
            val update = connection.prepare(
                """
                UPDATE memos
                SET status = ?, deleted_at = NULL, updated_at = ?, version = version + 1
                WHERE id = ?
                """,
            )
            try {
                update.bindText(1, targetStatus)
                update.bindText(2, now)
                update.bindText(3, id)
                update.step()
            } finally {
                update.close()
            }
            val payload = buildJsonObject {
                put("status", targetStatus)
                put("expected_version", version)
            }
            enqueueOutbox(
                op = "update",
                entity = "memo",
                entityId = id,
                payload = payload.toString(),
                idempotencyKey = Ids.uuidV7(),
                createdAt = now,
            )
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    /** 软删：移入回收站（status = trashed + deleted_at）。 */
    fun softDelete(id: String) = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            val version = queryMemoVersion(id)
            if (version == null) {
                exec("ROLLBACK")
                return@withLock
            }
            val now = nowIso()
            val update = connection.prepare(
                """
                UPDATE memos
                SET status = 'trashed', deleted_at = ?, updated_at = ?, version = version + 1
                WHERE id = ?
                """,
            )
            try {
                update.bindText(1, now)
                update.bindText(2, now)
                update.bindText(3, id)
                update.step()
            } finally {
                update.close()
            }
            val payload = buildJsonObject {
                put("status", "trashed")
                put("expected_version", version)
            }
            enqueueOutbox(
                op = "delete",
                entity = "memo",
                entityId = id,
                payload = payload.toString(),
                idempotencyKey = Ids.uuidV7(),
                createdAt = now,
            )
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    /** 撤销删除或从回收站恢复为 normal。 */
    fun restoreMemo(id: String): Boolean = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            val version = queryMemoVersion(id)
            if (version == null) {
                exec("ROLLBACK")
                return@withLock false
            }
            val now = nowIso()
            val update = connection.prepare(
                """
                UPDATE memos
                SET status = 'normal', deleted_at = NULL, updated_at = ?, version = version + 1
                WHERE id = ?
                """,
            )
            try {
                update.bindText(1, now)
                update.bindText(2, id)
                update.step()
            } finally {
                update.close()
            }

            val pendingDeleteCount = queryLong(
                "SELECT COUNT(*) FROM outbox WHERE entity_id = ? AND op = 'delete'",
                id,
            ) ?: 0L

            if (pendingDeleteCount > 0L) {
                val del = connection.prepare(
                    "DELETE FROM outbox WHERE entity_id = ? AND op = 'delete'",
                )
                try {
                    del.bindText(1, id)
                    del.step()
                } finally {
                    del.close()
                }
            } else {
                val payload = buildJsonObject {
                    put("status", "normal")
                    put("expected_version", version)
                }
                enqueueOutbox(
                    op = "update",
                    entity = "memo",
                    entityId = id,
                    payload = payload.toString(),
                    idempotencyKey = Ids.uuidV7(),
                    createdAt = now,
                )
            }
            exec("COMMIT")
            true
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    /**
     * 彻底删除一条记录（不可逆）：
     * - 清除本地 `memos`、`memos_fts`、`memo_relations`、`review_marks`；
     * - 若该记录仍有未发送的 `create` 在 outbox 中，说明服务端从未见过，直接清掉所有相关 outbox 即可；
     * - 否则清掉旧的待发送更新并入队一条 `hard_delete`（服务端对应 `DELETE /api/app/memos/:id?hard=true`）。
     */
    fun hardDeleteMemo(id: String): Unit = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            hardDeleteLocked(id)
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    /** 清空回收站中全部记录（不可逆，需二次确认）。 */
    fun emptyTrash(): Int = dbLock.withLock {
        val trashedIds = mutableListOf<String>()
        val stmt = connection.prepare(
            """
            SELECT m.id FROM memos m
            WHERE (m.status = 'trashed' OR m.deleted_at IS NOT NULL)
              AND NOT EXISTS (
                  SELECT 1 FROM memo_relations r
                  WHERE r.memo_id = m.id AND r.type = 'comment'
              )
            """,
        )
        try {
            while (stmt.step()) {
                trashedIds += stmt.getText(0)
            }
        } finally {
            stmt.close()
        }
        if (trashedIds.isEmpty()) return@withLock 0

        exec("BEGIN IMMEDIATE")
        try {
            for (id in trashedIds) {
                hardDeleteLocked(id)
            }
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
        trashedIds.size
    }

    private fun hardDeleteLocked(id: String) {
        // 先找出挂在该记录下的全部子评论，级联彻底清理，杜绝删除父记录后子评论失去关系行而变成孤儿普通记录
        val childCommentIds = mutableListOf<String>()
        val childStmt = connection.prepare(
            "SELECT memo_id FROM memo_relations WHERE related_memo_id = ? AND type = 'comment'",
        )
        try {
            childStmt.bindText(1, id)
            while (childStmt.step()) {
                childCommentIds += childStmt.getText(0)
            }
        } finally {
            childStmt.close()
        }

        for (childId in childCommentIds) {
            purgeLocalMemoRowLocked(childId)
        }

        val hadPendingCreate = (queryLong(
            "SELECT COUNT(*) FROM outbox WHERE entity_id = ? AND op = 'create'",
            id,
        ) ?: 0L) > 0L

        purgeLocalMemoRowLocked(id)

        if (!hadPendingCreate) {
            enqueueOutbox(
                op = "hard_delete",
                entity = "memo",
                entityId = id,
                payload = "{}",
                idempotencyKey = Ids.uuidV7(),
                createdAt = nowIso(),
            )
        }
    }

    private fun purgeLocalMemoRowLocked(memoId: String) {
        val clearOutbox = connection.prepare("DELETE FROM outbox WHERE entity_id = ?")
        try {
            clearOutbox.bindText(1, memoId)
            clearOutbox.step()
        } finally {
            clearOutbox.close()
        }

        val delRel = connection.prepare(
            "DELETE FROM memo_relations WHERE memo_id = ? OR related_memo_id = ?",
        )
        try {
            delRel.bindText(1, memoId)
            delRel.bindText(2, memoId)
            delRel.step()
        } finally {
            delRel.close()
        }

        val delReview = connection.prepare("DELETE FROM review_marks WHERE memo_id = ?")
        try {
            delReview.bindText(1, memoId)
            delReview.step()
        } finally {
            delReview.close()
        }

        if (ftsAvailable) {
            val delFts = connection.prepare("DELETE FROM memos_fts WHERE memo_id = ?")
            try {
                delFts.bindText(1, memoId)
                delFts.step()
            } finally {
                delFts.close()
            }
        }

        val delMemo = connection.prepare("DELETE FROM memos WHERE id = ?")
        try {
            delMemo.bindText(1, memoId)
            delMemo.step()
        } finally {
            delMemo.close()
        }
    }

    // MARK: 同步：水位

    fun syncCursor(): SyncCursor = dbLock.withLock {
        val statement = connection.prepare("SELECT seq, generation FROM sync_state WHERE id = 1")
        return@withLock try {
            if (statement.step()) {
                SyncCursor(seq = statement.getInt(0), generation = statement.getInt(1))
            } else {
                SyncCursor()
            }
        } finally {
            statement.close()
        }
    }

    fun lastPullAt(): String? = dbLock.withLock {
        queryScalarText("SELECT last_pull_at FROM sync_state WHERE id = 1")
    }

    fun advanceSeq(nextSeq: Int): Unit = dbLock.withLock {
        val statement = connection.prepare(
            "UPDATE sync_state SET seq = ? WHERE id = 1 AND seq < ?",
        )
        try {
            statement.bindInt(1, nextSeq)
            statement.bindInt(2, nextSeq)
            statement.step()
        } finally {
            statement.close()
        }
    }

    fun recordPull(now: String = nowIso()) = dbLock.withLock {
        updateTimestamp("last_pull_at", now)
    }

    fun recordPush(now: String = nowIso()) = dbLock.withLock {
        updateTimestamp("last_push_at", now)
    }

    fun prepareFullResync() = dbLock.withLock {
        exec("BEGIN IMMEDIATE")
        try {
            exec("UPDATE sync_state SET seq = 0, generation = generation + 1 WHERE id = 1")
            exec("DELETE FROM memos")
            exec("DELETE FROM memo_relations")
            if (ftsAvailable) exec("DELETE FROM memos_fts")
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    // MARK: 同步：outbox 单写者队列（严格 `ORDER BY o.created_at, o.rowid`）

    fun outboxNextBatch(limit: Int = 20, now: String = nowIso()): List<OutboxRow> = dbLock.withLock {
        val sql = """
            SELECT o.id, o.op, o.entity, o.entity_id, o.payload, o.idempotency_key,
                   o.attempts, o.next_attempt_at, o.created_at
            FROM outbox o
            WHERE (o.next_attempt_at IS NULL OR o.next_attempt_at <= ?)
              AND (o.depends_on IS NULL OR NOT EXISTS (
                    SELECT 1 FROM outbox d WHERE d.id = o.depends_on))
            ORDER BY o.created_at, o.rowid
            LIMIT ?
        """
        val statement = connection.prepare(sql)
        try {
            statement.bindText(1, now)
            statement.bindInt(2, limit)
            val result = mutableListOf<OutboxRow>()
            while (statement.step()) {
                result += OutboxRow(
                    id = statement.getText(0),
                    op = statement.getText(1),
                    entity = statement.getText(2),
                    entityId = statement.getText(3),
                    payload = statement.getText(4),
                    idempotencyKey = statement.getText(5),
                    attempts = statement.getInt(6),
                    nextAttemptAt = if (statement.isNull(7)) null else statement.getText(7),
                    createdAt = statement.getText(8),
                )
            }
            return@withLock result
        } finally {
            statement.close()
        }
    }

    fun outboxComplete(id: String): Unit = dbLock.withLock {
        val statement = connection.prepare("DELETE FROM outbox WHERE id = ?")
        try {
            statement.bindText(1, id)
            statement.step()
        } finally {
            statement.close()
        }
    }

    fun outboxRecordFailure(id: String, now: String = nowIso()): Int? = dbLock.withLock {
        val attempts = queryLong("SELECT attempts FROM outbox WHERE id = ?", id)?.toInt() ?: return@withLock null
        val nextAttempt = attempts + 1
        val delaySeconds = backoffSecondsFor(nextAttempt)
        val statement = connection.prepare(
            "UPDATE outbox SET attempts = ?, next_attempt_at = ? WHERE id = ?",
        )
        try {
            statement.bindInt(1, nextAttempt)
            statement.bindText(2, isoPlusSeconds(now, delaySeconds))
            statement.bindText(3, id)
            statement.step()
        } finally {
            statement.close()
        }
        nextAttempt
    }

    private fun backoffSecondsFor(attempt: Int): Long {
        val exponent = attempt.coerceIn(1, 9)
        var value = 1L
        repeat(exponent) { value *= 2 }
        return value.coerceAtMost(300)
    }

    // MARK: 同步：远端落库（不写 outbox）

    fun applyRemoteMemos(memos: List<RemoteMemoRow>) = dbLock.withLock {
        if (memos.isEmpty()) return@withLock
        exec("BEGIN IMMEDIATE")
        try {
            val statement = connection.prepare(
                """
                INSERT INTO memos (
                    id, content, status, pinned, source, tags, payload,
                    created_at, updated_at, deleted_at, version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    content    = excluded.content,
                    status     = excluded.status,
                    pinned     = excluded.pinned,
                    source     = excluded.source,
                    tags       = excluded.tags,
                    payload    = excluded.payload,
                    created_at = excluded.created_at,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at,
                    version    = excluded.version
                """,
            )
            val delBareMemo = connection.prepare("DELETE FROM memos WHERE id = ?")
            val delFts = if (ftsAvailable) connection.prepare("DELETE FROM memos_fts WHERE memo_id = ?") else null
            val insFts = if (ftsAvailable) {
                connection.prepare("INSERT INTO memos_fts (memo_id, content, tags) VALUES (?, ?, ?)")
            } else {
                null
            }
            try {
                for (memo in memos) {
                    if (memo.id.startsWith("memos/")) {
                        val bareId = memo.id.removePrefix("memos/")
                        delBareMemo.bindText(1, bareId)
                        delBareMemo.step()
                        delBareMemo.reset()
                        delBareMemo.clearBindings()
                        if (delFts != null) {
                            delFts.bindText(1, bareId)
                            delFts.step()
                            delFts.reset()
                            delFts.clearBindings()
                        }
                    }
                    statement.bindText(1, memo.id)
                    statement.bindText(2, memo.content)
                    statement.bindText(3, memo.status)
                    statement.bindInt(4, if (memo.pinned) 1 else 0)
                    statement.bindText(5, memo.source)
                    statement.bindText(6, memo.tags.joinToString("\n"))
                    statement.bindText(7, memo.payloadJson)
                    statement.bindText(8, memo.createdAt)
                    statement.bindText(9, memo.updatedAt)
                    if (memo.deletedAt == null) {
                        statement.bindNull(10)
                    } else {
                        statement.bindText(10, memo.deletedAt)
                    }
                    statement.bindInt(11, memo.version)
                    statement.step()
                    statement.reset()
                    statement.clearBindings()

                    if (delFts != null && insFts != null) {
                        delFts.bindText(1, memo.id)
                        delFts.step()
                        delFts.reset()
                        delFts.clearBindings()

                        insFts.bindText(1, memo.id)
                        insFts.bindText(2, memo.content)
                        insFts.bindText(3, memo.tags.joinToString(" "))
                        insFts.step()
                        insFts.reset()
                        insFts.clearBindings()
                    }
                }
            } finally {
                insFts?.close()
                delFts?.close()
                delBareMemo.close()
                statement.close()
            }
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    fun markRemoteDeleted(ids: List<String>, now: String = nowIso()) = dbLock.withLock {
        if (ids.isEmpty()) return@withLock
        exec("BEGIN IMMEDIATE")
        try {
            val statement = connection.prepare(
                """
                UPDATE memos
                SET status = 'trashed', deleted_at = ?, updated_at = ?, version = version + 1
                WHERE id = ? AND deleted_at IS NULL
                """,
            )
            try {
                for (rawId in ids) {
                    for (candidate in idCandidates(rawId)) {
                        statement.bindText(1, now)
                        statement.bindText(2, now)
                        statement.bindText(3, candidate)
                        statement.step()
                        statement.reset()
                        statement.clearBindings()
                    }
                }
            } finally {
                statement.close()
            }
            exec("COMMIT")
        } catch (error: Throwable) {
            exec("ROLLBACK")
            throw error
        }
    }

    // MARK: 设置（实例级元数据）

    fun getSetting(key: String): String? = dbLock.withLock {
        val statement = connection.prepare("SELECT value FROM app_settings WHERE key = ?")
        return@withLock try {
            statement.bindText(1, key)
            if (statement.step()) statement.getText(0) else null
        } finally {
            statement.close()
        }
    }

    fun setSetting(key: String, value: String): Unit = dbLock.withLock {
        val statement = connection.prepare(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)",
        )
        try {
            statement.bindText(1, key)
            statement.bindText(2, value)
            statement.step()
        } finally {
            statement.close()
        }
    }

    // MARK: 内部

    private fun queryMemosLocked(
        sql: String,
        bind: (SQLiteStatement) -> Unit,
    ): List<Memo> {
        val statement = connection.prepare(sql)
        try {
            bind(statement)
            val result = mutableListOf<Memo>()
            while (statement.step()) {
                val tagsRaw = statement.getText(3)
                result += Memo(
                    id = statement.getText(0),
                    content = statement.getText(1),
                    createdAt = statement.getText(4),
                    updatedAt = statement.getText(5),
                    pinned = statement.getInt(2) != 0,
                    tags = if (tagsRaw.isEmpty()) emptyList() else tagsRaw.split('\n'),
                    status = statement.getText(6),
                    deletedAt = if (statement.isNull(7)) null else statement.getText(7),
                    commentCount = statement.getInt(8),
                )
            }
            return result
        } finally {
            statement.close()
        }
    }

    private fun idCandidates(id: String): List<String> {
        val bare = id.removePrefix("memos/")
        val prefixed = "memos/$bare"
        return if (id == prefixed) listOf(prefixed, bare) else listOf(id, prefixed)
    }

    private fun upsertFtsLocked(id: String, content: String, tagsSpaceSeparated: String) {
        if (!ftsAvailable) return
        val del = connection.prepare("DELETE FROM memos_fts WHERE memo_id = ?")
        try {
            del.bindText(1, id)
            del.step()
        } finally {
            del.close()
        }
        val ins = connection.prepare(
            "INSERT INTO memos_fts (memo_id, content, tags) VALUES (?, ?, ?)",
        )
        try {
            ins.bindText(1, id)
            ins.bindText(2, content)
            ins.bindText(3, tagsSpaceSeparated)
            ins.step()
        } finally {
            ins.close()
        }
    }

    private fun rebuildFtsIndexLocked() {
        exec("DELETE FROM memos_fts")
        exec(
            """
            INSERT INTO memos_fts (memo_id, content, tags)
            SELECT id, content, REPLACE(tags, char(10), ' ') FROM memos
            """,
        )
    }

    private fun escapeLike(value: String): String =
        value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")

    private fun enqueueOutbox(
        op: String,
        entity: String,
        entityId: String,
        payload: String,
        idempotencyKey: String,
        createdAt: String,
    ) {
        val statement = connection.prepare(
            """
            INSERT INTO outbox (
                id, op, entity, entity_id, payload, idempotency_key,
                depends_on, attempts, next_attempt_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, NULL, ?)
            """,
        )
        try {
            statement.bindText(1, Ids.uuidV7())
            statement.bindText(2, op)
            statement.bindText(3, entity)
            statement.bindText(4, entityId)
            statement.bindText(5, payload)
            statement.bindText(6, idempotencyKey)
            statement.bindText(7, createdAt)
            statement.step()
        } finally {
            statement.close()
        }
    }

    private fun queryMemoVersion(id: String): Int? {
        val statement = connection.prepare("SELECT version FROM memos WHERE id = ?")
        return try {
            statement.bindText(1, id)
            if (statement.step()) statement.getInt(0) else null
        } finally {
            statement.close()
        }
    }

    private fun updateTimestamp(column: String, value: String) {
        val statement = connection.prepare("UPDATE sync_state SET $column = ? WHERE id = 1")
        try {
            statement.bindText(1, value)
            statement.step()
        } finally {
            statement.close()
        }
    }

    private fun queryText(sql: String, param: String): String? {
        val statement = connection.prepare(sql)
        return try {
            statement.bindText(1, param)
            if (statement.step() && !statement.isNull(0)) statement.getText(0) else null
        } finally {
            statement.close()
        }
    }

    private fun queryScalarText(sql: String): String? {
        val statement = connection.prepare(sql)
        return try {
            if (statement.step() && !statement.isNull(0)) statement.getText(0) else null
        } finally {
            statement.close()
        }
    }

    private fun exec(sql: String) {
        val statement: SQLiteStatement = connection.prepare(sql)
        try {
            statement.step()
        } finally {
            statement.close()
        }
    }

    private fun queryLong(sql: String): Long {
        val statement = connection.prepare(sql)
        return try {
            if (statement.step()) statement.getLong(0) else 0L
        } finally {
            statement.close()
        }
    }

    private fun queryLong(sql: String, param: String): Long? {
        val statement = connection.prepare(sql)
        return try {
            statement.bindText(1, param)
            if (statement.step()) statement.getLong(0) else null
        } finally {
            statement.close()
        }
    }

    // MARK: 诊断 / 测试用的只读查询

    fun memoStatus(id: String): String? = dbLock.withLock {
        queryText("SELECT status FROM memos WHERE id = ?", id)
    }

    fun memoDeletedAt(id: String): String? = dbLock.withLock {
        queryText("SELECT deleted_at FROM memos WHERE id = ?", id)
    }

    fun outboxAll(): List<OutboxRow> = dbLock.withLock {
        val statement = connection.prepare(
            """
            SELECT id, op, entity, entity_id, payload, idempotency_key,
                   attempts, next_attempt_at, created_at
            FROM outbox ORDER BY created_at, rowid
            """,
        )
        return@withLock try {
            val rows = mutableListOf<OutboxRow>()
            while (statement.step()) {
                rows += OutboxRow(
                    id = statement.getText(0),
                    op = statement.getText(1),
                    entity = statement.getText(2),
                    entityId = statement.getText(3),
                    payload = statement.getText(4),
                    idempotencyKey = statement.getText(5),
                    attempts = statement.getInt(6),
                    nextAttemptAt = if (statement.isNull(7)) null else statement.getText(7),
                    createdAt = statement.getText(8),
                )
            }
            rows
        } finally {
            statement.close()
        }
    }

    fun close() = dbLock.withLock {
        connection.close()
    }
}
