package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.flaremo.core.model.Memo
import dev.flaremo.ui.PlatformBackHandler
import dev.flaremo.ui.components.MemoCard
import dev.flaremo.ui.theme.ToneTheme

/** 已归档记录列表页（从设置进入，支持恢复到时间线、复制或删除并撤销）。 */
@Composable
internal fun PhoneArchiveScreen(
    memos: List<Memo>,
    onBack: () -> Unit,
    onOpenDetail: (Memo) -> Unit,
    onUnarchive: (Memo) -> Unit,
    onCopy: (Memo) -> Unit,
    onDelete: (Memo) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    PlatformBackHandler(enabled = true) { onBack() }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas),
    ) {
        ToneSubScreenHeader(
            title = "已归档记录",
            onBack = onBack,
        )

        if (memos.isEmpty()) {
            ToneEmptyState(
                message = "暂无已归档记录",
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
                    contentType = { "archived-card" },
                ) { memo ->
                    MemoCard(
                        memo = memo,
                        showFullDate = true,
                        onClick = { onOpenDetail(memo) },
                        onToggleArchive = { onUnarchive(memo) },
                        onCopy = { onCopy(memo) },
                        onDelete = { onDelete(memo) },
                    )
                }
            }
        }
    }
}
