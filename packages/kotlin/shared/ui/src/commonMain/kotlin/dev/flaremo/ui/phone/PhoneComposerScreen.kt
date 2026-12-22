package dev.flaremo.ui.phone

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import dev.flaremo.core.model.TagExtractor
import dev.flaremo.core.model.TagSummary
import dev.flaremo.ui.PlatformBackHandler
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneControlField

/**
 * 全屏速记与编辑页：
 * - 正文 >= 16sp，完整 `imePadding()` 避让键盘
 * - 输入 `#` 实时触发标签自动补全条（紧贴底部工具条上方，零跳动、零卡片套娃）
 * - 支持显式标签输入、已有标签一键切换，以及正文中 `#标签` 实时识别
 * - 底部提供 Markdown 快捷语法工具条（全部 >= 48dp 触控热区，光标位精准插入）
 * - 有未保存改动退出时弹出确认框，无改动直接返回
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PhoneComposerScreen(
    isEditing: Boolean,
    initialContent: String,
    initialTags: List<String>,
    existingTags: List<TagSummary>,
    onSave: (content: String, tags: List<String>) -> Unit,
    onCancel: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii
    val haptic = LocalHapticFeedback.current

    var contentField by rememberSaveable(initialContent, stateSaver = TextFieldValue.Saver) {
        mutableStateOf(
            TextFieldValue(
                text = initialContent,
                selection = TextRange(initialContent.length),
            ),
        )
    }
    var selectedTags by rememberSaveable(initialTags) { mutableStateOf(initialTags.distinct()) }
    var newTagInput by rememberSaveable { mutableStateOf("") }
    var showTagField by rememberSaveable { mutableStateOf(false) }
    var confirmDiscard by remember { mutableStateOf(false) }

    val content = contentField.text
    val inlineTags = remember(content) { TagExtractor.extract(content) }
    val allTags = remember(selectedTags, inlineTags) {
        (selectedTags + inlineTags).distinct()
    }
    val activeTagMatch = remember(contentField) {
        if (contentField.selection.collapsed) {
            TagExtractor.activeTagQuery(contentField.text, contentField.selection.start)
        } else {
            null
        }
    }
    val autocompleteTags = remember(activeTagMatch, existingTags) {
        val match = activeTagMatch ?: return@remember emptyList()
        val prefix = match.prefix
        val matching = if (prefix.isEmpty()) {
            existingTags
        } else {
            existingTags.filter { it.name.contains(prefix, ignoreCase = true) }
        }
        matching
            .sortedWith(
                compareByDescending<TagSummary> { it.name.startsWith(prefix, ignoreCase = true) }
                    .thenByDescending { it.count }
                    .thenBy { it.name },
            )
            .take(8)
    }

    val hasChanges = content != initialContent || selectedTags != initialTags.distinct()
    val canSave = content.isNotBlank()

    fun attemptClose() {
        if (hasChanges) {
            confirmDiscard = true
        } else {
            onCancel()
        }
    }

    fun insertAtCursor(snippet: String, ensureLineBreak: Boolean = false) {
        val selStart = contentField.selection.start.coerceIn(0, content.length)
        val selEnd = contentField.selection.end.coerceIn(selStart, content.length)
        val before = content.substring(0, selStart)
        val after = content.substring(selEnd)
        val prefix = if (ensureLineBreak && before.isNotEmpty() && !before.endsWith("\n")) "\n" else ""
        val inserted = "$prefix$snippet"
        val nextText = before + inserted + after
        val nextCursor = before.length + inserted.length
        contentField = TextFieldValue(text = nextText, selection = TextRange(nextCursor))
    }

    fun commitTagInput() {
        val cleaned = TagExtractor.sanitizeTag(newTagInput)
        if (cleaned != null && cleaned !in selectedTags) {
            selectedTags = selectedTags + cleaned
        }
        newTagInput = ""
        showTagField = false
    }

    PlatformBackHandler(enabled = true) { attemptClose() }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .imePadding(),
    ) {
        // 顶栏：取消 + 严格居中标题 + 9% Pure Ink 紧凑「保存记录」
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(horizontal = 8.dp, vertical = 4.dp),
        ) {
            ToneQuietButton(
                text = "取消",
                onClick = { attemptClose() },
                tint = colors.inkSecondary,
                modifier = Modifier.align(Alignment.CenterStart),
            )
            Text(
                text = if (isEditing) "编辑记录" else "新建记录",
                style = typography.h2,
                color = colors.ink,
                modifier = Modifier.align(Alignment.Center),
            )
            TonePrimaryButton(
                text = "保存记录",
                enabled = canSave,
                compact = true,
                onClick = {
                    val pendingTag = TagExtractor.sanitizeTag(newTagInput)
                    val finalTags = if (pendingTag != null) {
                        (selectedTags + pendingTag).distinct()
                    } else {
                        selectedTags
                    }
                    onSave(content.trim(), finalTags)
                },
                modifier = Modifier.align(Alignment.CenterEnd),
            )
        }
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(colors.border))

        // 主编辑区（可滚动，全屏专注写作，标签与实时补全条锚定在底部工具条上方避免视觉悬空）
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 240.dp),
            ) {
                if (content.isEmpty()) {
                    Text(
                        text = "写下想法，支持 Markdown 与 #标签…",
                        style = typography.input,
                        color = colors.inkFaint,
                    )
                }
                BasicTextField(
                    value = contentField,
                    onValueChange = { contentField = it },
                    textStyle = typography.input.copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.ink),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 240.dp),
                )
            }
        }

        // 锚定在底部工具条上方的标签托盘（# 实时补全 / 已选标签 / 输入框 / 常用标签速选）
        val candidateTags = remember(existingTags, allTags) {
            existingTags.map { it.name }.filterNot { it in allTags }.take(10)
        }
        val activeMatch = activeTagMatch
        val showAutocomplete = activeMatch != null && autocompleteTags.isNotEmpty()
        if (showAutocomplete || allTags.isNotEmpty() || showTagField || candidateTags.isNotEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.canvas)
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (showAutocomplete) {
                    // `#` 实时标签自动补全条（原位替换常用标签行，零跳动）
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(vertical = 2.dp),
                    ) {
                        items(
                            items = autocompleteTags,
                            key = { "auto-${it.name}" },
                            contentType = { "auto-tag" },
                        ) { suggestion ->
                            Box(
                                modifier = Modifier
                                    .heightIn(min = 44.dp)
                                    .clip(RoundedCornerShape(radii.pill))
                                    .background(colors.surface)
                                    .border(1.dp, colors.borderControl, RoundedCornerShape(radii.pill))
                                    .clickable(
                                        role = Role.Button,
                                        onClickLabel = "补全标签 ${suggestion.name}",
                                    ) {
                                        val (nextText, nextCursor) = TagExtractor.replaceActiveTag(
                                            text = contentField.text,
                                            match = activeMatch,
                                            tag = suggestion.name,
                                        )
                                        contentField = TextFieldValue(
                                            text = nextText,
                                            selection = TextRange(nextCursor),
                                        )
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                    .semantics(mergeDescendants = true) {
                                        contentDescription = "补全标签 ${suggestion.name}"
                                    }
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "#${suggestion.name}",
                                    style = typography.label,
                                    color = colors.ink,
                                )
                            }
                        }
                    }
                } else {
                    if (allTags.isNotEmpty()) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            for (tag in allTags) {
                                val removable = tag in selectedTags
                                if (removable) {
                                    Box(
                                        modifier = Modifier
                                            .heightIn(min = 44.dp)
                                            .clip(RoundedCornerShape(radii.sm))
                                            .clickable(
                                                role = Role.Button,
                                                onClickLabel = "移出标签 $tag",
                                            ) {
                                                selectedTags = selectedTags.filterNot { it == tag }
                                            }
                                            .semantics(mergeDescendants = true) {
                                                contentDescription = "移出标签 $tag"
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = "#$tag ×",
                                            style = typography.caption,
                                            color = colors.inkSecondary,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(radii.sm))
                                                .background(colors.subtle)
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                        )
                                    }
                                } else {
                                    Box(
                                        modifier = Modifier.heightIn(min = 44.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = "#$tag",
                                            style = typography.caption,
                                            color = colors.inkSecondary,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(radii.sm))
                                                .background(colors.subtle)
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (showTagField) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 48.dp)
                                    .toneControlField(colors = colors, focused = true)
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                if (newTagInput.isEmpty()) {
                                    Text(
                                        text = "输入标签名（如 产品 或 读书/笔记）",
                                        style = typography.input,
                                        color = colors.inkFaint,
                                    )
                                }
                                BasicTextField(
                                    value = newTagInput,
                                    onValueChange = { newTagInput = it },
                                    singleLine = true,
                                    textStyle = typography.input.copy(color = colors.ink),
                                    cursorBrush = SolidColor(colors.ink),
                                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                                    keyboardActions = KeyboardActions(onDone = { commitTagInput() }),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            ToneSecondaryButton(
                                text = "添加",
                                enabled = TagExtractor.sanitizeTag(newTagInput) != null,
                                onClick = { commitTagInput() },
                            )
                        }
                    }

                    if (candidateTags.isNotEmpty()) {
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            contentPadding = PaddingValues(vertical = 2.dp),
                        ) {
                            items(
                                items = candidateTags,
                                key = { "pick-$it" },
                                contentType = { "pick-tag" },
                            ) { tag ->
                                Box(
                                    modifier = Modifier
                                        .heightIn(min = 44.dp)
                                        .clip(RoundedCornerShape(radii.pill))
                                        .background(colors.subtle)
                                        .clickable(role = Role.Button, onClickLabel = "添加标签 $tag") {
                                            selectedTags = (selectedTags + tag).distinct()
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        }
                                        .semantics(mergeDescendants = true) {
                                            contentDescription = "添加标签 $tag"
                                        }
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = "+ #$tag",
                                        style = typography.caption,
                                        color = colors.inkMuted,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // 底部 Markdown 快捷工具条（全员 >= 48dp 触控热区）
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(colors.border))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.surface)
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToolbarChip(label = "# 标签") { showTagField = !showTagField }
            ToolbarChip(label = "待办") { insertAtCursor("- [ ] ", ensureLineBreak = true) }
            ToolbarChip(label = "标题") { insertAtCursor("## ", ensureLineBreak = true) }
            ToolbarChip(label = "加粗") { insertAtCursor("**文字**") }
            ToolbarChip(label = "代码") { insertAtCursor("`code`") }
            Spacer(Modifier.weight(1f))
            if (content.isNotEmpty()) {
                Text(
                    text = "${content.length} 字",
                    style = typography.metaNumber,
                    color = colors.inkFaint,
                    modifier = Modifier.padding(end = 8.dp),
                )
            }
        }
    }

    if (confirmDiscard) {
        ToneConfirmDialog(
            title = "放弃未保存的修改？",
            message = "当前编辑尚未保存，返回后修改将不会保留。",
            confirmLabel = "放弃修改",
            onConfirm = {
                confirmDiscard = false
                onCancel()
            },
            onDismiss = { confirmDiscard = false },
            destructive = true,
        )
    }
}

@Composable
private fun ToolbarChip(
    label: String,
    onClick: () -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    Box(
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(ToneTheme.radii.md))
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = label }
            .padding(horizontal = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = typography.label,
            color = colors.inkSecondary,
        )
    }
}
