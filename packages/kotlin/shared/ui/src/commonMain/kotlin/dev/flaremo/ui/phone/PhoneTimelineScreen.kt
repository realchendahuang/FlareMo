package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.TagSummary
import dev.flaremo.core.sync.SyncUiState
import dev.flaremo.ui.components.FlareMoBrandMark
import dev.flaremo.ui.components.MemoCard
import dev.flaremo.ui.components.ToneIcon
import dev.flaremo.ui.components.ToneIconKind
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneTouchTarget

/**
 * 时间线主屏：按天分组 + Markdown 渲染 + 下拉刷新 + 标签筛选 + 吸底速记。
 *
 * 严格遵循 Tone UI：
 * - 单一搜索入口（顶栏右侧 >= 48dp 搜索图标）
 * - 默认状态不展示「未连接实例」噪音条，仅在同步出错或有待上送队列时温和提示
 * - 输入框 >= 16sp，发送按钮采用 9% Pure Ink 实底与 >= 48dp 触控热区
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PhoneTimelineScreen(
    memos: List<Memo>,
    tags: List<TagSummary>,
    selectedTag: String?,
    draftState: MutableState<String>,
    todayDate: String,
    syncState: SyncUiState?,
    isRefreshing: Boolean,
    onSelectTag: (String?) -> Unit,
    onRefresh: () -> Unit,
    onOpenSearch: () -> Unit,
    onOpenDetail: (Memo) -> Unit,
    onOpenComposer: (String) -> Unit,
    onOpenConnect: () -> Unit,
    onQuickSend: (String) -> Unit,
    onTogglePin: (Memo) -> Unit,
    onToggleArchive: (Memo) -> Unit,
    onCopy: (Memo) -> Unit,
    onDelete: (Memo) -> Unit,
    onRetrySync: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val sections = remember(memos, todayDate) { groupMemosByDay(memos, todayDate) }

    Column(modifier = modifier.fillMaxSize().background(colors.canvas)) {
        TimelineHeader(
            totalCount = memos.size,
            syncState = syncState,
            onOpenSearch = onOpenSearch,
        )

        // 仅在出错或离线有待同步队列时提示，避免常态噪音条（P0-01 / P0-03）
        val errorText = syncState?.lastError
        if (errorText != null) {
            ToneErrorStrip(
                message = errorText,
                actionLabel = "重试同步",
                onAction = onRetrySync,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
            )
        } else if (syncState != null && syncState.connected && (syncState.syncing || syncState.pendingCount > 0)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(if (syncState.syncing) colors.accent else colors.inkMuted),
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    text = if (syncState.syncing) {
                        "正在同步…"
                    } else {
                        "待同步 ${syncState.pendingCount} 条"
                    },
                    style = typography.metaNumber,
                    color = colors.inkMuted,
                )
            }
        }

        if (tags.isNotEmpty() || selectedTag != null) {
            TagFilterStrip(
                tags = tags,
                selectedTag = selectedTag,
                onSelectTag = onSelectTag,
            )
        }

        PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = onRefresh,
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) {
            if (memos.isEmpty()) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(vertical = 16.dp),
                ) {
                    item(key = "empty", contentType = "empty") {
                        if (selectedTag != null) {
                            ToneEmptyState(
                                message = "标签 #$selectedTag 下暂无记录",
                                primaryLabel = "清除筛选",
                                onPrimary = { onSelectTag(null) },
                            )
                        } else {
                            ToneEmptyState(
                                message = "还没有记录",
                                primaryLabel = "写下第一条记录",
                                onPrimary = { onOpenComposer(draftState.value) },
                                secondaryLabel = if (syncState?.connected == true) null else "连接实例",
                                onSecondary = if (syncState?.connected == true) null else onOpenConnect,
                            )
                        }
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        start = 16.dp,
                        end = 16.dp,
                        top = 6.dp,
                        bottom = 20.dp,
                    ),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    for (section in sections) {
                        item(
                            key = "header-${section.key}",
                            contentType = "day-header",
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 8.dp, bottom = 2.dp, start = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = section.title,
                                    style = typography.label,
                                    color = colors.inkMuted,
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = "${section.memos.size}",
                                    style = typography.metaNumber,
                                    color = colors.inkFaint,
                                )
                            }
                        }
                        items(
                            items = section.memos,
                            key = { it.id },
                            contentType = { "memo-card" },
                        ) { memo ->
                            MemoCard(
                                memo = memo,
                                showPinnedBadge = section.key != "pinned",
                                todayDate = todayDate,
                                onClick = { onOpenDetail(memo) },
                                onTagClick = { clickedTag ->
                                    onSelectTag(if (selectedTag == clickedTag) null else clickedTag)
                                },
                                onTogglePin = { onTogglePin(memo) },
                                onToggleArchive = { onToggleArchive(memo) },
                                onCopy = { onCopy(memo) },
                                onDelete = { onDelete(memo) },
                            )
                        }
                    }
                }
            }
        }

        QuickComposerDock(
            draftState = draftState,
            onExpand = { onOpenComposer(draftState.value) },
            onSend = {
                val trimmed = draftState.value.trim()
                if (trimmed.isNotEmpty()) {
                    draftState.value = ""
                    onQuickSend(trimmed)
                }
            },
        )
    }
}

@Composable
private fun TimelineHeader(
    totalCount: Int,
    syncState: SyncUiState?,
    onOpenSearch: () -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .padding(start = 16.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        FlareMoBrandMark(size = 24.dp, withDarkBackdrop = true)
        Spacer(Modifier.width(10.dp))
        Text(
            text = "记录",
            style = typography.h1,
            color = colors.ink,
        )
        if (totalCount > 0) {
            Spacer(Modifier.width(8.dp))
            Text(
                text = "$totalCount",
                style = typography.metaNumber,
                color = colors.inkMuted,
            )
        }
        Spacer(Modifier.weight(1f))
        if (syncState?.connected == true) {
            Box(
                modifier = Modifier
                    .padding(end = 4.dp)
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(if (syncState.lastError != null) colors.danger else colors.successEmphasis)
                    .semantics {
                        contentDescription = if (syncState.lastError != null) "同步异常" else "已连接实例"
                    },
            )
        }
        ToneIconButton(
            icon = ToneIconKind.SEARCH,
            contentDescription = "搜索记录",
            onClick = onOpenSearch,
            tint = colors.ink,
        )
    }
}

@Composable
private fun TagFilterStrip(
    tags: List<TagSummary>,
    selectedTag: String?,
    onSelectTag: (String?) -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val pillShape = RoundedCornerShape(ToneTheme.radii.pill)

    LazyRow(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        item(key = "tag-all", contentType = "tag-chip") {
            val active = selectedTag == null
            Box(
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .clip(pillShape)
                    .clickable(role = Role.Tab, onClickLabel = "全部记录") { onSelectTag(null) }
                    .semantics(mergeDescendants = true) { contentDescription = "全部记录" },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .clip(pillShape)
                        .background(if (active) colors.primaryAction else colors.subtle)
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                ) {
                    Text(
                        text = "全部",
                        style = typography.label,
                        color = if (active) colors.onPrimaryAction else colors.inkSecondary,
                    )
                }
            }
        }
        items(
            items = tags,
            key = { "tag-${it.name}" },
            contentType = { "tag-chip" },
        ) { tag ->
            val active = selectedTag == tag.name
            Box(
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .clip(pillShape)
                    .clickable(
                        role = Role.Tab,
                        onClickLabel = "筛选标签 ${tag.name}",
                    ) { onSelectTag(if (active) null else tag.name) }
                    .semantics(mergeDescendants = true) {
                        contentDescription = "标签 ${tag.name}，${tag.count} 条"
                    },
                contentAlignment = Alignment.Center,
            ) {
                Row(
                    modifier = Modifier
                        .clip(pillShape)
                        .background(if (active) colors.primaryAction else colors.subtle)
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "#${tag.name}",
                        style = typography.label,
                        color = if (active) colors.onPrimaryAction else colors.inkSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = "${tag.count}",
                        style = typography.metaNumber,
                        color = if (active) colors.onPrimaryAction else colors.inkMuted,
                    )
                }
            }
        }
    }
}

@Composable
private fun QuickComposerDock(
    draftState: MutableState<String>,
    onExpand: () -> Unit,
    onSend: () -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val draft = draftState.value
    val hasContent = draft.isNotBlank()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.overlayBar),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(colors.border),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 6.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToneIconButton(
                icon = ToneIconKind.EXPAND,
                contentDescription = "展开全屏编辑器",
                onClick = onExpand,
                tint = colors.inkMuted,
            )

            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(ToneTheme.radii.md))
                    .background(colors.subtle)
                    .border(
                        width = 1.dp,
                        color = if (hasContent) colors.borderControl else colors.border,
                        shape = RoundedCornerShape(ToneTheme.radii.md),
                    )
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (draft.isEmpty()) {
                    Text(
                        text = "记点什么…",
                        style = typography.input,
                        color = colors.inkFaint,
                    )
                }
                BasicTextField(
                    value = draft,
                    onValueChange = { draftState.value = it },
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
                        enabled = hasContent,
                        role = Role.Button,
                        onClickLabel = "保存记录",
                        onClick = onSend,
                    )
                    .semantics(mergeDescendants = true) { contentDescription = "保存记录" },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(if (hasContent) colors.primaryAction else colors.subtle),
                    contentAlignment = Alignment.Center,
                ) {
                    ToneIcon(
                        kind = ToneIconKind.SEND,
                        tint = if (hasContent) colors.onPrimaryAction else colors.inkFaint,
                        size = 18.dp,
                    )
                }
            }
        }
    }
}
