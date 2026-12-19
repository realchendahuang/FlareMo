package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.isoToLocalTime
import dev.flaremo.core.db.localDateToday
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.model.TagExtractor
import dev.flaremo.ui.components.MarkdownContent
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneSurfaceCard

/**
 * 今日回顾卡片流（Tone UI P0-02 单屏单关注点，P0-05 单一主 CTA「标记已读」）：
 * - 在线优先调用服务端 `/api/app/review/today`，离线回退本地严格阶梯回顾算法（排除 < 2 天新记录，上限 7 条）
 * - 卡片高度随正文内容自然贴合，杜绝短文撑成巨大空心白盒
 * - 1% 品牌色仅用于真正的「往年今日」标记，其余历史日期保持克制 `inkMuted`
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PhoneReviewScreen(
    entries: List<ReviewEntry>,
    reviewedTodayCount: Int,
    totalMemoCount: Int,
    isLoading: Boolean = false,
    onMarkReviewed: (Memo) -> Unit,
    onSkip: (Memo) -> Unit,
    onMute: (Memo) -> Unit,
    onOpenDetail: (Memo) -> Unit,
    onOpenComposer: () -> Unit,
    onGoTimeline: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii
    val today = localDateToday()
    val totalToday = reviewedTodayCount + entries.size

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas),
    ) {
        // 顶栏：标题 + 今日进度（tabular-nums）
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "今日回顾",
                style = typography.h1,
                color = colors.ink,
            )
            Spacer(Modifier.weight(1f))
            if (totalToday > 0) {
                Text(
                    text = "已读 $reviewedTodayCount / $totalToday",
                    style = typography.metaNumber,
                    color = colors.inkMuted,
                )
            }
        }

        val current = entries.firstOrNull()
        if (current == null) {
            Box(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentAlignment = Alignment.TopCenter,
            ) {
                when {
                    isLoading -> {
                        Text(
                            text = "正在加载今日回顾…",
                            style = typography.callout,
                            color = colors.inkMuted,
                            modifier = Modifier.padding(top = 56.dp),
                        )
                    }
                    totalMemoCount == 0 -> {
                        ToneEmptyState(
                            message = "还没有可回顾的记录",
                            primaryLabel = "写下第一条记录",
                            onPrimary = onOpenComposer,
                        )
                    }
                    reviewedTodayCount > 0 -> {
                        ToneEmptyState(
                            message = "今日已回顾 $reviewedTodayCount 条记录",
                            primaryLabel = "返回时间线",
                            onPrimary = onGoTimeline,
                        )
                    }
                    else -> {
                        ToneEmptyState(
                            message = "今日暂无可回顾记录",
                            primaryLabel = "返回时间线",
                            onPrimary = onGoTimeline,
                        )
                    }
                }
            }
        } else {
            val memo = current.memo
            val renderedBody = remember(memo.content, memo.tags) {
                if (memo.tags.isNotEmpty()) {
                    TagExtractor.stripTrailingTagOnlyLines(memo.content)
                } else {
                    memo.content
                }
            }
            val ageLabel = remember(memo.createdAt, current.reason, today) {
                formatReviewAgeLabel(
                    createdAtIso = memo.createdAt,
                    reason = current.reason,
                    todayDate = today,
                )
            }
            val isOnThisDay = current.reason == "on_this_day"

            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // 单张聚焦回顾卡片：自然贴合正文高度，不强拉成整屏空心盒
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 148.dp)
                        .toneSurfaceCard(colors = colors, shape = RoundedCornerShape(radii.xl))
                        .padding(horizontal = 20.dp, vertical = 18.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = ageLabel,
                            style = typography.label.copy(fontFeatureSettings = "tnum"),
                            color = if (isOnThisDay) colors.accent else colors.inkMuted,
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = isoToLocalTime(memo.createdAt),
                            style = typography.metaNumber,
                            color = colors.inkMuted,
                        )
                        Spacer(Modifier.weight(1f))
                        Box(
                            modifier = Modifier
                                .heightIn(min = 44.dp)
                                .clip(RoundedCornerShape(radii.sm))
                                .clickable(role = Role.Button, onClickLabel = "查看记录详情") {
                                    onOpenDetail(memo)
                                }
                                .semantics(mergeDescendants = true) {
                                    contentDescription = "查看记录详情"
                                }
                                .padding(horizontal = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "查看详情",
                                style = typography.label,
                                color = colors.inkSecondary,
                            )
                        }
                    }

                    MarkdownContent(
                        markdown = renderedBody,
                        maxBlocks = Int.MAX_VALUE,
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

                // 操作行紧贴卡片下方：安静「不再提示」+ 次级「跳过」+ 单一 Pure Ink 主按钮「标记已读」
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ToneQuietButton(
                        text = "不再提示",
                        onClick = { onMute(memo) },
                        tint = colors.inkMuted,
                    )
                    ToneSecondaryButton(
                        text = "跳过",
                        onClick = { onSkip(memo) },
                        enabled = entries.size > 1,
                        modifier = Modifier.weight(1f),
                    )
                    TonePrimaryButton(
                        text = "标记已读",
                        onClick = { onMarkReviewed(memo) },
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }
}
