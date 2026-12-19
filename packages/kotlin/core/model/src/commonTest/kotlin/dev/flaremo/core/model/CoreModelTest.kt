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
}
