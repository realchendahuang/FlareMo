package dev.flaremo.ui.phone

import dev.flaremo.core.model.Memo
import kotlin.test.Test
import kotlin.test.assertEquals

class PhoneDateFormatTest {
    @Test
    fun groupMemosByDaySeparatesPinnedAndGroupsDates() {
        val memos = listOf(
            Memo(
                id = "memos/1",
                content = "置顶记录",
                createdAt = "2026-12-19T08:00:00.000Z",
                updatedAt = "2026-12-19T08:00:00.000Z",
                pinned = true,
            ),
            Memo(
                id = "memos/2",
                content = "今天记录",
                createdAt = "2026-12-20T05:00:00.000Z",
                updatedAt = "2026-12-20T05:00:00.000Z",
            ),
            Memo(
                id = "memos/3",
                content = "去年记录",
                createdAt = "2025-11-08T05:00:00.000Z",
                updatedAt = "2025-11-08T05:00:00.000Z",
            ),
        )

        val sections = groupMemosByDay(memos, todayDate = "2026-12-20")
        assertEquals("置顶", sections[0].title)
        assertEquals(1, sections[0].memos.size)
        assertEquals("今天", sections[1].title)
        assertEquals("2025年11月8日", sections[2].title)
    }

    @Test
    fun formatReviewAgeLabelDetectsOnThisDayAndDayOffsets() {
        assertEquals("1 年前今天", formatReviewAgeLabel("2025-12-20T04:00:00.000Z", reason = "on_this_day", todayDate = "2026-12-20"))
        assertEquals("7 天前 · 2026-12-13", formatReviewAgeLabel("2026-12-13T04:00:00.000Z", reason = "memory", todayDate = "2026-12-20"))
        assertEquals("昨天", formatDayHeader("2026-12-19", todayDate = "2026-12-20"))
    }
}
