package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.flaremo.ui.components.ToneIcon
import dev.flaremo.ui.components.ToneIconKind
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneTouchTarget

/** 48dp 纯图标按钮，强制带无障碍描述与 Role.Button。 */
@Composable
internal fun ToneIconButton(
    icon: ToneIconKind,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tint: Color = ToneTheme.colors.inkSecondary,
    enabled: Boolean = true,
) {
    val colors = ToneTheme.colors
    val shape = RoundedCornerShape(ToneTheme.radii.md)
    Box(
        modifier = modifier
            .toneTouchTarget()
            .clip(shape)
            .clickable(
                enabled = enabled,
                role = Role.Button,
                onClickLabel = contentDescription,
                onClick = onClick,
            )
            .semantics(mergeDescendants = true) { this.contentDescription = contentDescription },
        contentAlignment = Alignment.Center,
    ) {
        ToneIcon(
            kind = icon,
            tint = if (enabled) tint else colors.inkFaint,
            size = 20.dp,
        )
    }
}

/** 9% Pure Ink 单色主按钮（触控高度恒 >= 48dp；compact 模式视觉胶囊更克制）。 */
@Composable
internal fun TonePrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    destructive: Boolean = false,
    compact: Boolean = false,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val shape = RoundedCornerShape(ToneTheme.radii.md)
    val bg = when {
        !enabled -> colors.subtle
        destructive -> colors.danger
        else -> colors.primaryAction
    }
    val fg = when {
        !enabled -> colors.inkFaint
        destructive -> colors.onDanger
        else -> colors.onPrimaryAction
    }
    if (compact) {
        Box(
            modifier = modifier
                .heightIn(min = 48.dp)
                .clickable(
                    enabled = enabled,
                    role = Role.Button,
                    onClickLabel = text,
                    onClick = onClick,
                )
                .semantics(mergeDescendants = true) { contentDescription = text },
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .clip(shape)
                    .background(bg)
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = text,
                    style = typography.button,
                    color = fg,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    } else {
        Box(
            modifier = modifier
                .heightIn(min = 48.dp)
                .clip(shape)
                .background(bg)
                .clickable(
                    enabled = enabled,
                    role = Role.Button,
                    onClickLabel = text,
                    onClick = onClick,
                )
                .semantics(mergeDescendants = true) { contentDescription = text }
                .padding(horizontal = 18.dp, vertical = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = text,
                style = typography.button,
                color = fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** 次级描边按钮（WCAG >= 3:1 `borderControl`，高度 >= 48dp）。 */
@Composable
internal fun ToneSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    tint: Color = ToneTheme.colors.ink,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val shape = RoundedCornerShape(ToneTheme.radii.md)
    Box(
        modifier = modifier
            .heightIn(min = 48.dp)
            .clip(shape)
            .background(colors.surface)
            .border(1.dp, if (enabled) colors.borderControl else colors.border, shape)
            .clickable(
                enabled = enabled,
                role = Role.Button,
                onClickLabel = text,
                onClick = onClick,
            )
            .semantics(mergeDescendants = true) { contentDescription = text }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = typography.button,
            color = if (enabled) tint else colors.inkFaint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** 安静文字按钮（无框，高度 >= 48dp）。 */
@Composable
internal fun ToneQuietButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    tint: Color = ToneTheme.colors.inkSecondary,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val shape = RoundedCornerShape(ToneTheme.radii.md)
    Box(
        modifier = modifier
            .heightIn(min = 48.dp)
            .clip(shape)
            .clickable(
                enabled = enabled,
                role = Role.Button,
                onClickLabel = text,
                onClick = onClick,
            )
            .semantics(mergeDescendants = true) { contentDescription = text }
            .padding(horizontal = 12.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = typography.button,
            color = if (enabled) tint else colors.inkFaint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** 统一二级页顶栏（返回键 >= 48dp + 标题 + 右侧操作槽）。 */
@Composable
internal fun ToneSubScreenHeader(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    backDescription: String = "返回",
    actions: @Composable RowScope.() -> Unit = {},
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Column(modifier = modifier.fillMaxWidth().background(colors.canvas)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToneIconButton(
                icon = ToneIconKind.BACK,
                contentDescription = backDescription,
                onClick = onBack,
                tint = colors.ink,
            )
            Spacer(Modifier.width(4.dp))
            Text(
                text = title,
                style = typography.h2,
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            actions()
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(colors.border),
        )
    }
}

/** 高对比错误提示条：使用 `#16` 生成的 `dangerSoft` + `dangerBorder` + `dangerInk`（暗色 `#FF9592` 达标 AA）。 */
@Composable
internal fun ToneErrorStrip(
    message: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val shape = RoundedCornerShape(ToneTheme.radii.md)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.dangerSoft)
            .border(1.dp, colors.dangerBorder, shape)
            .padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = message,
            style = typography.callout,
            color = colors.dangerInk,
            modifier = Modifier.weight(1f).padding(vertical = 6.dp),
        )
        if (actionLabel != null && onAction != null) {
            ToneQuietButton(
                text = actionLabel,
                onClick = onAction,
                tint = colors.dangerInk,
            )
        }
    }
}

/** 极简空态：一句事实描述 + 一个主动作（可选一个安静次动作）。 */
@Composable
internal fun ToneEmptyState(
    message: String,
    primaryLabel: String,
    onPrimary: () -> Unit,
    modifier: Modifier = Modifier,
    secondaryLabel: String? = null,
    onSecondary: (() -> Unit)? = null,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 32.dp, vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(
            text = message,
            style = typography.callout,
            color = colors.inkMuted,
        )
        Row(
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TonePrimaryButton(text = primaryLabel, onClick = onPrimary)
            if (secondaryLabel != null && onSecondary != null) {
                ToneSecondaryButton(text = secondaryLabel, onClick = onSecondary)
            }
        }
    }
}

/** 不可逆操作确认弹窗（仅用于移除实例、彻底删除、清空回收站、放弃未保存修改）。 */
@Composable
internal fun ToneConfirmDialog(
    title: String,
    message: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    destructive: Boolean = true,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = colors.surface,
        shape = RoundedCornerShape(ToneTheme.radii.xl),
        title = {
            Text(text = title, style = typography.h2, color = colors.ink)
        },
        text = {
            Text(text = message, style = typography.callout, color = colors.inkSecondary)
        },
        confirmButton = {
            ToneQuietButton(
                text = confirmLabel,
                onClick = onConfirm,
                tint = if (destructive) colors.dangerInk else colors.ink,
            )
        },
        dismissButton = {
            ToneQuietButton(
                text = "取消",
                onClick = onDismiss,
                tint = colors.inkMuted,
            )
        },
    )
}
