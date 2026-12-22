package dev.flaremo.ui.phone

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.flaremo.core.sync.PairingPrompt
import dev.flaremo.core.sync.SyncUiState
import dev.flaremo.ui.PlatformBackHandler
import dev.flaremo.ui.theme.ToneTheme
import dev.flaremo.ui.theme.toneControlField

/**
 * 连接自托管实例页：
 * - 主路径：实例地址 + RFC 8628 设备配对码（单一 Pure Ink 主按钮「获取配对码」）
 * - 渐进披露（P0-03）：折叠展开「使用访问令牌 (PAT) 连接」，兼容无浏览器/自动化场景
 */
@Composable
internal fun PhoneConnectScreen(
    syncState: SyncUiState?,
    pairing: PairingPrompt?,
    onStartPairing: (baseUrl: String) -> Unit,
    onCancelPairing: () -> Unit,
    onConnectWithPat: (baseUrl: String, token: String) -> Unit,
    onOpenVerificationUrl: (String) -> Unit,
    onCopyCode: (String) -> Unit,
    onClearError: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography
    val radii = ToneTheme.radii
    val focusManager = LocalFocusManager.current

    var baseUrl by rememberSaveable { mutableStateOf(syncState?.baseUrl.orEmpty()) }
    var urlFocused by remember { mutableStateOf(false) }
    var showPatSection by rememberSaveable { mutableStateOf(false) }
    var patToken by remember { mutableStateOf("") }
    var patFocused by remember { mutableStateOf(false) }
    var maskToken by rememberSaveable { mutableStateOf(true) }
    val connecting = syncState?.connecting == true

    PlatformBackHandler(enabled = true) {
        if (pairing != null) onCancelPairing()
        onBack()
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .imePadding(),
    ) {
        ToneSubScreenHeader(
            title = "连接实例",
            onBack = {
                if (pairing != null) onCancelPairing()
                onBack()
            },
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            if (pairing != null) {
                // 配对进行态：直接平铺在画布上（零外卡套内盒），仅保留单层配对码容器
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Text(
                        text = "在浏览器输入配对码完成授权",
                        style = typography.callout,
                        color = colors.inkSecondary,
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(radii.lg))
                            .background(colors.subtle)
                            .padding(vertical = 22.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = pairing.userCode,
                            style = typography.pairingCode,
                            color = colors.ink,
                        )
                    }
                    Text(
                        text = pairing.verificationUri,
                        style = typography.mono,
                        color = colors.inkMuted,
                    )
                    TonePrimaryButton(
                        text = "打开浏览器授权",
                        onClick = {
                            onOpenVerificationUrl(pairing.verificationUriComplete ?: pairing.verificationUri)
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        ToneSecondaryButton(
                            text = "复制配对码",
                            onClick = { onCopyCode(pairing.userCode) },
                            modifier = Modifier.weight(1f),
                        )
                        ToneQuietButton(
                            text = "取消配对",
                            onClick = onCancelPairing,
                            tint = colors.inkMuted,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            } else {
                // 实例地址输入
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "实例地址",
                        style = typography.label,
                        color = colors.inkSecondary,
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 50.dp)
                            .toneControlField(colors = colors, focused = urlFocused)
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (baseUrl.isEmpty()) {
                            Text(
                                text = "https://flaremo.example.com",
                                style = typography.input,
                                color = colors.inkFaint,
                            )
                        }
                        BasicTextField(
                            value = baseUrl,
                            onValueChange = {
                                baseUrl = it
                                if (syncState?.lastError != null) onClearError()
                            },
                            singleLine = true,
                            textStyle = typography.input.copy(color = colors.ink),
                            cursorBrush = SolidColor(colors.ink),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                            modifier = Modifier
                                .fillMaxWidth()
                                .onFocusChanged { urlFocused = it.isFocused },
                        )
                    }
                }

                // 主操作：仅在非 PAT 展开态作为主按钮突出，遵循单一焦点
                if (!showPatSection) {
                    TonePrimaryButton(
                        text = if (connecting) "正在申请配对码…" else "获取配对码",
                        enabled = baseUrl.isNotBlank() && !connecting,
                        onClick = {
                            focusManager.clearFocus()
                            onStartPairing(baseUrl)
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                // 渐进披露：PAT 直连兼容
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(1.dp)
                        .background(colors.border),
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clip(RoundedCornerShape(radii.md))
                        .clickable(
                            role = Role.Button,
                            onClickLabel = "切换访问令牌连接方式",
                        ) {
                            showPatSection = !showPatSection
                            if (syncState?.lastError != null) onClearError()
                        }
                        .semantics(mergeDescendants = true) {
                            contentDescription = if (showPatSection) {
                                "改用浏览器配对码连接"
                            } else {
                                "使用访问令牌 (PAT) 连接"
                            }
                        }
                        .padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = if (showPatSection) "改用浏览器配对码连接" else "使用访问令牌 (PAT) 连接",
                        style = typography.button,
                        color = colors.inkSecondary,
                    )
                }

                if (showPatSection) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "个人访问令牌",
                                    style = typography.label,
                                    color = colors.inkSecondary,
                                    modifier = Modifier.weight(1f),
                                )
                                Box(
                                    modifier = Modifier
                                        .heightIn(min = 44.dp)
                                        .clip(RoundedCornerShape(radii.sm))
                                        .clickable(
                                            role = Role.Button,
                                            onClickLabel = if (maskToken) "显示令牌" else "隐藏令牌",
                                        ) { maskToken = !maskToken }
                                        .semantics(mergeDescendants = true) {
                                            contentDescription = if (maskToken) "显示令牌" else "隐藏令牌"
                                        }
                                        .padding(horizontal = 10.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = if (maskToken) "显示" else "隐藏",
                                        style = typography.label,
                                        color = colors.inkMuted,
                                    )
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 50.dp)
                                    .toneControlField(colors = colors, focused = patFocused)
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                if (patToken.isEmpty()) {
                                    Text(
                                        text = "memos_pat_…",
                                        style = typography.input,
                                        color = colors.inkFaint,
                                    )
                                }
                                BasicTextField(
                                    value = patToken,
                                    onValueChange = {
                                        patToken = it
                                        if (syncState?.lastError != null) onClearError()
                                    },
                                    singleLine = true,
                                    textStyle = typography.input.copy(color = colors.ink),
                                    cursorBrush = SolidColor(colors.ink),
                                    visualTransformation = if (maskToken) {
                                        PasswordVisualTransformation()
                                    } else {
                                        VisualTransformation.None
                                    },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .onFocusChanged { patFocused = it.isFocused },
                                )
                            }
                        }

                        TonePrimaryButton(
                            text = if (connecting) "正在验证令牌…" else "验证并连接",
                            enabled = baseUrl.isNotBlank() && patToken.isNotBlank() && !connecting,
                            onClick = {
                                focusManager.clearFocus()
                                onConnectWithPat(baseUrl, patToken)
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            val error = syncState?.lastError
            if (error != null) {
                ToneErrorStrip(
                    message = error,
                    actionLabel = "关闭",
                    onAction = onClearError,
                )
            }
        }
    }
}
