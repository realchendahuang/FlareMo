package dev.flaremo.ui.phone

import dev.flaremo.core.db.daysBetweenLocalDates
import dev.flaremo.core.db.isoToLocalDate
import dev.flaremo.core.db.localDateToday
import dev.flaremo.core.model.Memo

internal data class MemoDaySection(
    val key: String,
    val title: String,
    val memos: List<Memo>,
)

internal fun groupMemosByDay(
    memos: List<Memo>,
    todayDate: String = localDateToday(),
): List<MemoDaySection> {
    if (memos.isEmpty()) return emptyList()
    val sections = mutableListOf<MemoDaySection>()
    val pinned = memos.filter { it.pinned }
    val regular = memos.filter { !it.pinned }

    if (pinned.isNotEmpty()) {
        sections += MemoDaySection(
            key = "pinned",
            title = "置顶",
            memos = pinned,
        )
    }

    val grouped = LinkedHashMap<String, MutableList<Memo>>()
    for (memo in regular) {
        val date = isoToLocalDate(memo.createdAt)
        grouped.getOrPut(date) { mutableListOf() }.add(memo)
    }
    for ((date, items) in grouped) {
        sections += MemoDaySection(
            key = "day-$date",
            title = formatDayHeader(date, todayDate),
            memos = items,
        )
    }
    return sections
}

internal fun formatDayHeader(date: String, todayDate: String = localDateToday()): String {
    if (date == todayDate) return "今天"
    if (daysBetweenLocalDates(date, todayDate) == 1L) return "昨天"
    val parts = date.split('-')
    if (parts.size != 3) return date
    val year = parts[0]
    val month = parts[1].toIntOrNull() ?: return date
    val day = parts[2].toIntOrNull() ?: return date
    val todayYear = todayDate.substringBefore('-')
    return if (year == todayYear) {
        "${month}月${day}日"
    } else {
        "${year}年${month}月${day}日"
    }
}

/** 回顾卡片的时间关系标签（往年今日 / N 天前 / 历史日期）。 */
internal fun formatReviewAgeLabel(
    createdAtIso: String,
    reason: String = "memory",
    todayDate: String = localDateToday(),
): String {
    val date = isoToLocalDate(createdAtIso)
    val ageDays = daysBetweenLocalDates(date, todayDate)
    val todayYear = todayDate.take(4).toIntOrNull()
    val memoYear = date.take(4).toIntOrNull()
    if (reason == "on_this_day" ||
        (ageDays >= 360L && todayDate.length >= 10 && date.length >= 10 && date.substring(5, 10) == todayDate.substring(5, 10))
    ) {
        val diff = if (todayYear != null && memoYear != null) todayYear - memoYear else 0
        return if (diff > 0) "${diff} 年前今天" else "往年今日"
    }
    return when {
        ageDays >= 365L -> "${ageDays / 365L} 年前 · $date"
        ageDays >= 2L -> "${ageDays} 天前 · $date"
        else -> date
    }
}
