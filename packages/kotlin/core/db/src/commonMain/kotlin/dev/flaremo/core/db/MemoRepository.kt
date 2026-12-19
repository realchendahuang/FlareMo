package dev.flaremo.core.db

import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.MemoComment
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.model.TagExtractor
import dev.flaremo.core.model.TagSummary

/**
 * 界面唯一的数据入口。
 */
interface MemoRepository {
    fun list(limit: Int = 200): List<Memo>
    fun listArchived(limit: Int = 200): List<Memo> = emptyList()
    fun listTrashed(limit: Int = 200): List<Memo> = emptyList()
    fun getById(id: String): Memo? = list().firstOrNull { it.id == id }
    fun count(): Int
    fun archivedCount(): Int = listArchived().size
    fun trashedCount(): Int = listTrashed().size
    fun pendingSyncCount(): Int
    fun create(content: String, tags: List<String> = emptyList()): Memo
    fun update(id: String, content: String, tags: List<String> = emptyList()): Memo? = null
    fun setPinned(id: String, pinned: Boolean)
    fun setArchived(id: String, archived: Boolean) {}
    fun delete(id: String)
    fun restore(id: String): Boolean = false
    fun hardDelete(id: String) {}
    fun emptyTrash(): Int = 0
    fun listComments(parentMemoId: String): List<MemoComment> = emptyList()
    fun addComment(parentMemoId: String, content: String): MemoComment? = null
    fun search(query: String, tag: String? = null, limit: Int = 200): List<Memo> = emptyList()
    fun listTags(): List<TagSummary> = emptyList()
    fun reviewDeck(todayDate: String, limit: Int = 7): List<ReviewEntry> = emptyList()
    fun reviewCandidates(todayDate: String, limit: Int = 7): List<Memo> =
        reviewDeck(todayDate = todayDate, limit = limit).map { it.memo }
    fun markReviewed(memoId: String, todayDate: String) {}
    fun unmarkReviewed(memoId: String, todayDate: String) {}
    fun muteFromReview(memoId: String, todayDate: String) {}
    fun unmuteFromReview(memoId: String) {}
    fun reviewedCountToday(todayDate: String): Int = 0
    fun getSetting(key: String): String? = null
    fun setSetting(key: String, value: String) {}
}

/**
 * SQLite 实现。所有写操作原子落本地库 + outbox，网络同步由 :core-sync 异步搬运。
 */
class SqliteMemoRepository(
    private val database: FlareMoDatabase,
    private val source: String = "android",
) : MemoRepository {
    override fun list(limit: Int): List<Memo> = database.listMemos(limit)

    override fun listArchived(limit: Int): List<Memo> = database.listArchivedMemos(limit)

    override fun listTrashed(limit: Int): List<Memo> = database.listTrashedMemos(limit)

    override fun getById(id: String): Memo? = database.getMemo(id)

    override fun count(): Int = database.countMemos()

    override fun archivedCount(): Int = database.countArchivedMemos()

    override fun trashedCount(): Int = database.countTrashedMemos()

    override fun pendingSyncCount(): Int = database.pendingOutboxCount()

    override fun create(content: String, tags: List<String>): Memo {
        val trimmed = content.trim()
        val mergedTags = TagExtractor.merge(trimmed, tags)
        val id = "memos/${Ids.uuidV7()}"
        val now = nowIso()
        database.insertMemo(
            id = id,
            content = trimmed,
            tags = mergedTags,
            now = now,
            source = source,
        )
        return Memo(
            id = id,
            content = trimmed,
            createdAt = now,
            updatedAt = now,
            pinned = false,
            tags = mergedTags,
        )
    }

    override fun update(id: String, content: String, tags: List<String>): Memo? {
        val trimmed = content.trim()
        if (trimmed.isEmpty()) return null
        val mergedTags = TagExtractor.merge(trimmed, tags)
        return database.updateMemo(id = id, content = trimmed, tags = mergedTags)
    }

    override fun setPinned(id: String, pinned: Boolean) = database.setPinned(id, pinned)

    override fun setArchived(id: String, archived: Boolean) = database.setArchived(id, archived)

    override fun delete(id: String) = database.softDelete(id)

    override fun restore(id: String): Boolean = database.restoreMemo(id)

    override fun hardDelete(id: String) = database.hardDeleteMemo(id)

    override fun emptyTrash(): Int = database.emptyTrash()

    override fun listComments(parentMemoId: String): List<MemoComment> =
        database.listComments(parentMemoId)

    override fun addComment(parentMemoId: String, content: String): MemoComment? {
        val trimmed = content.trim()
        if (trimmed.isEmpty()) return null
        return database.addComment(parentMemoId = parentMemoId, content = trimmed, source = source)
    }

    override fun search(query: String, tag: String?, limit: Int): List<Memo> =
        database.searchMemos(query = query, tag = tag, limit = limit)

    override fun listTags(): List<TagSummary> = database.listTags()

    override fun reviewDeck(todayDate: String, limit: Int): List<ReviewEntry> =
        database.reviewDeck(todayDate = todayDate, limit = limit)

    override fun reviewCandidates(todayDate: String, limit: Int): List<Memo> =
        database.reviewCandidates(todayDate = todayDate, limit = limit)

    override fun markReviewed(memoId: String, todayDate: String) =
        database.markReview(memoId = memoId, reviewDate = todayDate, action = "reviewed")

    override fun unmarkReviewed(memoId: String, todayDate: String) =
        database.clearReviewMark(memoId = memoId, reviewDate = todayDate, action = "reviewed")

    override fun muteFromReview(memoId: String, todayDate: String) =
        database.markReview(memoId = memoId, reviewDate = todayDate, action = "muted")

    override fun unmuteFromReview(memoId: String) =
        database.clearReviewMark(memoId = memoId, reviewDate = "all", action = "muted")

    override fun reviewedCountToday(todayDate: String): Int =
        database.reviewedCount(reviewDate = todayDate)

    override fun getSetting(key: String): String? = database.getSetting(key)

    override fun setSetting(key: String, value: String) = database.setSetting(key, value)
}
