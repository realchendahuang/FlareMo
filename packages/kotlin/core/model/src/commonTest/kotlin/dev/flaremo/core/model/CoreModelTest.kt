package dev.flaremo.core.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class CoreModelTest {
    @Test
    fun tagExtractorExtractsCjkAndNestedTagsWhileSkippingCodeAndHeadings() {
        val markdown = """
            # 一级标题不是标签
            今天整理了 #产品 与 #读书/笔记 的思路，以及 `#代码内标签` 和 #123。
            ```kotlin
            val ignored = "#代码块内不算"
            ```
            结尾补充 #android-dev。
        """.trimIndent()

        assertEquals(listOf("产品", "读书/笔记", "android-dev"), TagExtractor.extract(markdown))
        assertEquals(
            listOf("手工", "产品", "读书/笔记", "android-dev"),
            TagExtractor.merge(markdown, listOf("#手工", "产品")),
        )
    }

    @Test
    fun searchQueryParserHandlesOperatorsAndUnknownTokens() {
        val parsed = SearchQueryParser.parse("is:pinned in:archive #产品 tag:设计 foo:bar 同步")
        assertTrue(parsed.pinnedOnly)
        assertFalse(parsed.hasAttachmentOnly)
        assertEquals(SearchScope.ARCHIVE, parsed.scope)
        assertEquals(listOf("产品", "设计"), parsed.tags)
        assertEquals(listOf("foo:bar", "同步"), parsed.terms)
    }

    @Test
    fun markdownParserParsesBlocksInlinesAndTogglesTasks() {
        val md = """
            ## 今日计划
            - [ ] 补齐 **单测** 与 `R8` 规则
            - [x] 验证 #产品 流程
            > 简约不简单
            ```sh
            ./gradlew test
            ```
            ---
        """.trimIndent()

        val blocks = MarkdownParser.parseBlocks(md)
        assertEquals(6, blocks.size)
        assertTrue(blocks[0] is MarkdownBlock.Heading)
        val todo = blocks[1] as MarkdownBlock.TaskItem
        assertFalse(todo.checked)
        assertEquals(1, todo.lineIndex)
        assertTrue((blocks[2] as MarkdownBlock.TaskItem).checked)
        assertTrue(blocks[3] is MarkdownBlock.Quote)
        assertEquals("sh", (blocks[4] as MarkdownBlock.CodeBlock).language)
        assertTrue(blocks[5] is MarkdownBlock.Divider)

        val toggled = MarkdownParser.toggleTaskAtLine(md, todo.lineIndex)
        assertTrue(toggled.lines()[1].contains("[x]"))
    }

    @Test
    fun stripTrailingTagOnlyLinesRemovesTrailingTagLineWithoutEmptyingTagOnlyMemo() {
        assertEquals(
            "今天完成 Tone UI 视觉收口。",
            TagExtractor.stripTrailingTagOnlyLines("今天完成 Tone UI 视觉收口。\n#产品 #Android"),
        )
        assertEquals(
            "第一段含 #行内标签 保留\n第二段正文",
            TagExtractor.stripTrailingTagOnlyLines("第一段含 #行内标签 保留\n第二段正文\n\n#收尾标签\n#读书/笔记"),
        )
        assertEquals(
            "#纯标签记录",
            TagExtractor.stripTrailingTagOnlyLines("#纯标签记录"),
        )
    }

    @Test
    fun activeTagQueryDetectsLivePrefixAndSkipsMarkdownHeadings() {
        val m1 = TagExtractor.activeTagQuery("整理想法 #产")
        assertEquals(ActiveTagMatch(startIndex = 5, endIndex = 7, prefix = "产"), m1)
        val (replaced, cursor) = TagExtractor.replaceActiveTag("整理想法 #产", m1!!, "产品")
        assertEquals("整理想法 #产品 ", replaced)
        assertEquals(replaced.length, cursor)

        // 空前缀 `#` 也应触发候选补全
        assertEquals(ActiveTagMatch(startIndex = 0, endIndex = 1, prefix = ""), TagExtractor.activeTagQuery("#"))
        // Markdown 标题 `##` 与词中 `foo#bar` 不得误触发
        assertEquals(null, TagExtractor.activeTagQuery("## 标题"))
        assertEquals(null, TagExtractor.activeTagQuery("https://a.com#top"))
    }

    @Test
    fun toggleTaskAtLineOnlyTogglesLeadingCheckboxAndIgnoresNonTaskLines() {
        val md = """
            普通行里出现 [ ] 不应被误改
            - [ ] 勾选这里但正文里也有 [ ]
            - [X] 大写完成态也要能取消
        """.trimIndent()

        // 普通行保持不变
        assertEquals(md, MarkdownParser.toggleTaskAtLine(md, 0))
        // 越界行号安全返回原文
        assertEquals(md, MarkdownParser.toggleTaskAtLine(md, 99))

        val afterToggle1 = MarkdownParser.toggleTaskAtLine(md, 1)
        assertEquals("- [x] 勾选这里但正文里也有 [ ]", afterToggle1.lines()[1])

        val afterToggle2 = MarkdownParser.toggleTaskAtLine(md, 2)
        assertEquals("- [ ] 大写完成态也要能取消", afterToggle2.lines()[2])
    }

    @Test
    fun markdownParserHandlesUnclosedCodeFenceLinksQuotesAndLists() {
        val md = """
            > 引用第一行
            > 引用第二行
            1. 第一项 [FlareMo](https://flaremo.example.com)
            - 普通项 ~~删除~~ *斜体*
            ```kotlin
            val unclosed = true
        """.trimIndent()

        val blocks = MarkdownParser.parseBlocks(md)
        assertEquals(4, blocks.size)
        assertTrue(blocks[0] is MarkdownBlock.Quote)
        val ordered = blocks[1] as MarkdownBlock.OrderedItem
        assertEquals("1", ordered.number)
        assertTrue(ordered.inlines.any { it is InlineSpan.Link && it.url == "https://flaremo.example.com" })
        val bullet = blocks[2] as MarkdownBlock.BulletItem
        assertTrue(bullet.inlines.any { it is InlineSpan.Strike && it.text == "删除" })
        assertTrue(bullet.inlines.any { it is InlineSpan.Italic && it.text == "斜体" })
        val code = blocks[3] as MarkdownBlock.CodeBlock
        assertEquals("kotlin", code.language)
        assertEquals("val unclosed = true", code.code)
    }
}
