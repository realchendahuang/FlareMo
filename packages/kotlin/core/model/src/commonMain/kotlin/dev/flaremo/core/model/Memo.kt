package dev.flaremo.core.model

/**
 * 速记生命周期状态，与服务端 D1 `memos.status` 一致。
 */
enum class MemoStatus(val wireValue: String) {
    NORMAL("normal"),
    ARCHIVED("archived"),
    TRASHED("trashed"),
    ;

    companion object {
        fun fromWire(value: String): MemoStatus =
            entries.firstOrNull { it.wireValue == value } ?: NORMAL
    }
}

/**
 * 一条记录。
 *
 * 字段刻意与 Apple 端 `FlareMoCore.Models.Memo` 及服务端 D1 的 memos 表一一对应：
 * 两端共用同一套语义，同步层才不需要做字段翻译。
 */
data class Memo(
    val id: String,
    val content: String,
    /** ISO-8601 毫秒文本，与服务端 `toISOString()` 逐字节一致。 */
    val createdAt: String,
    val updatedAt: String,
    val pinned: Boolean = false,
    val tags: List<String> = emptyList(),
    val commentCount: Int = 0,
    val hasAttachment: Boolean = false,
    val status: String = MemoStatus.NORMAL.wireValue,
    val deletedAt: String? = null,
) {
    /** 列表里显示的第一行（记录没有标题，第一行就是它的「标题」）。 */
    val firstLine: String
        get() = content.lineSequence().firstOrNull { it.isNotBlank() } ?: ""

    val memoStatus: MemoStatus
        get() = MemoStatus.fromWire(status)

    val isArchived: Boolean
        get() = status == MemoStatus.ARCHIVED.wireValue

    val isTrashed: Boolean
        get() = status == MemoStatus.TRASHED.wireValue || deletedAt != null
}

/** 记录下的一条评论（服务端本质是 memos 行 + memo_relations(type='comment')）。 */
data class MemoComment(
    val id: String,
    val parentMemoId: String,
    val content: String,
    val createdAt: String,
    val updatedAt: String,
)

/** 今日回顾队列条目（对齐服务端 `/api/app/review/today` 与离线阶梯规则）。 */
data class ReviewEntry(
    val memo: Memo,
    val reason: String,
    val reviewed: Boolean = false,
)

/** 聚合后的标签计数，用于筛选条与标签列表。 */
data class TagSummary(
    val name: String,
    val count: Int,
)
