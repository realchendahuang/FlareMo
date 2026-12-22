package dev.flaremo.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.MemoRepository
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.TagSummary
import dev.flaremo.core.sync.SyncController
import dev.flaremo.ui.components.FlareMoBrandMark
import dev.flaremo.ui.components.MemoCard
import dev.flaremo.ui.theme.FlareMoTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 桌面端根视图（Windows 走这一份；开发期在 macOS 的 JVM 上验证）。
 *
 * 布局与 Apple 端 `FMWorkspaceRoot` 同一套数学：
 * `[留白 10 | 侧栏 312 | 拖拽条 8 | 内容列 640 | 留白]`，仅展示已接通数据的真实入口。
 */
@Composable
fun FlareMoDesktopApp(
    repository: MemoRepository,
    sync: SyncController? = null,
    modifier: Modifier = Modifier,
) {
    FlareMoTheme {
        val colors = FlareMoTheme.colors
        val scope = rememberCoroutineScope()
        var memos by remember { mutableStateOf<List<Memo>>(emptyList()) }
        var tags by remember { mutableStateOf<List<TagSummary>>(emptyList()) }
        var totalCount by remember { mutableIntStateOf(0) }
        var selectedTag by remember { mutableStateOf<String?>(null) }
        var revision by remember { mutableIntStateOf(0) }

        val syncState = sync?.state?.collectAsState()?.value

        LaunchedEffect(
            revision,
            selectedTag,
            syncState?.lastSyncAtEpochMillis,
            syncState?.memoCount,
            syncState?.workspaceRevision,
        ) {
            val loaded = withContext(Dispatchers.IO) {
                val list = if (selectedTag != null) {
                    repository.search(query = "in:timeline", tag = selectedTag, limit = 300)
                } else {
                    repository.list(limit = 300)
                }
                Triple(list, repository.listTags(), repository.count())
            }
            memos = loaded.first
            tags = loaded.second
            totalCount = loaded.third
        }

        Row(modifier = modifier.fillMaxSize().background(colors.background)) {
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.width(312.dp).fillMaxHeight()) {
                Box(modifier = Modifier.weight(1f)) {
                    Sidebar(
                        memoCount = totalCount,
                        tags = tags,
                        selectedTag = selectedTag,
                        onSelectTag = { selectedTag = it },
                    )
                }
                SyncSidebarPanel(
                    sync = sync,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
                )
            }
            Spacer(Modifier.width(8.dp))
            ContentColumn(
                title = selectedTag?.let { "#$it" } ?: "记录",
                memos = memos,
                onTagClick = { clicked ->
                    selectedTag = if (selectedTag == clicked) null else clicked
                },
                onTogglePin = { memo ->
                    scope.launch(Dispatchers.IO) {
                        repository.setPinned(memo.id, !memo.pinned)
                        sync?.refreshLocalStats()
                        revision += 1
                    }
                },
                onDelete = { memo ->
                    scope.launch(Dispatchers.IO) {
                        repository.delete(memo.id)
                        sync?.refreshLocalStats()
                        revision += 1
                    }
                },
                modifier = Modifier.width(640.dp).fillMaxHeight(),
            )
            Spacer(Modifier.weight(1f))
        }
    }
}

@Composable
private fun Sidebar(
    memoCount: Int,
    tags: List<TagSummary>,
    selectedTag: String?,
    onSelectTag: (String?) -> Unit,
) {
    val colors = FlareMoTheme.colors
    val typography = FlareMoTheme.typography

    Column(modifier = Modifier.width(312.dp).fillMaxHeight().padding(horizontal = 10.dp)) {
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            FlareMoBrandMark(size = 22.dp, withDarkBackdrop = true)
            Spacer(Modifier.width(8.dp))
            Text("FlareMo", style = typography.title, color = colors.foreground)
        }
        Spacer(Modifier.height(12.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(colors.secondary.copy(alpha = 0.5f))
                .padding(vertical = 10.dp),
        ) {
            StatCell(Modifier.weight(1f), "$memoCount", "记录")
            StatCell(Modifier.weight(1f), "${tags.size}", "标签")
        }
        Spacer(Modifier.height(14.dp))

        NavRow(
            label = "全部记录",
            active = selectedTag == null,
            onClick = { onSelectTag(null) },
        )

        if (tags.isNotEmpty()) {
            Spacer(Modifier.height(18.dp))
            Text(
                text = "标签",
                style = typography.label,
                color = colors.mutedForeground,
                modifier = Modifier.padding(horizontal = 10.dp),
            )
            Spacer(Modifier.height(6.dp))
            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                items(
                    items = tags,
                    key = { it.name },
                    contentType = { "desktop-tag" },
                ) { tag ->
                    NavRow(
                        label = "#${tag.name}  ${tag.count}",
                        active = selectedTag == tag.name,
                        onClick = { onSelectTag(if (selectedTag == tag.name) null else tag.name) },
                    )
                }
            }
        }
    }
}

@Composable
private fun StatCell(modifier: Modifier, value: String, label: String) {
    val colors = FlareMoTheme.colors
    val typography = FlareMoTheme.typography
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = typography.headline, color = colors.foreground)
        Text(label, style = typography.caption, color = colors.mutedForeground)
    }
}

@Composable
private fun NavRow(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    val colors = FlareMoTheme.colors
    val typography = FlareMoTheme.typography

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .then(
                if (active) {
                    Modifier
                        .background(colors.card)
                        .border(1.dp, colors.border.copy(alpha = 0.7f), RoundedCornerShape(10.dp))
                } else {
                    Modifier
                },
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = typography.navigation.copy(fontWeight = if (active) FontWeight.Medium else FontWeight.Normal),
            color = if (active) colors.foreground else colors.foreground.copy(alpha = 0.7f),
        )
    }
}

@Composable
private fun ContentColumn(
    title: String,
    memos: List<Memo>,
    onTagClick: (String) -> Unit,
    onTogglePin: (Memo) -> Unit,
    onDelete: (Memo) -> Unit,
    modifier: Modifier,
) {
    val colors = FlareMoTheme.colors
    val typography = FlareMoTheme.typography

    Column(modifier = modifier.fillMaxHeight()) {
        Row(
            modifier = Modifier.fillMaxWidth().height(56.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, style = typography.title, color = colors.foreground)
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(bottom = 64.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            items(
                items = memos,
                key = { it.id },
                contentType = { "desktop-memo-card" },
            ) { memo ->
                MemoCard(
                    memo = memo,
                    onTagClick = onTagClick,
                    onTogglePin = { onTogglePin(memo) },
                    onDelete = { onDelete(memo) },
                )
            }
        }
    }
}
