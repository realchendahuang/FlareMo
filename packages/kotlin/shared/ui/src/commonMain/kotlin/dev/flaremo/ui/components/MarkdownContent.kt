package dev.flaremo.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.flaremo.core.model.InlineSpan
import dev.flaremo.core.model.MarkdownBlock
import dev.flaremo.core.model.MarkdownParser
import dev.flaremo.ui.theme.ToneColors
import dev.flaremo.ui.theme.ToneTheme

/**
 * Tone UI Markdown 阅读态渲染器（零嵌套边框，字重严格 400/500/600）。
 *
 * - 在卡片预览态传 `maxBlocks = 6` 保持时间线干净可扫读；
 * - 在详情页传 `maxBlocks = Int.MAX_VALUE` 并传入 [onToggleTask] 支持直接勾选待办。
 */
private sealed interface RenderedMarkdownBlock {
    data class Heading(val level: Int, val text: AnnotatedString) : RenderedMarkdownBlock
    data class Paragraph(val text: AnnotatedString) : RenderedMarkdownBlock
    data class BulletItem(val text: AnnotatedString) : RenderedMarkdownBlock
    data class OrderedItem(val number: String, val text: AnnotatedString) : RenderedMarkdownBlock
    data class TaskItem(val checked: Boolean, val text: AnnotatedString, val lineIndex: Int) : RenderedMarkdownBlock
    data class Quote(val text: AnnotatedString) : RenderedMarkdownBlock
    data class CodeBlock(val language: String?, val code: String) : RenderedMarkdownBlock
    data object Divider : RenderedMarkdownBlock
}

