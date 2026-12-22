package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.TagSummary
import dev.flaremo.ui.PlatformBackHandler
import dev.flaremo.ui.components.MemoCard
import dev.flaremo.ui.components.ToneIconKind
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneControlField

/**
 * 独立搜索页（顶栏唯一搜索入口打开）。
 *
 * - 支持中英文 1–2 字 LIKE 降级与 >=3 字 FTS5 trigram
 * - 支持 `is:pinned`、`in:archive`、`#标签` 快捷筛选与自由输入
 * - 顶对齐容器防止切换筛选时跳位（Tone UI P1-09）
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PhoneSearchScreen(
    initialQuery: String,
    tags: List<TagSummary>,
    onSearch: suspend (query: String) -> List<Memo>,
    onOpenDetail: (Memo) -> Unit,
    onTogglePin: (Memo) -> Unit,
    onToggleArchive: (Memo) -> Unit,
    onCopy: (Memo) -> Unit,
    onDelete: (Memo) -> Unit,
    onBack: () -> Unit,
    revision: Int,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii

    var query by rememberSaveable(initialQuery) { mutableStateOf(initialQuery) }
    var searchFocused by remember { mutableStateOf(false) }
    val focusRequester = remember { FocusRequester() }
    val trimmed = query.trim()
    var results by remember { mutableStateOf<List<Memo>>(emptyList()) }
    var searchedQuery by remember { mutableStateOf("") }

    LaunchedEffect(trimmed, revision) {
        if (trimmed.isEmpty()) {
            results = emptyList()
            searchedQuery = ""
        } else {
            results = onSearch(trimmed)
            searchedQuery = trimmed
        }
    }

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
    }

    PlatformBackHandler(enabled = true) { onBack() }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .imePadding(),
    ) {
        // 搜索顶栏：返回键 + >=16sp 搜索框 + 清空键
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 6.dp, end = 12.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToneIconButton(
                icon = ToneIconKind.BACK,
                contentDescription = "返回",
                onClick = onBack,
                tint = colors.ink,
            )
            Spacer(Modifier.width(4.dp))
            Row(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp)
                    .toneControlField(colors = colors, focused = searchFocused)
                    .padding(start = 12.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(modifier = Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text(
                            text = "搜索记录、#标签 或 is:pinned",
                            style = typography.input,
                            color = colors.inkFaint,
                        )
                    }
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it },
                        singleLine = true,
                        textStyle = typography.input.copy(color = colors.ink),
                        cursorBrush = SolidColor(colors.ink),
                        modifier = Modifier
                            .fillMaxWidth()
                            .focusRequester(focusRequester)
                            .onFocusChanged { searchFocused = it.isFocused },
                    )
                }
                if (query.isNotEmpty()) {
                    ToneIconButton(
                        icon = ToneIconKind.CLOSE,
                        contentDescription = "清空搜索词",
                        onClick = { query = "" },
                        tint = colors.inkMuted,
                    )
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(colors.border))

        if (trimmed.isEmpty()) {
            // 未输入时顶对齐呈现快捷筛选与标签
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 16.dp, vertical = 18.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "快捷筛选",
                        style = typography.label,
                        color = colors.inkMuted,
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SearchQuickChip("已置顶", "is:pinned") { query = it }
                        SearchQuickChip("已归档", "in:archive") { query = it }
                        SearchQuickChip("仅时间线", "in:timeline") { query = it }
                    }
                }

                if (tags.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            text = "按标签查找",
                            style = typography.label,
                            color = colors.inkMuted,
                        )
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            for (tag in tags.take(16)) {
                                SearchQuickChip("#${tag.name} ${tag.count}", "#${tag.name}") {
                                    query = it
                                }
                            }
                        }
                    }
                }
            }
        } else if (results.isEmpty() && searchedQuery == trimmed) {
            ToneEmptyState(
                message = "未找到与「$trimmed」匹配的记录",
                primaryLabel = "清空搜索",
                onPrimary = { query = "" },
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item(key = "count", contentType = "search-count") {
                    Text(
                        text = "找到 ${results.size} 条记录",
                        style = typography.metaNumber,
                        color = colors.inkMuted,
                        modifier = Modifier.padding(bottom = 2.dp),
                    )
                }
                items(
                    items = results,
                    key = { it.id },
                    contentType = { "search-card" },
                ) { memo ->
                    MemoCard(
                        memo = memo,
                        showFullDate = true,
                        onClick = { onOpenDetail(memo) },
                        onTagClick = { clicked -> query = "#$clicked" },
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

@Composable
private fun SearchQuickChip(
    label: String,
    token: String,
    onPick: (String) -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Box(
        modifier = Modifier
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(ToneTheme.radii.pill))
            .background(colors.subtle)
            .clickable(role = Role.Button, onClickLabel = label) { onPick(token) }
            .semantics(mergeDescendants = true) { contentDescription = label }
            .padding(horizontal = 14.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = typography.label.copy(fontFeatureSettings = "tnum"),
            color = colors.inkSecondary,
        )
    }
}
