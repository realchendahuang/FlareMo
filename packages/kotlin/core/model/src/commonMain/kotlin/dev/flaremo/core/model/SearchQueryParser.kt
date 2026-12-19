package dev.flaremo.core.model

/**
 * 搜索范围（对齐服务端 `packages/contracts/src/search-query.ts` 与 `docs/native-clients.md §7.4`）。
 */
enum class SearchScope {
    /** 默认同时检索时间线与已归档记录（不含回收站）。 */
    ACTIVE_AND_ARCHIVED,
    TIMELINE,
    ARCHIVE,
    TRASH,
}

/**
 * 解析后的结构化搜索查询。
 *
 * 支持的操作符：
 * - `is:pinned`
 * - `has:attachment`
 * - `in:timeline` | `in:archive` | `in:trash`
 * - `tag:名称` 或 `#名称`
 * 无法识别的操作符按普通文本保留，避免吞掉用户原本要搜的词。
 */
data class ParsedSearchQuery(
    val raw: String,
    val terms: List<String> = emptyList(),
    val tags: List<String> = emptyList(),
    val pinnedOnly: Boolean = false,
    val hasAttachmentOnly: Boolean = false,
    val scope: SearchScope = SearchScope.ACTIVE_AND_ARCHIVED,
) {
    val isEmpty: Boolean
        get() = terms.isEmpty() &&
            tags.isEmpty() &&
            !pinnedOnly &&
            !hasAttachmentOnly &&
            scope == SearchScope.ACTIVE_AND_ARCHIVED
}

object SearchQueryParser {
    fun parse(raw: String): ParsedSearchQuery {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return ParsedSearchQuery(raw = "")

        val terms = mutableListOf<String>()
        val tags = LinkedHashSet<String>()
        var pinnedOnly = false
        var hasAttachmentOnly = false
        var scope = SearchScope.ACTIVE_AND_ARCHIVED

        for (token in trimmed.split(Regex("\\s+"))) {
            if (token.isEmpty()) continue
            val lower = token.lowercase()
            when {
                lower == "is:pinned" -> pinnedOnly = true
                lower == "has:attachment" -> hasAttachmentOnly = true
                lower == "in:timeline" -> scope = SearchScope.TIMELINE
                lower == "in:archive" -> scope = SearchScope.ARCHIVE
                lower == "in:trash" -> scope = SearchScope.TRASH
                lower.startsWith("tag:") && token.length > 4 -> {
                    val tag = TagExtractor.sanitizeTag(token.substring(4))
                    if (tag != null) tags += tag else terms += token
                }
                token.startsWith("#") && token.length > 1 -> {
                    val tag = TagExtractor.sanitizeTag(token.substring(1))
                    if (tag != null) tags += tag else terms += token
                }
                else -> terms += token
            }
        }

        return ParsedSearchQuery(
            raw = trimmed,
            terms = terms,
            tags = tags.toList(),
            pinnedOnly = pinnedOnly,
            hasAttachmentOnly = hasAttachmentOnly,
            scope = scope,
        )
    }
}