@Composable
fun MarkdownContent(
    markdown: String,
    modifier: Modifier = Modifier,
    maxBlocks: Int = Int.MAX_VALUE,
    onToggleTask: ((lineIndex: Int) -> Unit)? = null,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val blocks = remember(markdown) { MarkdownParser.parseBlocks(markdown) }
    val truncated = blocks.size > maxBlocks
    val renderedBlocks = remember(blocks, maxBlocks, colors) {
        val visible = if (blocks.size > maxBlocks) blocks.take(maxBlocks) else blocks
        visible.map { block ->
            when (block) {
                is MarkdownBlock.Heading -> RenderedMarkdownBlock.Heading(
                    level = block.level,
                    text = buildInlineAnnotatedString(block.inlines, colors),
                )
                is MarkdownBlock.Paragraph -> RenderedMarkdownBlock.Paragraph(
                    text = buildInlineAnnotatedString(block.inlines, colors),
                )
                is MarkdownBlock.BulletItem -> RenderedMarkdownBlock.BulletItem(
                    text = buildInlineAnnotatedString(block.inlines, colors),
                )
                is MarkdownBlock.OrderedItem -> RenderedMarkdownBlock.OrderedItem(
                    number = block.number,
                    text = buildInlineAnnotatedString(block.inlines, colors),
                )
                is MarkdownBlock.TaskItem -> RenderedMarkdownBlock.TaskItem(
                    checked = block.checked,
                    text = buildInlineAnnotatedString(block.inlines, colors),
                    lineIndex = block.lineIndex,
                )
                is MarkdownBlock.Quote -> RenderedMarkdownBlock.Quote(
                    text = buildInlineAnnotatedString(block.inlines, colors),
                )
                is MarkdownBlock.CodeBlock -> RenderedMarkdownBlock.CodeBlock(
                    language = block.language,
                    code = block.code,
                )
                MarkdownBlock.Divider -> RenderedMarkdownBlock.Divider
            }
        }
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (block in renderedBlocks) {
            when (block) {
                is RenderedMarkdownBlock.Heading -> {
                    val style = when (block.level) {
                        1 -> typography.h1
                        2 -> typography.h2
                        else -> typography.cardTitle.copy(fontWeight = FontWeight.SemiBold)
                    }
                    Text(
                        text = block.text,
                        style = style,
                        color = colors.ink,
                    )
                }

                is RenderedMarkdownBlock.Paragraph -> {
                    Text(
                        text = block.text,
                        style = typography.body,
                        color = colors.ink,
                        maxLines = if (maxBlocks < Int.MAX_VALUE) 8 else Int.MAX_VALUE,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                is RenderedMarkdownBlock.BulletItem -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text(
                            text = "•",
                            style = typography.body,
                            color = colors.inkMuted,
                            modifier = Modifier.width(16.dp),
                        )
                        Text(
                            text = block.text,
                            style = typography.body,
                            color = colors.ink,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is RenderedMarkdownBlock.OrderedItem -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text(
                            text = "${block.number}.",
                            style = typography.body.copy(fontFeatureSettings = "tnum"),
                            color = colors.inkMuted,
                            modifier = Modifier.padding(end = 6.dp),
                        )
                        Text(
                            text = block.text,
                            style = typography.body,
                            color = colors.ink,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is RenderedMarkdownBlock.TaskItem -> {
                    val rowModifier = if (onToggleTask != null) {
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(ToneTheme.radii.sm))
                            .clickable { onToggleTask(block.lineIndex) }
                            .padding(vertical = 4.dp)
                    } else {
                        Modifier.fillMaxWidth()
                    }
                    Row(
                        modifier = rowModifier,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Box(
                            modifier = Modifier
                                .padding(top = 4.dp)
                                .size(18.dp)
                                .clip(RoundedCornerShape(5.dp))
                                .background(if (block.checked) colors.primaryAction else colors.surface)
                                .border(
                                    width = 1.dp,
                                    color = if (block.checked) colors.primaryAction else colors.borderControl,
                                    shape = RoundedCornerShape(5.dp),
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (block.checked) {
                                ToneIcon(
                                    kind = ToneIconKind.CHECK,
                                    tint = colors.onPrimaryAction,
                                    size = 12.dp,
                                )
                            }
                        }
                        Spacer(Modifier.width(10.dp))
                        Text(
                            text = block.text,
                            style = typography.body.copy(
                                textDecoration = if (block.checked) TextDecoration.LineThrough else TextDecoration.None,
                            ),
                            color = if (block.checked) colors.inkMuted else colors.ink,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is RenderedMarkdownBlock.Quote -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 2.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(2.5.dp)
                                .height(22.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(colors.borderControl),
                        )
                        Spacer(Modifier.width(10.dp))
                        Text(
                            text = block.text,
                            style = typography.body,
                            color = colors.inkSecondary,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                is RenderedMarkdownBlock.CodeBlock -> {
                    // 严禁卡片内再套边框：仅使用无边框 subtle 底色分层（Tone UI P0-04）。
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(ToneTheme.radii.md))
                            .background(colors.subtle)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (!block.language.isNullOrBlank()) {
                            Text(
                                text = block.language,
                                style = typography.caption,
                                color = colors.inkMuted,
                            )
                        }
                        Text(
                            text = block.code,
                            style = typography.mono,
                            color = colors.ink,
                        )
                    }
                }

                RenderedMarkdownBlock.Divider -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp)
                            .height(1.dp)
                            .background(colors.border),
                    )
                }
            }
        }

        if (truncated) {
            Text(
                text = "展开全文…",
                style = typography.caption,
                color = colors.inkMuted,
            )
        }
    }
}

private fun buildInlineAnnotatedString(
    inlines: List<InlineSpan>,
    colors: ToneColors,
): AnnotatedString = buildAnnotatedString {
    for (span in inlines) {
        when (span) {
            is InlineSpan.Plain -> append(span.text)
            is InlineSpan.Bold -> {
                // Tone UI 字重上限为 600（SemiBold），禁用 700+
                pushStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = colors.ink))
                append(span.text)
                pop()
            }
            is InlineSpan.Italic -> {
                pushStyle(SpanStyle(fontStyle = FontStyle.Italic))
                append(span.text)
                pop()
            }
            is InlineSpan.Code -> {
                pushStyle(
                    SpanStyle(
                        fontFamily = FontFamily.Monospace,
                        background = colors.subtle,
                        color = colors.ink,
                    ),
                )
                append(" ${span.text} ")
                pop()
            }
            is InlineSpan.Strike -> {
                pushStyle(
                    SpanStyle(
                        textDecoration = TextDecoration.LineThrough,
                        color = colors.inkMuted,
                    ),
                )
                append(span.text)
                pop()
            }
            is InlineSpan.Link -> {
                pushStyle(
                    SpanStyle(
                        color = colors.ink,
                        textDecoration = TextDecoration.Underline,
                    ),
                )
                append(span.label)
                pop()
            }
            is InlineSpan.Tag -> {
                // 保持 90/9/1 克制：正文内 #标签使用次墨色中等字重，不滥用大面积橙色点缀
                pushStyle(
                    SpanStyle(
                        color = colors.inkSecondary,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                append("#${span.name}")
                pop()
            }
        }
    }
}
