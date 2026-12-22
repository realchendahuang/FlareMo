package dev.flaremo.core.model

/**
 * 轻量纯 Kotlin Markdown 块与行内解析器（用于时间线卡片、回顾卡片与详情阅读态）。
 *
 * 与 Apple 端 `FlareMoMarkdown` 保持一致的语义边界（docs/native-clients.md §5.6）：
 * - 块级：标题、段落、无序列表、有序列表、待办复选框（含行号用于交互勾选）、引用、代码块、分隔线
 * - 行内：粗体、斜体、行内代码、删除线、链接、`#标签`
 * - 不支持 HTML 注入，也不支持 `==高亮==`（对齐 Web 端）
 * - 单遍线性扫描，防 O(n^2) 退化
 */
sealed interface MarkdownBlock {
    data class Heading(val level: Int, val inlines: List<InlineSpan>) : MarkdownBlock
    data class Paragraph(val inlines: List<InlineSpan>) : MarkdownBlock
    data class BulletItem(val inlines: List<InlineSpan>) : MarkdownBlock
    data class OrderedItem(val number: String, val inlines: List<InlineSpan>) : MarkdownBlock
    data class TaskItem(
        val checked: Boolean,
        val inlines: List<InlineSpan>,
        val lineIndex: Int,
    ) : MarkdownBlock

    data class Quote(val inlines: List<InlineSpan>) : MarkdownBlock
    data class CodeBlock(val language: String?, val code: String) : MarkdownBlock
    data object Divider : MarkdownBlock
}

sealed interface InlineSpan {
    data class Plain(val text: String) : InlineSpan
    data class Bold(val text: String) : InlineSpan
    data class Italic(val text: String) : InlineSpan
    data class Code(val text: String) : InlineSpan
    data class Strike(val text: String) : InlineSpan
    data class Link(val label: String, val url: String) : InlineSpan
    data class Tag(val name: String) : InlineSpan
}

object MarkdownParser {
    private val headingRegex = Regex("""^(#{1,6})\s+(.+)$""")
    private val taskRegex = Regex("""^\s*[-*+]\s+\[([ xX])]\s+(.*)$""")
    private val bulletRegex = Regex("""^\s*[-*+]\s+(.+)$""")
    private val orderedRegex = Regex("""^\s*(\d+)\.\s+(.+)$""")
    private val dividerRegex = Regex("""^\s*(?:---+|___+|\*\*\*+)\s*$""")

    fun parseBlocks(markdown: String): List<MarkdownBlock> {
        if (markdown.isBlank()) return emptyList()
        val lines = markdown.lines()
        val blocks = mutableListOf<MarkdownBlock>()
        val paragraphLines = mutableListOf<String>()

        fun flushParagraph() {
            if (paragraphLines.isNotEmpty()) {
                blocks += MarkdownBlock.Paragraph(parseInlines(paragraphLines.joinToString("\n")))
                paragraphLines.clear()
            }
        }

        var index = 0
        while (index < lines.size) {
            val line = lines[index]
            val trimmed = line.trim()

            if (trimmed.startsWith("```")) {
                flushParagraph()
                val language = trimmed.removePrefix("```").trim().ifEmpty { null }
                val codeLines = mutableListOf<String>()
                index += 1
                while (index < lines.size && !lines[index].trim().startsWith("```")) {
                    codeLines += lines[index]
                    index += 1
                }
                blocks += MarkdownBlock.CodeBlock(language = language, code = codeLines.joinToString("\n"))
                index += 1
                continue
            }

            if (trimmed.isEmpty()) {
                flushParagraph()
                index += 1
                continue
            }

            if (dividerRegex.matches(line)) {
                flushParagraph()
                blocks += MarkdownBlock.Divider
                index += 1
                continue
            }

            val heading = headingRegex.matchEntire(trimmed)
            if (heading != null) {
                flushParagraph()
                blocks += MarkdownBlock.Heading(
                    level = heading.groupValues[1].length.coerceIn(1, 3),
                    inlines = parseInlines(heading.groupValues[2].trim()),
                )
                index += 1
                continue
            }

            val task = taskRegex.matchEntire(line)
            if (task != null) {
                flushParagraph()
                val checked = task.groupValues[1].equals("x", ignoreCase = true)
                blocks += MarkdownBlock.TaskItem(
                    checked = checked,
                    inlines = parseInlines(task.groupValues[2]),
                    lineIndex = index,
                )
                index += 1
                continue
            }

            val bullet = bulletRegex.matchEntire(line)
            if (bullet != null) {
                flushParagraph()
                blocks += MarkdownBlock.BulletItem(parseInlines(bullet.groupValues[1]))
                index += 1
                continue
            }

            val ordered = orderedRegex.matchEntire(line)
            if (ordered != null) {
                flushParagraph()
                blocks += MarkdownBlock.OrderedItem(
                    number = ordered.groupValues[1],
                    inlines = parseInlines(ordered.groupValues[2]),
                )
                index += 1
                continue
            }

            if (trimmed.startsWith(">")) {
                flushParagraph()
                val quoteLines = mutableListOf<String>()
                while (index < lines.size && lines[index].trimStart().startsWith(">")) {
                    quoteLines += lines[index].trimStart().removePrefix(">").trimStart()
                    index += 1
                }
                blocks += MarkdownBlock.Quote(parseInlines(quoteLines.joinToString("\n")))
                continue
            }

            paragraphLines += line
            index += 1
        }
        flushParagraph()
        return blocks
    }

