package dev.flaremo.core.model

/** 光标处正在输入的 `#标签` 前缀片段（供编辑器实时自动补全）。 */
data class ActiveTagMatch(
    val startIndex: Int,
    val endIndex: Int,
    val prefix: String,
)

/**
 * 从 Markdown 正文中提取 `#标签` 与 `#父/子` 层级标签，并在阅读态剥离末尾纯标签行（消除与底部胶囊重复）。
 */
object TagExtractor {
    private val tagRegex = Regex("""(?<=^|[\s(\[（【，。、；：])#([\p{L}\p{N}_\-/]+)""")
    private val pureTagLineRegex = Regex("""^(?:#[\p{L}\p{N}_\-/]+[\s,，、]*)+$""")
    private val tokenBoundaries = setOf(' ', '\t', '\n', '\r', '(', '[', '（', '【', '，', '。', '、', '；', '：')

    /** 检测光标处是否正在输入 `#前缀`，跳过 `##` Markdown 标题与词中 `#`。 */
    fun activeTagQuery(text: String, cursor: Int = text.length): ActiveTagMatch? {
        if (text.isEmpty() || cursor <= 0 || cursor > text.length) return null
        var i = cursor - 1
        while (i >= 0 && text[i] !in tokenBoundaries) {
            if (text[i] == '#') {
                // 跳过 `##` 标题或紧贴字母数字后的非标签 `#`
                if (i > 0 && text[i - 1] !in tokenBoundaries) return null
                val prefix = text.substring(i + 1, cursor)
                if (prefix.any { it == '#' || it.isWhitespace() }) return null
                return ActiveTagMatch(startIndex = i, endIndex = cursor, prefix = prefix)
            }
            i -= 1
        }
        return null
    }

    /** 将光标处的 `#前缀` 替换为完整的 `#tag `，返回更新后文本与新光标位置。 */
    fun replaceActiveTag(text: String, match: ActiveTagMatch, tag: String): Pair<String, Int> {
        val cleaned = sanitizeTag(tag) ?: return text to match.endIndex
        val before = text.substring(0, match.startIndex)
        val after = text.substring(match.endIndex)
        val suffix = if (after.isNotEmpty() && after.first().isWhitespace()) "" else " "
        val insertion = "#$cleaned$suffix"
        return (before + insertion + after) to (before.length + insertion.length)
    }

    fun extract(content: String): List<String> {
        if (!content.contains('#')) return emptyList()
        val found = LinkedHashSet<String>()
        var inCodeFence = false
        for (rawLine in content.lineSequence()) {
            val trimmed = rawLine.trimStart()
            if (trimmed.startsWith("```")) {
                inCodeFence = !inCodeFence
                continue
            }
            if (inCodeFence) continue
            val strippedInlineCode = stripInlineCode(rawLine)
            for (match in tagRegex.findAll(strippedInlineCode)) {
                val candidate = sanitizeTag(match.groupValues[1])
                if (candidate != null) {
                    found += candidate
                }
            }
        }
        return found.toList()
    }

    /** 合并手动输入的标签与正文里的 `#标签`，去重并保序。 */
    fun merge(content: String, explicitTags: List<String>): List<String> {
        val merged = LinkedHashSet<String>()
        for (raw in explicitTags) {
            sanitizeTag(raw)?.let { merged += it }
        }
        for (inline in extract(content)) {
            merged += inline
        }
        return merged.toList()
    }

    /**
     * 剥离正文末尾纯由 `#标签` 组成的行（当卡片底部已展示标签胶囊时避免双份重复渲染）。
     * 若整篇正文只有标签行，则保留原文不返回空串。
     */
    fun stripTrailingTagOnlyLines(content: String): String {
        val lines = content.lines().toMutableList()
        while (lines.isNotEmpty() && lines.last().isBlank()) {
            lines.removeAt(lines.lastIndex)
        }
        val originalNonEmpty = lines.count { it.isNotBlank() }
        var removed = 0
        while (lines.isNotEmpty()) {
            val trimmed = lines.last().trim()
            if (trimmed.isEmpty()) {
                lines.removeAt(lines.lastIndex)
                continue
            }
            if (pureTagLineRegex.matches(trimmed) && extract(trimmed).isNotEmpty()) {
                lines.removeAt(lines.lastIndex)
                removed += 1
            } else {
                break
            }
        }
        if (removed == 0) return content
        val remaining = lines.joinToString("\n").trimEnd()
        return if (remaining.isBlank() || removed >= originalNonEmpty) content else remaining
    }

    fun sanitizeTag(raw: String): String? {
        val cleaned = raw.trim().trimStart('#').trim('/')
        if (cleaned.isEmpty()) return null
        if (cleaned.length > 64) return null
        if (cleaned.all { it.isDigit() }) return null
        return cleaned
    }

    private fun stripInlineCode(line: String): String {
        if (!line.contains('`')) return line
        val out = StringBuilder(line.length)
        var inCode = false
        for (ch in line) {
            if (ch == '`') {
                inCode = !inCode
                out.append(' ')
            } else if (!inCode) {
                out.append(ch)
            }
        }
        return out.toString()
    }
}
