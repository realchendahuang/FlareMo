package dev.flaremo.core.db

/**
 * 平台时钟、本地日期格式化与可重入锁。
 */
internal expect fun currentTimeMillis(): Long

/** 当前时间的 ISO-8601 毫秒文本，与服务端 `toISOString()` 同形（`...123Z`）。 */
internal expect fun nowIso(): String

/** ISO 文本 + N 秒（outbox 的指数退避用）。 */
internal expect fun isoPlusSeconds(iso: String, seconds: Long): String

/** 本地时区的今天日期（`YYYY-MM-DD`）。 */
expect fun localDateToday(): String

/** 本地时区相对 UTC 的分钟偏移（如 UTC+8 为 `480`）。 */
expect fun localTimezoneOffsetMinutes(): Int

/** 把 ISO-8601 UTC 时间转成本地日期 `YYYY-MM-DD`。 */
expect fun isoToLocalDate(iso: String): String

/** 把 ISO-8601 UTC 时间转成本地时分 `HH:mm`。 */
expect fun isoToLocalTime(iso: String): String

/** 两个 `YYYY-MM-DD` 本地日期之间相差的天数（`end - start`）。 */
expect fun daysBetweenLocalDates(startDate: String, endDate: String): Long

/** 可重入互斥锁，保护共享的 SQLiteConnection 不在主线程与后台同步线程间竞态。 */
internal expect class DbLock() {
    inline fun <T> withLock(block: () -> T): T
}
