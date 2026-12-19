package dev.flaremo.core.db

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.concurrent.locks.ReentrantLock

private val LOCAL_DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd")
private val LOCAL_TIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

internal actual fun currentTimeMillis(): Long = System.currentTimeMillis()

internal actual fun nowIso(): String = Instant.ofEpochMilli(currentTimeMillis()).toString()

internal actual fun isoPlusSeconds(iso: String, seconds: Long): String =
    runCatching { Instant.parse(iso).plusSeconds(seconds).toString() }
        .getOrElse {
            Instant.ofEpochMilli(currentTimeMillis() + seconds * 1000).toString()
        }

actual fun localDateToday(): String = LocalDate.now(ZoneId.systemDefault()).format(LOCAL_DATE_FORMAT)

actual fun localTimezoneOffsetMinutes(): Int =
    ZonedDateTime.now(ZoneId.systemDefault()).offset.totalSeconds / 60

actual fun isoToLocalDate(iso: String): String =
    runCatching {
        Instant.parse(iso).atZone(ZoneId.systemDefault()).format(LOCAL_DATE_FORMAT)
    }.getOrElse {
        iso.substringBefore('T').take(10)
    }

actual fun isoToLocalTime(iso: String): String =
    runCatching {
        Instant.parse(iso).atZone(ZoneId.systemDefault()).format(LOCAL_TIME_FORMAT)
    }.getOrElse {
        iso.substringAfter('T', "").take(5)
    }

actual fun daysBetweenLocalDates(startDate: String, endDate: String): Long =
    runCatching {
        ChronoUnit.DAYS.between(LocalDate.parse(startDate), LocalDate.parse(endDate))
    }.getOrDefault(0L)

internal actual class DbLock actual constructor() {
    @PublishedApi
    internal val lock = ReentrantLock()

    actual inline fun <T> withLock(block: () -> T): T {
        lock.lock()
        return try {
            block()
        } finally {
            lock.unlock()
        }
    }
}
