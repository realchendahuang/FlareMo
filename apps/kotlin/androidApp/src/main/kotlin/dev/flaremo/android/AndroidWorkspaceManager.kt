package dev.flaremo.android

import android.content.Context
import androidx.core.content.edit
import dev.flaremo.core.db.FlareMoDatabase
import dev.flaremo.core.db.MemoRepository
import dev.flaremo.core.db.SqliteMemoRepository
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.MemoComment
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.model.TagSummary
import java.io.File
import java.security.MessageDigest

/**
 * 多实例本地 SQLite 隔离管理器。
 *
 * - 离线首用及绑定的主实例复用 `filesDir/library.sqlite`，确保离线先写、后配对时零数据丢失；
 * - 其余已连接实例各自使用独立数据库 `filesDir/workspaces/<sha256前16位>.sqlite`；
 * - [removeInstance] 显式关闭旧库句柄并清理主实例元数据，不泄漏句柄。
 */
class AndroidWorkspaceManager(
    context: Context,
    initialBaseUrl: String?,
) {
    private val filesDir: File = context.filesDir
    private val prefs = context.getSharedPreferences("flaremo_workspace_meta", Context.MODE_PRIVATE)
    private val databases = LinkedHashMap<String, FlareMoDatabase>()
    private val repositories = LinkedHashMap<String, SqliteMemoRepository>()
    private val lock = Any()

    @Volatile
    private var activeKey: String = resolveDbKey(initialBaseUrl)

    init {
        openIfNeeded(activeKey)
    }

    fun activeDatabase(): FlareMoDatabase = synchronized(lock) {
        openIfNeeded(activeKey)
    }

    fun activeRepository(): SqliteMemoRepository = synchronized(lock) {
        val key = activeKey
        openIfNeeded(key)
        repositories.getValue(key)
    }

    fun switchToInstance(baseUrl: String?) = synchronized(lock) {
        val key = resolveDbKey(baseUrl)
        openIfNeeded(key)
        activeKey = key
    }

    fun removeInstance(baseUrl: String) = synchronized(lock) {
        val normalized = baseUrl.trim().trimEnd('/')
        val primary = prefs.getString(KEY_PRIMARY_URL, null)
        if (primary == normalized) {
            prefs.edit { remove(KEY_PRIMARY_URL) }
            // 主库保留本地记录文件，但切出时若不再是 active 则可复用或重绑
            return@synchronized
        }
        val key = workspaceKeyForUrl(normalized)
        repositories.remove(key)
        databases.remove(key)?.let { db -> runCatching { db.close() } }
        if (activeKey == key) {
            activeKey = PRIMARY_DB_KEY
            openIfNeeded(activeKey)
        }
    }

    fun closeAll() = synchronized(lock) {
        databases.values.forEach { runCatching { it.close() } }
        databases.clear()
        repositories.clear()
    }

    val repository: MemoRepository = object : MemoRepository {
        override fun list(limit: Int): List<Memo> = activeRepository().list(limit)
        override fun listArchived(limit: Int): List<Memo> = activeRepository().listArchived(limit)
        override fun listTrashed(limit: Int): List<Memo> = activeRepository().listTrashed(limit)
        override fun getById(id: String): Memo? = activeRepository().getById(id)
        override fun count(): Int = activeRepository().count()
        override fun archivedCount(): Int = activeRepository().archivedCount()
        override fun trashedCount(): Int = activeRepository().trashedCount()
        override fun pendingSyncCount(): Int = activeRepository().pendingSyncCount()
        override fun create(content: String, tags: List<String>): Memo =
            activeRepository().create(content, tags)
        override fun update(id: String, content: String, tags: List<String>): Memo? =
            activeRepository().update(id, content, tags)
        override fun setPinned(id: String, pinned: Boolean) = activeRepository().setPinned(id, pinned)
        override fun setArchived(id: String, archived: Boolean) =
            activeRepository().setArchived(id, archived)
        override fun delete(id: String) = activeRepository().delete(id)
        override fun restore(id: String): Boolean = activeRepository().restore(id)
        override fun hardDelete(id: String) = activeRepository().hardDelete(id)
        override fun emptyTrash(): Int = activeRepository().emptyTrash()
        override fun listComments(parentMemoId: String): List<MemoComment> =
            activeRepository().listComments(parentMemoId)
        override fun addComment(parentMemoId: String, content: String): MemoComment? =
            activeRepository().addComment(parentMemoId, content)
        override fun search(query: String, tag: String?, limit: Int): List<Memo> =
            activeRepository().search(query, tag, limit)
        override fun listTags(): List<TagSummary> = activeRepository().listTags()
        override fun reviewDeck(todayDate: String, limit: Int): List<ReviewEntry> =
            activeRepository().reviewDeck(todayDate, limit)
        override fun reviewCandidates(todayDate: String, limit: Int): List<Memo> =
            activeRepository().reviewCandidates(todayDate, limit)
        override fun markReviewed(memoId: String, todayDate: String) =
            activeRepository().markReviewed(memoId, todayDate)
        override fun unmarkReviewed(memoId: String, todayDate: String) =
            activeRepository().unmarkReviewed(memoId, todayDate)
        override fun muteFromReview(memoId: String, todayDate: String) =
            activeRepository().muteFromReview(memoId, todayDate)
        override fun unmuteFromReview(memoId: String) =
            activeRepository().unmuteFromReview(memoId)
        override fun reviewedCountToday(todayDate: String): Int =
            activeRepository().reviewedCountToday(todayDate)
        override fun getSetting(key: String): String? = activeRepository().getSetting(key)
        override fun setSetting(key: String, value: String) = activeRepository().setSetting(key, value)
    }

    private fun resolveDbKey(baseUrl: String?): String {
        val normalized = baseUrl?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() }
            ?: return PRIMARY_DB_KEY
        val primary = prefs.getString(KEY_PRIMARY_URL, null)
        if (primary == null) {
            prefs.edit { putString(KEY_PRIMARY_URL, normalized) }
            return PRIMARY_DB_KEY
        }
        if (primary == normalized) {
            return PRIMARY_DB_KEY
        }
        return workspaceKeyForUrl(normalized)
    }

    private fun openIfNeeded(key: String): FlareMoDatabase {
        databases[key]?.let { return it }
        val file = if (key == PRIMARY_DB_KEY) {
            File(filesDir, "library.sqlite")
        } else {
            val dir = File(filesDir, "workspaces")
            dir.mkdirs()
            File(dir, "$key.sqlite")
        }
        val db = FlareMoDatabase(file.absolutePath)
        databases[key] = db
        repositories[key] = SqliteMemoRepository(database = db, source = "android")
        return db
    }

    internal companion object {
        const val PRIMARY_DB_KEY = "primary"
        const val KEY_PRIMARY_URL = "primary_instance_url"

        fun workspaceKeyForUrl(normalizedUrl: String): String {
            val bytes = MessageDigest.getInstance("SHA-256").digest(normalizedUrl.encodeToByteArray())
            val hash = bytes.take(8).joinToString("") { "%02x".format(it) }
            return "ws_$hash"
        }
    }
}
