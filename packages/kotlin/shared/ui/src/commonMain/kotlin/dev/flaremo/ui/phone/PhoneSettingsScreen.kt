package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.isoToLocalDate
import dev.flaremo.core.db.isoToLocalTime
import dev.flaremo.core.sync.SavedInstanceInfo
import dev.flaremo.core.sync.SyncUiState
import dev.flaremo.ui.components.ToneIcon
import dev.flaremo.ui.components.ToneIconKind
import dev.flaremo.ui.theme.AppearanceMode
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneSurfaceCard

/**
 * 设置页：
 * - 实例管理（当前连接状态、多实例切换、移除确认、连接新实例）
 * - 同步状态与手动立即同步
 * - 外观（跟随系统 / 浅色 / 深色）
 * - 归档记录入口
 * - 关于（版本号、引擎与开源许可）
 *
 * 严格遵循 Tone UI：单层分组表面 + 留白分层，零套娃卡片，零废话说明句。
 */
@Composable
internal fun PhoneSettingsScreen(
    syncState: SyncUiState?,
    appearance: AppearanceMode,
    localMemoCount: Int,
    archivedCount: Int,
    trashedCount: Int,
    pendingOutboxCount: Int,
    appVersionName: String,
    onSelectAppearance: (AppearanceMode) -> Unit,
    onOpenConnect: () -> Unit,
    onSyncNow: () -> Unit,
    onSwitchInstance: (String) -> Unit,
    onRemoveInstance: (String) -> Unit,
    onOpenArchive: () -> Unit,
    onOpenTrash: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii
    var pendingRemove by remember { mutableStateOf<SavedInstanceInfo?>(null) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "设置",
                style = typography.h1,
                color = colors.ink,
            )
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            // 1. 实例与同步
            SettingsSection(title = "实例与同步") {
                if (syncState?.connected == true) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (syncState.lastError != null) colors.danger else colors.successEmphasis,
                                    ),
                            )
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = syncState.baseUrl
                                        ?.removePrefix("https://")
                                        ?.removePrefix("http://")
                                        .orEmpty(),
                                    style = typography.cardTitle,
                                    color = colors.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                val metaParts = buildList {
                                    if (!syncState.accountLabel.isNullOrBlank()) add(syncState.accountLabel)
                                    add(if (syncState.authMode == "pat") "访问令牌" else "设备配对")
                                    syncState.instanceInfo?.version?.takeIf { it.isNotBlank() }?.let { add("v$it") }
                                }
                                Text(
                                    text = metaParts.joinToString(" · "),
                                    style = typography.metaNumber,
                                    color = colors.inkMuted,
                                )
                            }
                        }

                        // 同步统计（tabular-nums）
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            SyncStatInline(label = "本地记录", value = "$localMemoCount")
                            SyncStatInline(label = "待同步", value = "$pendingOutboxCount")
                            val lastPull = syncState.lastPullAtIso?.let {
                                "${isoToLocalDate(it).drop(5)} ${isoToLocalTime(it)}"
                            } ?: "尚未同步"
                            SyncStatInline(label = "最近同步", value = lastPull)
                        }

                        val error = syncState.lastError
                        if (error != null) {
                            ToneErrorStrip(
                                message = error,
                                actionLabel = "重试",
                                onAction = onSyncNow,
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            TonePrimaryButton(
                                text = if (syncState.syncing) "同步中…" else "立即同步",
                                enabled = !syncState.syncing,
                                onClick = onSyncNow,
                                modifier = Modifier.weight(1f),
                            )
                            ToneSecondaryButton(
                                text = "添加实例",
                                onClick = onOpenConnect,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                } else {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(colors.inkFaint),
                            )
                            Spacer(Modifier.width(10.dp))
                            Text(
                                text = "本地离线模式 · $localMemoCount 条记录",
                                style = typography.callout.copy(fontFeatureSettings = "tnum"),
                                color = colors.ink,
                            )
                        }
                        TonePrimaryButton(
                            text = "连接实例",
                            onClick = onOpenConnect,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                // 已保存实例列表（支持多实例切换与安全移除）
                val savedInstances = syncState?.instances.orEmpty()
                if (savedInstances.isNotEmpty()) {
                    SettingsDivider()
                    for ((index, instance) in savedInstances.withIndex()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 56.dp)
                                .clickable(
                                    enabled = !instance.active,
                                    role = Role.Button,
                                    onClickLabel = "切换至 ${instance.displayHost}",
                                ) { onSwitchInstance(instance.baseUrl) }
                                .padding(start = 16.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = instance.displayHost,
                                    style = typography.callout,
                                    color = colors.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                val instanceSubtitle = if (instance.active) {
                                    "当前使用"
                                } else {
                                    if (instance.authMode == "pat") "访问令牌" else "设备配对"
                                }
                                Text(
                                    text = instanceSubtitle,
                                    style = typography.caption,
                                    color = if (instance.active) colors.accent else colors.inkMuted,
                                )
                            }
                            if (instance.active) {
                                ToneIcon(
                                    kind = ToneIconKind.CHECK,
                                    tint = colors.accent,
                                    size = 18.dp,
                                )
                                Spacer(Modifier.width(4.dp))
                            }
                            ToneQuietButton(
                                text = "移除",
                                onClick = { pendingRemove = instance },
                                tint = colors.dangerInk,
                            )
                        }
                        if (index < savedInstances.lastIndex) {
                            SettingsDivider(insetStart = 16.dp)
                        }
                    }
                }
            }

            // 2. 外观（直接平铺在画布上的无外框三态分段器，避免双描边与卡片套娃，P0-04）
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "外观",
                    style = typography.label,
                    color = colors.inkMuted,
                    modifier = Modifier.padding(start = 4.dp),
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(radii.md))
                        .background(colors.subtle)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    for (mode in AppearanceMode.entries) {
                        val selected = appearance == mode
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 44.dp)
                                .clip(RoundedCornerShape(radii.sm))
                                .then(
                                    if (selected) {
                                        Modifier
                                            .background(colors.elevated)
                                            .border(1.dp, colors.border, RoundedCornerShape(radii.sm))
                                    } else {
                                        Modifier
                                    },
                                )
                                .clickable(
                                    role = Role.RadioButton,
                                    onClickLabel = mode.label,
                                ) { onSelectAppearance(mode) }
                                .semantics(mergeDescendants = true) {
                                    contentDescription = "外观模式：${mode.label}"
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = mode.label,
                                style = typography.button,
                                color = if (selected) colors.ink else colors.inkMuted,
                            )
                        }
                    }
                }
            }

            // 3. 记录库（已归档 + 回收站，带右侧导航箭头指示器）
            SettingsSection(title = "记录库") {
                SettingsNavRow(
                    label = "已归档",
                    count = archivedCount,
                    onClickLabel = "查看已归档记录",
                    onClick = onOpenArchive,
                )
                SettingsDivider(insetStart = 16.dp)
                SettingsNavRow(
                    label = "回收站",
                    count = trashedCount,
                    onClickLabel = "查看回收站",
                    onClick = onOpenTrash,
                )
            }

            // 4. 关于（极简，去除存储架构/协议等面向开发者的冗余文案）
            SettingsSection(title = "关于") {
                SettingsInfoRow(label = "版本", value = "v$appVersionName")
            }

            Spacer(Modifier.height(16.dp))
        }
    }

    val targetToRemove = pendingRemove
    if (targetToRemove != null) {
        ToneConfirmDialog(
            title = "移除实例 ${targetToRemove.displayHost}？",
            message = "将清除本机保存的登录凭据，本地已缓存记录不会被删除。之后可随时重新配对。",
            confirmLabel = "移除实例",
            onConfirm = {
                pendingRemove = null
                onRemoveInstance(targetToRemove.baseUrl)
            },
            onDismiss = { pendingRemove = null },
            destructive = true,
        )
    }
}

