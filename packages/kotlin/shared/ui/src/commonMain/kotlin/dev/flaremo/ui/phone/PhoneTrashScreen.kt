package dev.flaremo.ui.phone

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.isoToLocalDate
import dev.flaremo.core.db.isoToLocalTime
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.TagExtractor
import dev.flaremo.ui.PlatformBackHandler
import dev.flaremo.ui.components.MarkdownContent
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneSurfaceCard

/**
 * 回收站页：
 * - 展示所有已软删除记录（按删除时间倒序）
 * - 支持单条「恢复记录」、「彻底删除」（需二次确认）及顶栏「清空」（需二次确认）
 * - 彻底删除会同步触发服务端 `DELETE /api/app/memos/:id?hard=true`
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PhoneTrashScreen(
    memos: List<Memo>,
    onBack: () -> Unit,
    onRestore: (Memo) -> Unit,
    onHardDelete: (Memo) -> Unit,
    onEmptyTrash: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii

    var pendingHardDelete by remember { mutableStateOf<Memo?>(null) }
    var confirmEmpty by remember { mutableStateOf(false) }

    PlatformBackHandler(enabled = true) { onBack() }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas),
    ) {
        ToneSubScreenHeader(
            title = "回收站",
            onBack = onBack,
            actions = {
                if (memos.isNotEmpty()) {
                    ToneQuietButton(
                        text = "清空",
                        onClick = { confirmEmpty = true },
                        tint = colors.dangerInk,
                    )
                }
            },
        )

        if (memos.isEmpty()) {
            ToneEmptyState(
                message = "回收站为空",
                primaryLabel = "返回设置",
                onPrimary = onBack,
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(
                    items = memos,
                    key = { it.id },
                    contentType = { "trashed-card" },
                ) { memo ->
                    val renderedBody = remember(memo.content, memo.tags) {
                        if (memo.tags.isNotEmpty()) {
                            TagExtractor.stripTrailingTagOnlyLines(memo.content)
                        } else {
                            memo.content
                        }
                    }
                    val deletedTimestamp = memo.deletedAt ?: memo.updatedAt
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .toneSurfaceCard(colors = colors, shape = RoundedCornerShape(radii.lg)),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text(
                                text = "删除于 ${isoToLocalDate(deletedTimestamp)} ${isoToLocalTime(deletedTimestamp)}",
                                style = typography.metaNumber,
                                color = colors.inkMuted,
                            )
                            MarkdownContent(
                                markdown = renderedBody,
                                maxBlocks = 6,
                            )
                            if (memo.tags.isNotEmpty()) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    for (tag in memo.tags) {
                                        Text(
                                            text = "#$tag",
                                            style = typography.caption,
                                            color = colors.inkSecondary,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(radii.sm))
                                                .background(colors.subtle)
                                                .padding(horizontal = 8.dp, vertical = 4.dp),
                                        )
                                    }
                                }
                            }
                        }

                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(1.dp)
                                .background(colors.border),
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ToneQuietButton(
                                text = "恢复记录",
                                onClick = { onRestore(memo) },
                                tint = colors.ink,
                            )
                            Spacer(Modifier.weight(1f))
                            ToneQuietButton(
                                text = "彻底删除",
                                onClick = { pendingHardDelete = memo },
                                tint = colors.dangerInk,
                            )
                        }
                    }
                }
            }
        }
    }

    val targetDelete = pendingHardDelete
    if (targetDelete != null) {
        ToneConfirmDialog(
            title = "彻底删除这条记录？",
            message = "删除后将无法恢复。",
            confirmLabel = "彻底删除",
            onConfirm = {
                pendingHardDelete = null
                onHardDelete(targetDelete)
            },
            onDismiss = { pendingHardDelete = null },
            destructive = true,
        )
    }

    if (confirmEmpty) {
        ToneConfirmDialog(
            title = "清空回收站？",
            message = "回收站中的 ${memos.size} 条记录将被彻底删除且无法恢复。",
            confirmLabel = "清空回收站",
            onConfirm = {
                confirmEmpty = false
                onEmptyTrash()
            },
            onDismiss = { confirmEmpty = false },
            destructive = true,
        )
    }
}