    private val taskToggleRegex = Regex("""^(\s*[-*+]\s+\[)([ xX])(]\s+.*)$""")

    /** 切换指定行号的待办复选框状态（`- [ ]` <-> `- [x]`）。 */
    fun toggleTaskAtLine(markdown: String, lineIndex: Int): String {
        val lines = markdown.lines().toMutableList()
        if (lineIndex !in lines.indices) return markdown
        val line = lines[lineIndex]
        val match = taskToggleRegex.matchEntire(line) ?: return markdown
        val nextMark = if (match.groupValues[2] == " ") "x" else " "
        lines[lineIndex] = "${match.groupValues[1]}$nextMark${match.groupValues[3]}"
        return lines.joinToString("\n")
    }

    fun parseInlines(text: String): List<InlineSpan> {
        if (text.isEmpty()) return emptyList()
        val spans = mutableListOf<InlineSpan>()
        val plain = StringBuilder()

        fun flushPlain() {
            if (plain.isNotEmpty()) {
                spans += InlineSpan.Plain(plain.toString())
                plain.setLength(0)
            }
        }

        var i = 0
        val n = text.length
        while (i < n) {
            // 行内代码 `code`
            if (text[i] == '`') {
                val close = text.indexOf('`', i + 1)
                if (close > i + 1 && !text.substring(i + 1, close).contains('\n')) {
                    flushPlain()
                    spans += InlineSpan.Code(text.substring(i + 1, close))
                    i = close + 1
                    continue
                }
            }

            // 链接 [label](url)
            if (text[i] == '[') {
                val closeBracket = text.indexOf(']', i + 1)
                if (closeBracket > i + 1 && closeBracket + 1 < n && text[closeBracket + 1] == '(') {
                    val closeParen = text.indexOf(')', closeBracket + 2)
                    if (closeParen > closeBracket + 2) {
                        val label = text.substring(i + 1, closeBracket)
                        val url = text.substring(closeBracket + 2, closeParen)
                        if (!label.contains('\n') && !url.contains('\n')) {
                            flushPlain()
                            spans += InlineSpan.Link(label = label, url = url)
                            i = closeParen + 1
                            continue
                        }
                    }
                }
            }

            // 粗体 **text**
            if (i + 1 < n && text[i] == '*' && text[i + 1] == '*') {
                val close = text.indexOf("**", i + 2)
                if (close > i + 2 && !text.substring(i + 2, close).contains('\n')) {
                    flushPlain()
                    spans += InlineSpan.Bold(text.substring(i + 2, close))
                    i = close + 2
                    continue
                }
            }

            // 删除线 ~~text~~
            if (i + 1 < n && text[i] == '~' && text[i + 1] == '~') {
                val close = text.indexOf("~~", i + 2)
                if (close > i + 2 && !text.substring(i + 2, close).contains('\n')) {
                    flushPlain()
                    spans += InlineSpan.Strike(text.substring(i + 2, close))
                    i = close + 2
                    continue
                }
            }

            // 斜体 *text*
            if (text[i] == '*' && (i + 1 >= n || text[i + 1] != '*')) {
                val close = text.indexOf('*', i + 1)
                if (close > i + 1 && !text.substring(i + 1, close).contains('\n')) {
                    flushPlain()
                    spans += InlineSpan.Italic(text.substring(i + 1, close))
                    i = close + 1
                    continue
                }
            }

            // 行内标签 #tag
            if (text[i] == '#' && (i == 0 || text[i - 1].isWhitespace() || text[i - 1] in "([（【，。、；：")) {
                var end = i + 1
                while (end < n && isTagChar(text[end])) {
                    end += 1
                }
                if (end > i + 1) {
                    val candidate = TagExtractor.sanitizeTag(text.substring(i + 1, end))
                    if (candidate != null) {
                        flushPlain()
                        spans += InlineSpan.Tag(candidate)
                        i = end
                        continue
                    }
                }
            }

            plain.append(text[i])
            i += 1
        }
        flushPlain()
        return spans
    }

    private fun isTagChar(ch: Char): Boolean =
        ch.isLetterOrDigit() || ch == '_' || ch == '-' || ch == '/'
}
