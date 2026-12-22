package dev.flaremo.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.isoToLocalDate
import dev.flaremo.core.db.isoToLocalTime
import dev.flaremo.core.db.localDateToday
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.TagExtractor
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneSurfaceCard
import dev.flaremo.ui.theme.toneTouchTarget

/**
 * 一张记录卡片（Tone UI TN-BRAND-111 v1.3）：
 * - 干净不透明表面 + 1dp 发丝边 + 暗色 1px 顶部微高光
 * - 单一克制置顶标识（仅在 [showPinnedBadge] 为真时展示一个小图钉，彻底消除三重冗余置顶提示与生硬截断竖条）
 * - 自动剥离正文末尾纯 `#标签` 行，不再与底部胶囊重复渲染
 * - 所有动作按钮满足 >= 48dp 热区并合并无障碍语义
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MemoCard(
    memo: Memo,
    modifier: Modifier = Modifier,
    onTogglePin: (() -> Unit)? = null,
    onDelete: (() -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    onTagClick: ((String) -> Unit)? = null,
    onToggleArchive: (() -> Unit)? = null,
    onCopy: (() -> Unit)? = null,
    showFullDate: Boolean = false,
    showPinnedBadge: Boolean = true,
    todayDate: String = localDateToday(),
    deleteLabel: String = "删除记录",
    onRestore: (() -> Unit)? = null,
) {
    val colors = ToneTheme.colors
    val radii = ToneTheme.radii
    val typography = ToneTheme.typography
    val shape = remember(radii.lg) { RoundedCornerShape(radii.lg) }

    val timeLabel = remember(memo.createdAt, showFullDate, todayDate) {
        val localDate = isoToLocalDate(memo.createdAt)
        val localTime = isoToLocalTime(memo.createdAt)
        when {
            showFullDate -> "$localDate $localTime"
            localDate == todayDate -> localTime
            else -> "${localDate.drop(5)} $localTime"
        }
    }

    val renderedBody = remember(memo.content, memo.tags) {
        if (memo.tags.isNotEmpty()) {
            TagExtractor.stripTrailingTagOnlyLines(memo.content)
        } else {
            memo.content
        }
    }

    val cardModifier = modifier
        .fillMaxWidth()
        .toneSurfaceCard(colors = colors, shape = shape)
        .then(
            if (onClick != null) {
                Modifier.clickable(
                    role = Role.Button,
                    onClickLabel = "打开记录详情",
                    onClick = onClick,
                )
            } else {
                Modifier
            },
        )

    Column(
        modifier = cardModifier.padding(
            start = 16.dp,
            end = 8.dp,
            top = 6.dp,
            bottom = 14.dp,
        ),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (memo.pinned && showPinnedBadge) {
                ToneIcon(
                    kind = ToneIconKind.PIN,
                    tint = colors.accent,
                    size = 13.dp,
                )
                Spacer(Modifier.width(5.dp))
            }
            Text(
                text = timeLabel,
                style = typography.metaNumber,
                color = colors.inkMuted,
            )
            if (memo.isArchived) {
                Spacer(Modifier.width(8.dp))
                Text(
                    text = "已归档",
                    style = typography.caption,
                    color = colors.inkMuted,
                )
            }
            if (memo.commentCount > 0) {
                Spacer(Modifier.width(10.dp))
                ToneIcon(
                    kind = ToneIconKind.COMMENT,
                    tint = colors.inkFaint,
                    size = 13.dp,
                )
                Spacer(Modifier.width(3.dp))
                Text(
                    text = "${memo.commentCount}",
                    style = typography.metaNumber,
                    color = colors.inkMuted,
                )
            }
            Spacer(Modifier.weight(1f))
            if (onTogglePin != null || onDelete != null || onToggleArchive != null || onCopy != null || onRestore != null) {
                MemoCardMenu(
                    memo = memo,
                    onTogglePin = onTogglePin,
                    onToggleArchive = onToggleArchive,
                    onRestore = onRestore,
                    onCopy = onCopy,
                    onDelete = onDelete,
                    deleteLabel = deleteLabel,
                )
            } else {
                Spacer(Modifier.height(36.dp))
            }
        }

        Box(modifier = Modifier.padding(end = 8.dp)) {
            MarkdownContent(
                markdown = renderedBody,
                maxBlocks = 6,
            )
        }

        if (memo.tags.isNotEmpty()) {
            Spacer(Modifier.height(4.dp))
            FlowRow(
                modifier = Modifier.padding(end = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                val tagShape = remember(radii.sm) { RoundedCornerShape(radii.sm) }
                for (tag in memo.tags) {
                    if (onTagClick != null) {
                        Box(
                            modifier = Modifier
                                .heightIn(min = 44.dp)
                                .clip(tagShape)
                                .clickable(
                                    role = Role.Button,
                                    onClickLabel = "筛选标签 $tag",
                                ) { onTagClick(tag) }
                                .semantics(mergeDescendants = true) {
                                    contentDescription = "筛选标签 $tag"
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "#$tag",
                                style = typography.caption,
                                color = colors.inkSecondary,
                                modifier = Modifier
                                    .clip(tagShape)
                                    .background(colors.subtle)
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    } else {
                        Text(
                            text = "#$tag",
                            style = typography.caption,
                            color = colors.inkSecondary,
                            modifier = Modifier
                                .clip(tagShape)
                                .background(colors.subtle)
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MemoCardMenu(
    memo: Memo,
    onTogglePin: (() -> Unit)?,
    onToggleArchive: (() -> Unit)?,
    onRestore: (() -> Unit)?,
    onCopy: (() -> Unit)?,
    onDelete: (() -> Unit)?,
    deleteLabel: String,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    var expanded by remember { mutableStateOf(false) }

    Box {
        Box(
            modifier = Modifier
                .toneTouchTarget()
                .clip(RoundedCornerShape(ToneTheme.radii.md))
                .clickable(
                    role = Role.Button,
                    onClickLabel = "更多操作",
                ) { expanded = true }
                .semantics(mergeDescendants = true) { contentDescription = "更多操作" },
            contentAlignment = Alignment.Center,
        ) {
            ToneIcon(
                kind = ToneIconKind.MORE,
                tint = colors.inkMuted,
                size = 18.dp,
            )
        }

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            containerColor = colors.surface,
        ) {
            if (onRestore != null) {
                DropdownMenuItem(
                    text = {
                        Text(
                            text = "恢复记录",
                            style = typography.callout,
                            color = colors.ink,
                        )
                    },
                    onClick = {
                        expanded = false
                        onRestore()
                    },
                )
            }
            if (onTogglePin != null) {
                DropdownMenuItem(
                    text = {
                        Text(
                            text = if (memo.pinned) "取消置顶" else "置顶记录",
                            style = typography.callout,
                            color = colors.ink,
                        )
                    },
                    onClick = {
                        expanded = false
                        onTogglePin()
                    },
                )
            }
            if (onToggleArchive != null) {
                DropdownMenuItem(
                    text = {
                        Text(
                            text = if (memo.isArchived) "取消归档" else "归档记录",
                            style = typography.callout,
                            color = colors.ink,
                        )
                    },
                    onClick = {
                        expanded = false
                        onToggleArchive()
                    },
                )
            }
            if (onCopy != null) {
                DropdownMenuItem(
                    text = {
                        Text(
                            text = "复制内容",
                            style = typography.callout,
                            color = colors.ink,
                        )
                    },
                    onClick = {
                        expanded = false
                        onCopy()
                    },
                )
            }
            if (onDelete != null) {
                DropdownMenuItem(
                    text = {
                        Text(
                            text = deleteLabel,
                            style = typography.callout,
                            color = colors.dangerInk,
                        )
                    },
                    onClick = {
                        expanded = false
                        onDelete()
                    },
                )
            }
        }
    }
}