@Composable
private fun SettingsSection(
    title: String,
    content: @Composable () -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = title,
            style = typography.label,
            color = colors.inkMuted,
            modifier = Modifier.padding(start = 4.dp),
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .toneSurfaceCard(colors = colors, shape = RoundedCornerShape(ToneTheme.radii.lg)),
        ) {
            content()
        }
    }
}

@Composable
private fun SettingsNavRow(
    label: String,
    count: Int,
    onClickLabel: String,
    onClick: () -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clickable(role = Role.Button, onClickLabel = onClickLabel, onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = "$label，$count 条"
            }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = typography.callout,
            color = colors.ink,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = "$count",
            style = typography.metaNumber,
            color = colors.inkMuted,
        )
        Spacer(Modifier.width(6.dp))
        ToneIcon(
            kind = ToneIconKind.CHEVRON_RIGHT,
            tint = colors.inkFaint,
            size = 16.dp,
        )
    }
}

@Composable
private fun SettingsInfoRow(label: String, value: String) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = typography.callout,
            color = colors.ink,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            style = typography.metaNumber,
            color = colors.inkMuted,
        )
    }
}

@Composable
private fun SyncStatInline(label: String, value: String) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(text = value, style = typography.metaNumber.copy(color = colors.ink), color = colors.ink)
        Text(text = label, style = typography.caption, color = colors.inkMuted)
    }
}

@Composable
private fun SettingsDivider(insetStart: androidx.compose.ui.unit.Dp = 0.dp) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = insetStart)
            .height(1.dp)
            .background(ToneTheme.colors.border),
    )
}
