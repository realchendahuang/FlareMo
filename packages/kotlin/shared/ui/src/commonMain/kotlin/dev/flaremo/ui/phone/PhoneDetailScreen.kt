package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.isoToLocalDate
import dev.flaremo.core.db.isoToLocalTime
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.MemoComment
import dev.flaremo.core.model.TagExtractor
import dev.flaremo.ui.PlatformBackHandler
import dev.flaremo.ui.components.MarkdownContent
import dev.flaremo.ui.components.ToneIcon
import dev.flaremo.ui.components.ToneIconKind
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneTouchTarget

/**
 * 记录详情页：
 * - 干净平铺阅读面（无外层套娃卡片）
 * - 自动剥离正文末尾纯 `#标签` 行，不与底部标签胶囊重复
 * - 支持待办复选框直接勾选、标签点击跳转搜索、离线/在线评论读写
 * - 底部明确操作条：置顶、归档、复制、删除（删除/归档均通过 Snackbar 提供撤销）
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PhoneDetailScreen(
    memo: Memo,
    comments: List<MemoComment> = emptyList(),
    onAddComment: (String) -> Unit = {},
    onBack: () -> Unit,
    onEdit: () -> Unit,
    onTogglePin: () -> Unit,
    onToggleArchive: () -> Unit,
    onCopy: () -> Unit,
    onDelete: () -> Unit,
    onTagClick: (String) -> Unit,
    onToggleTask: (lineIndex: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii
    val focusManager = LocalFocusManager.current
    val imeVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0

    var commentDraft by rememberSaveable(memo.id) { mutableStateOf("") }
    val renderedBody = remember(memo.content, memo.tags) {
        if (memo.tags.isNotEmpty()) {
            TagExtractor.stripTrailingTagOnlyLines(memo.content)
        } else {
            memo.content
        }
    }

    PlatformBackHandler(enabled = true) { onBack() }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .imePadding(),
    ) {
        ToneSubScreenHeader(
            title = "记录详情",
            onBack = onBack,
            actions = {
                ToneQuietButton(
                    text = "编辑记录",
                    onClick = onEdit,
                    tint = colors.ink,
                )
            },
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 元信息行（时间 + 状态，tabular-nums）
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "${isoToLocalDate(memo.createdAt)} ${isoToLocalTime(memo.createdAt)}",
                    style = typography.metaNumber,
                    color = colors.inkMuted,
                )
                if (memo.pinned) {
                    Text(
                        text = "已置顶",
                        style = typography.label,
                        color = colors.accent,
                    )
                }
                if (memo.isArchived) {
                    Text(
                        text = "已归档",
                        style = typography.label,
                        color = colors.inkMuted,
                    )
                }
            }

            // 正文 Markdown 完整渲染（支持直接勾选待办）
            MarkdownContent(
                markdown = renderedBody,
                maxBlocks = Int.MAX_VALUE,
                onToggleTask = onToggleTask,
            )

            // 标签列表（点击直接进入对应标签搜索）
            if (memo.tags.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    for (tag in memo.tags) {
                        Box(
                            modifier = Modifier
                                .heightIn(min = 44.dp)
                                .clip(RoundedCornerShape(radii.sm))
                                .clickable(
                                    role = Role.Button,
                                    onClickLabel = "搜索标签 $tag",
                                ) { onTagClick(tag) }
                                .semantics(mergeDescendants = true) {
                                    contentDescription = "搜索标签 $tag"
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "#$tag",
                                style = typography.caption,
                                color = colors.inkSecondary,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(radii.sm))
                                    .background(colors.subtle)
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                            )
                        }
                    }
                }
            }

            if (memo.updatedAt != memo.createdAt) {
                Text(
                    text = "更新于 ${isoToLocalDate(memo.updatedAt)} ${isoToLocalTime(memo.updatedAt)}",
                    style = typography.metaNumber,
                    color = colors.inkFaint,
                )
            }

            // 评论区（平铺零套娃）
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp)
                    .height(1.dp)
                    .background(colors.border),
            )
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = "评论",
                        style = typography.label,
                        color = colors.inkMuted,
                    )
                    if (comments.isNotEmpty()) {
                        Text(
                            text = "${comments.size}",
                            style = typography.metaNumber,
                            color = colors.inkFaint,
                        )
                    }
                }
                if (comments.isEmpty()) {
                    Text(
                        text = "暂无评论",
                        style = typography.callout,
                        color = colors.inkFaint,
                    )
                } else {
                    for ((index, comment) in comments.withIndex()) {
                        if (index > 0) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(1.dp)
                                    .background(colors.border),
                            )
                        }
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = "${isoToLocalDate(comment.createdAt)} ${isoToLocalTime(comment.createdAt)}",
                                style = typography.metaNumber,
                                color = colors.inkMuted,
                            )
                            MarkdownContent(
                                markdown = comment.content,
                                maxBlocks = Int.MAX_VALUE,
                            )
                        }
                    }
                }
            }
        }

        // 吸底评论输入条（>= 16sp，发送按钮 >= 48dp）
        val hasComment = commentDraft.isNotBlank()
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(colors.border))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.overlayBar)
                .padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(radii.md))
                    .background(colors.subtle)
                    .border(
                        width = 1.dp,
                        color = if (hasComment) colors.borderControl else colors.border,
                        shape = RoundedCornerShape(radii.md),
                    )
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (commentDraft.isEmpty()) {
                    Text(
                        text = "写条评论…",
                        style = typography.input,
                        color = colors.inkFaint,
                    )
                }
                BasicTextField(
                    value = commentDraft,
                    onValueChange = { commentDraft = it },
                    textStyle = typography.input.copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.ink),
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Box(
                modifier = Modifier
                    .toneTouchTarget()
                    .clickable(
                        enabled = hasComment,
                        role = Role.Button,
                        onClickLabel = "发送评论",
                    ) {
                        val trimmed = commentDraft.trim()
                        if (trimmed.isNotEmpty()) {
                            onAddComment(trimmed)
                            commentDraft = ""
                            focusManager.clearFocus()
                        }
                    }
                    .semantics(mergeDescendants = true) { contentDescription = "发送评论" },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(if (hasComment) colors.primaryAction else colors.subtle),
                    contentAlignment = Alignment.Center,
                ) {
                    ToneIcon(
                        kind = ToneIconKind.SEND,
                        tint = if (hasComment) colors.onPrimaryAction else colors.inkFaint,
                        size = 18.dp,
                    )
                }
            }
        }

        // 底部操作条（软键盘弹起时收起，避免抢占评论输入空间；全员 >= 48dp 热区）
        if (!imeVisible) {
            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(colors.border))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.surface)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DetailActionButton(
                    icon = ToneIconKind.PIN,
                    label = if (memo.pinned) "取消置顶" else "置顶",
                    tint = if (memo.pinned) colors.accent else colors.inkSecondary,
                    onClick = onTogglePin,
                    modifier = Modifier.weight(1f),
                )
                DetailActionButton(
                    icon = ToneIconKind.ARCHIVE,
                    label = if (memo.isArchived) "取消归档" else "归档",
                    tint = colors.inkSecondary,
                    onClick = onToggleArchive,
                    modifier = Modifier.weight(1f),
                )
                DetailActionButton(
                    icon = ToneIconKind.COPY,
                    label = "复制",
                    tint = colors.inkSecondary,
                    onClick = onCopy,
                    modifier = Modifier.weight(1f),
                )
                DetailActionButton(
                    icon = ToneIconKind.TRASH,
                    label = "删除",
                    tint = colors.dangerInk,
                    onClick = onDelete,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun DetailActionButton(
    icon: ToneIconKind,
    label: String,
    tint: androidx.compose.ui.graphics.Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = ToneTheme.typography
    Row(
        modifier = modifier
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(ToneTheme.radii.md))
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = label }
            .padding(horizontal = 6.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ToneIcon(kind = icon, tint = tint, size = 18.dp)
        Spacer(Modifier.width(5.dp))
        Text(
            text = label,
            style = typography.label,
            color = tint,
            maxLines = 1,
        )
    }
}
