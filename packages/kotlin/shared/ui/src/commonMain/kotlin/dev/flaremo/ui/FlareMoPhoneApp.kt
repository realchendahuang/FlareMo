package dev.flaremo.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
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
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.flaremo.core.db.MemoRepository
import dev.flaremo.core.db.localDateToday
import dev.flaremo.core.db.localTimezoneOffsetMinutes
import dev.flaremo.core.model.MarkdownParser
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.sync.SyncController
import dev.flaremo.ui.components.ToneIcon
import dev.flaremo.ui.components.ToneIconKind
import dev.flaremo.ui.phone.PhoneArchiveScreen
import dev.flaremo.ui.phone.PhoneComposerScreen
import dev.flaremo.ui.phone.PhoneConnectScreen
import dev.flaremo.ui.phone.PhoneDetailScreen
import dev.flaremo.ui.phone.PhoneReviewScreen
import dev.flaremo.ui.phone.PhoneSearchScreen
import dev.flaremo.ui.phone.PhoneSettingsScreen
import dev.flaremo.ui.phone.PhoneTimelineScreen
import dev.flaremo.ui.phone.PhoneTrashScreen
import dev.flaremo.ui.theme.AppearanceMode
import dev.flaremo.ui.theme.FlareMoTheme
import dev.flaremo.ui.theme.ToneTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class PhoneTab(
    val label: String,
    val icon: ToneIconKind,
) {
    TIMELINE("记录", ToneIconKind.TIMELINE),
    REVIEW("回顾", ToneIconKind.REVIEW),
    SETTINGS("设置", ToneIconKind.SETTINGS),
}

private sealed interface PhoneOverlay {
    data class Composer(
        val editingMemoId: String? = null,
        val initialContent: String = "",
        val initialTags: List<String> = emptyList(),
    ) : PhoneOverlay

    data class Detail(val memoId: String) : PhoneOverlay
    data class Search(val initialQuery: String = "") : PhoneOverlay
    data object Connect : PhoneOverlay
    data object Archive : PhoneOverlay
    data object Trash : PhoneOverlay
}

/**
 * 移动端根视图（Android）。
 *
 * 完整覆盖核心 5 屏与连接/详情/回收站：
 * - 底部三栏导航：记录（时间线 + 吸底速记）/ 回顾 / 设置
 * - 单一搜索入口（顶栏搜索按钮 → 独立搜索页）
 * - 详情页（含评论读写）、全屏编辑器、连接实例页、归档页、回收站页通过干净返回栈切换并支持系统返回键
 * - 删除、归档与回顾操作全部通过高对比非阻塞 Snackbar 提供撤销
 */
@Composable
fun FlareMoPhoneApp(
    repository: MemoRepository,
    sync: SyncController? = null,
    initialAppearance: AppearanceMode? = null,
    onAppearanceChanged: (AppearanceMode) -> Unit = {},
    initialSharedText: String? = null,
    onSharedTextConsumed: () -> Unit = {},
    appVersionName: String = "0.33.0",
    onDarkThemeChanged: (Boolean) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    var appearance by remember {
        mutableStateOf(
            initialAppearance ?: AppearanceMode.fromWire(repository.getSetting(AppearanceMode.SETTING_KEY)),
        )
    }
    val darkTheme = ToneTheme.resolveDark(appearance)
    LaunchedEffect(darkTheme) {
        onDarkThemeChanged(darkTheme)
    }

    FlareMoTheme(darkTheme = darkTheme) {
        val colors = ToneTheme.colors
        val scope = rememberCoroutineScope()
        val platformActions = rememberPlatformActions()
        val haptic = LocalHapticFeedback.current
        val snackbarHostState = remember { SnackbarHostState() }

        var activeTab by remember { mutableStateOf(PhoneTab.TIMELINE) }
        var backStack by remember { mutableStateOf<List<PhoneOverlay>>(emptyList()) }
        var draft by remember { mutableStateOf("") }
        var selectedTag by remember { mutableStateOf<String?>(null) }
        var dataRevision by remember { mutableIntStateOf(0) }
        var isRefreshing by remember { mutableStateOf(false) }
        var skippedReviewIds by remember { mutableStateOf<List<String>>(emptyList()) }
        var onlineReviewDeck by remember { mutableStateOf<List<ReviewEntry>?>(null) }
        var loadingOnlineReview by remember { mutableStateOf(false) }

        val syncState = sync?.state?.collectAsState()?.value
        val pairingState = sync?.pairing?.collectAsState()?.value

        // 响应从其他应用分享进来的文本（ACTION_SEND）
        LaunchedEffect(initialSharedText) {
            val shared = initialSharedText?.trim()
            if (!shared.isNullOrEmpty()) {
                backStack = listOf(PhoneOverlay.Composer(initialContent = shared))
                onSharedTextConsumed()
            }
        }

        // 同步完成或切换实例后刷新本地视图
        LaunchedEffect(
            syncState?.lastSyncAtEpochMillis,
            syncState?.memoCount,
            syncState?.workspaceRevision,
        ) {
            dataRevision += 1
            if (isRefreshing && syncState?.syncing == false) {
                isRefreshing = false
            }
        }

        val todayDate = localDateToday()

        // 在线模式进入「回顾」优先请求服务端 `/api/app/review/today`，离线或出错回退本地回顾算法
        LaunchedEffect(
            activeTab,
            syncState?.connected,
            syncState?.baseUrl,
            syncState?.workspaceRevision,
            todayDate,
        ) {
            if (activeTab == PhoneTab.REVIEW && sync != null && syncState?.connected == true) {
                loadingOnlineReview = true
                onlineReviewDeck = sync.fetchOnlineReviewDeck(
                    date = todayDate,
                    tzOffsetMinutes = localTimezoneOffsetMinutes(),
                )
                loadingOnlineReview = false
            } else if (syncState?.connected != true) {
                onlineReviewDeck = null
                loadingOnlineReview = false
            }
        }

        val allTimelineMemos = remember(dataRevision, selectedTag) {
            if (selectedTag != null) {
                repository.search(query = "in:timeline", tag = selectedTag, limit = 300)
            } else {
                repository.list(limit = 300)
            }
        }
        val archivedMemos = remember(dataRevision) { repository.listArchived(limit = 300) }
        val trashedMemos = remember(dataRevision) { repository.listTrashed(limit = 300) }
        val tags = remember(dataRevision) { repository.listTags() }
        val totalMemoCount = remember(dataRevision) { repository.count() }
        val pendingOutboxCount = remember(dataRevision) { repository.pendingSyncCount() }
        val reviewedTodayCount = remember(dataRevision, todayDate, onlineReviewDeck) {
            val onlineReviewed = onlineReviewDeck?.count { it.reviewed } ?: 0
            maxOf(repository.reviewedCountToday(todayDate), onlineReviewed)
        }
        val reviewEntries = remember(dataRevision, todayDate, skippedReviewIds, onlineReviewDeck) {
            val base = onlineReviewDeck?.filterNot { it.reviewed }
                ?: repository.reviewDeck(todayDate = todayDate, limit = 7)
            val skippedSet = skippedReviewIds.toSet()
            val front = base.filterNot { it.memo.id in skippedSet }
            val tail = skippedReviewIds.mapNotNull { id -> base.firstOrNull { it.memo.id == id } }
            front + tail
        }

        fun bumpData() {
            dataRevision += 1
            sync?.refreshLocalStats()
        }

        fun pushOverlay(overlay: PhoneOverlay) {
            backStack = backStack + overlay
        }

        fun popOverlay() {
            if (backStack.isNotEmpty()) {
                backStack = backStack.dropLast(1)
            }
        }

        fun showMessage(message: String, actionLabel: String? = null, onAction: (() -> Unit)? = null) {
            scope.launch {
                snackbarHostState.currentSnackbarData?.dismiss()
                val result = snackbarHostState.showSnackbar(
                    message = message,
                    actionLabel = actionLabel,
                    duration = if (actionLabel != null) SnackbarDuration.Long else SnackbarDuration.Short,
                )
                if (result == SnackbarResult.ActionPerformed) {
                    onAction?.invoke()
                }
            }
        }

        fun deleteWithUndo(memo: Memo, popDetailIfNeeded: Boolean = false) {
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            repository.delete(memo.id)
            bumpData()
            if (popDetailIfNeeded) popOverlay()
            showMessage(
                message = "已移入回收站",
                actionLabel = "撤销",
                onAction = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    repository.restore(memo.id)
                    bumpData()
                },
            )
        }

        fun toggleArchiveWithUndo(memo: Memo, popDetailIfNeeded: Boolean = false) {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            val targetArchive = !memo.isArchived
            repository.setArchived(memo.id, targetArchive)
            bumpData()
            if (popDetailIfNeeded) popOverlay()
            showMessage(
                message = if (targetArchive) "已归档记录" else "已恢复到时间线",
                actionLabel = "撤销",
                onAction = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    repository.setArchived(memo.id, !targetArchive)
                    bumpData()
                },
            )
        }

        fun copyMemo(memo: Memo) {
            platformActions.copyText(memo.content)
            showMessage("已复制记录内容")
        }

        val currentOverlay = backStack.lastOrNull()
        val imeVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0

        // 非首页 Tab 时按系统返回键回到「记录」Tab
        PlatformBackHandler(enabled = currentOverlay == null && activeTab != PhoneTab.TIMELINE) {
            activeTab = PhoneTab.TIMELINE
        }

        Box(
            modifier = modifier
                .fillMaxSize()
                .background(colors.canvas)
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            when (currentOverlay) {
                is PhoneOverlay.Composer -> {
                    PhoneComposerScreen(
                        isEditing = currentOverlay.editingMemoId != null,
                        initialContent = currentOverlay.initialContent,
                        initialTags = currentOverlay.initialTags,
                        existingTags = tags,
                        onSave = { savedContent, savedTags ->
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            val editId = currentOverlay.editingMemoId
                            if (editId != null) {
                                repository.update(editId, savedContent, savedTags)
                                showMessage("已保存修改")
                            } else {
                                repository.create(savedContent, savedTags)
                                draft = ""
                                showMessage("已保存记录")
                            }
                            bumpData()
                            popOverlay()
                        },
                        onCancel = { popOverlay() },
                    )
                }

                is PhoneOverlay.Detail -> {
                    val memo = remember(currentOverlay.memoId, dataRevision) {
                        repository.getById(currentOverlay.memoId)
                    }
                    val comments = remember(currentOverlay.memoId, dataRevision) {
                        repository.listComments(currentOverlay.memoId)
                    }
                    if (memo == null) {
                        LaunchedEffect(currentOverlay.memoId) { popOverlay() }
                    } else {
                        PhoneDetailScreen(
                            memo = memo,
                            comments = comments,
                            onAddComment = { commentText ->
                                if (repository.addComment(memo.id, commentText) != null) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    bumpData()
                                }
                            },
                            onBack = { popOverlay() },
                            onEdit = {
                                pushOverlay(
                                    PhoneOverlay.Composer(
                                        editingMemoId = memo.id,
                                        initialContent = memo.content,
                                        initialTags = memo.tags,
                                    ),
                                )
                            },
                            onTogglePin = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                repository.setPinned(memo.id, !memo.pinned)
                                bumpData()
                            },
                            onToggleArchive = {
                                toggleArchiveWithUndo(memo, popDetailIfNeeded = true)
                            },
                            onCopy = { copyMemo(memo) },
                            onDelete = { deleteWithUndo(memo, popDetailIfNeeded = true) },
                            onTagClick = { clickedTag ->
                                pushOverlay(PhoneOverlay.Search(initialQuery = "#$clickedTag"))
                            },
                            onToggleTask = { lineIndex ->
                                val toggled = MarkdownParser.toggleTaskAtLine(memo.content, lineIndex)
                                if (toggled != memo.content) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    repository.update(memo.id, toggled, memo.tags)
                                    bumpData()
                                }
                            },
                        )
                    }
                }

                is PhoneOverlay.Search -> {
                    PhoneSearchScreen(
                        initialQuery = currentOverlay.initialQuery,
                        tags = tags,
                        onSearch = { q -> repository.search(query = q, limit = 200) },
                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                        onTogglePin = { memo ->
                            repository.setPinned(memo.id, !memo.pinned)
                            bumpData()
                        },
                        onToggleArchive = { memo -> toggleArchiveWithUndo(memo) },
                        onCopy = { memo -> copyMemo(memo) },
                        onDelete = { memo -> deleteWithUndo(memo) },
                        onBack = { popOverlay() },
                        revision = dataRevision,
                    )
                }

                PhoneOverlay.Connect -> {
                    // 配对成功自动返回设置/原页面
                    val wasConnected = remember { syncState?.connected == true }
                    val initialBaseUrl = remember { syncState?.baseUrl }
                    LaunchedEffect(syncState?.connected, syncState?.baseUrl) {
                        val nowConnected = syncState?.connected == true
                        val urlChanged = syncState?.baseUrl != null && syncState.baseUrl != initialBaseUrl
                        if ((nowConnected && !wasConnected) || urlChanged) {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            showMessage("已连接实例")
                            popOverlay()
                        }
                    }
                    PhoneConnectScreen(
                        syncState = syncState,
                        pairing = pairingState,
                        onStartPairing = { url ->
                            sync?.connect(scope, url)
                        },
                        onCancelPairing = { sync?.cancelPairing() },
                        onConnectWithPat = { url, token ->
                            sync?.connectWithPat(scope, url, token)
                        },
                        onOpenVerificationUrl = { url ->
                            if (!platformActions.openUrl(url)) {
                                platformActions.copyText(url)
                                showMessage("已复制验证链接，请在浏览器打开")
                            }
                        },
                        onCopyCode = { code ->
                            platformActions.copyText(code)
                            showMessage("已复制配对码 $code")
                        },
                        onClearError = { sync?.clearError() },
                        onBack = { popOverlay() },
                    )
                }

                PhoneOverlay.Archive -> {
                    PhoneArchiveScreen(
                        memos = archivedMemos,
                        onBack = { popOverlay() },
                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                        onUnarchive = { memo -> toggleArchiveWithUndo(memo) },
                        onCopy = { memo -> copyMemo(memo) },
                        onDelete = { memo -> deleteWithUndo(memo) },
                    )
                }

                PhoneOverlay.Trash -> {
                    PhoneTrashScreen(
                        memos = trashedMemos,
                        onBack = { popOverlay() },
                        onRestore = { memo ->
                            repository.restore(memo.id)
                            bumpData()
                            showMessage("已恢复到时间线")
                        },
                        onHardDelete = { memo ->
                            repository.hardDelete(memo.id)
                            bumpData()
                            showMessage("已彻底删除")
                        },
                        onEmptyTrash = {
                            repository.emptyTrash()
                            bumpData()
                            showMessage("已清空回收站")
                        },
                    )
                }

                null -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .imePadding(),
                    ) {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            when (activeTab) {
                                PhoneTab.TIMELINE -> {
                                    PhoneTimelineScreen(
                                        memos = allTimelineMemos,
                                        tags = tags,
                                        selectedTag = selectedTag,
                                        draft = draft,
                                        syncState = syncState,
                                        isRefreshing = isRefreshing,
                                        onSelectTag = { selectedTag = it },
                                        onRefresh = {
                                            isRefreshing = true
                                            if (sync != null && syncState?.connected == true) {
                                                sync.syncNow(scope)
                                            }
                                            scope.launch {
                                                delay(350)
                                                bumpData()
                                                if (syncState?.syncing != true) {
                                                    isRefreshing = false
                                                }
                                            }
                                        },
                                        onOpenSearch = { pushOverlay(PhoneOverlay.Search()) },
                                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                                        onOpenComposer = {
                                            pushOverlay(PhoneOverlay.Composer(initialContent = draft))
                                        },
                                        onOpenConnect = { pushOverlay(PhoneOverlay.Connect) },
                                        onDraftChange = { draft = it },
                                        onQuickSend = {
                                            val trimmed = draft.trim()
                                            if (trimmed.isNotEmpty()) {
                                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                val tagArg = selectedTag?.let { listOf(it) }.orEmpty()
                                                repository.create(trimmed, tagArg)
                                                draft = ""
                                                bumpData()
                                            }
                                        },
                                        onTogglePin = { memo ->
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            repository.setPinned(memo.id, !memo.pinned)
                                            bumpData()
                                        },
                                        onToggleArchive = { memo -> toggleArchiveWithUndo(memo) },
                                        onCopy = { memo -> copyMemo(memo) },
                                        onDelete = { memo -> deleteWithUndo(memo) },
                                        onRetrySync = { sync?.syncNow(scope) },
                                    )
                                }

                                PhoneTab.REVIEW -> {
                                    PhoneReviewScreen(
                                        entries = reviewEntries,
                                        reviewedTodayCount = reviewedTodayCount,
                                        totalMemoCount = totalMemoCount,
                                        isLoading = loadingOnlineReview,
                                        onMarkReviewed = { memo ->
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            val removedEntry = onlineReviewDeck?.firstOrNull { it.memo.id == memo.id }
                                            if (removedEntry != null) {
                                                onlineReviewDeck = onlineReviewDeck?.filterNot { it.memo.id == memo.id }
                                            }
                                            repository.markReviewed(memo.id, todayDate)
                                            sync?.syncReviewMark(scope, memo.id, todayDate, "reviewed")
                                            bumpData()
                                            showMessage(
                                                message = "已标记今日回顾",
                                                actionLabel = "撤销",
                                                onAction = {
                                                    repository.unmarkReviewed(memo.id, todayDate)
                                                    if (removedEntry != null) {
                                                        onlineReviewDeck = listOf(removedEntry) +
                                                            onlineReviewDeck.orEmpty().filterNot { it.memo.id == memo.id }
                                                    }
                                                    bumpData()
                                                },
                                            )
                                        },
                                        onSkip = { memo ->
                                            skippedReviewIds = skippedReviewIds.filterNot { it == memo.id } + memo.id
                                        },
                                        onMute = { memo ->
                                            val removedEntry = onlineReviewDeck?.firstOrNull { it.memo.id == memo.id }
                                            if (removedEntry != null) {
                                                onlineReviewDeck = onlineReviewDeck?.filterNot { it.memo.id == memo.id }
                                            }
                                            repository.muteFromReview(memo.id, todayDate)
                                            sync?.syncReviewMark(scope, memo.id, todayDate, "mute")
                                            bumpData()
                                            showMessage(
                                                message = "后续回顾将跳过这条记录",
                                                actionLabel = "撤销",
                                                onAction = {
                                                    repository.unmuteFromReview(memo.id)
                                                    if (removedEntry != null) {
                                                        onlineReviewDeck = listOf(removedEntry) +
                                                            onlineReviewDeck.orEmpty().filterNot { it.memo.id == memo.id }
                                                    }
                                                    sync?.syncReviewMark(scope, memo.id, todayDate, "unmute")
                                                    bumpData()
                                                },
                                            )
                                        },
                                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                                        onOpenComposer = { pushOverlay(PhoneOverlay.Composer()) },
                                        onGoTimeline = { activeTab = PhoneTab.TIMELINE },
                                    )
                                }

                                PhoneTab.SETTINGS -> {
                                    PhoneSettingsScreen(
                                        syncState = syncState,
                                        appearance = appearance,
                                        localMemoCount = totalMemoCount,
                                        archivedCount = archivedMemos.size,
                                        trashedCount = trashedMemos.size,
                                        pendingOutboxCount = pendingOutboxCount,
                                        appVersionName = appVersionName,
                                        onSelectAppearance = { mode ->
                                            appearance = mode
                                            onAppearanceChanged(mode)
                                            repository.setSetting(AppearanceMode.SETTING_KEY, mode.wireValue)
                                        },
                                        onOpenConnect = { pushOverlay(PhoneOverlay.Connect) },
                                        onSyncNow = { sync?.syncNow(scope) },
                                        onSwitchInstance = { url ->
                                            sync?.switchInstance(scope, url)
                                            selectedTag = null
                                            onlineReviewDeck = null
                                            bumpData()
                                            showMessage("已切换实例")
                                        },
                                        onRemoveInstance = { url ->
                                            sync?.removeInstance(url)
                                            selectedTag = null
                                            onlineReviewDeck = null
                                            bumpData()
                                            showMessage("已移除实例")
                                        },
                                        onOpenArchive = { pushOverlay(PhoneOverlay.Archive) },
                                        onOpenTrash = { pushOverlay(PhoneOverlay.Trash) },
                                    )
                                }
                            }
                        }

                        // 软键盘弹起时自动隐藏底栏，让速记栏紧贴键盘不占高度
                        if (!imeVisible) {
                            PhoneBottomBar(
                                activeTab = activeTab,
                                onSelectTab = { activeTab = it },
                            )
                        }
                    }
                }
            }

            // 非阻塞 Undo / 反馈 Snackbar（高对比深墨底 + brand400 橙色操作，亮/暗双模均 > 6.2:1 达标 AA）
            val snackbarBottom = when {
                currentOverlay == null && activeTab == PhoneTab.TIMELINE && !imeVisible -> 136.dp
                currentOverlay == null && !imeVisible -> 76.dp
                else -> 16.dp
            }
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(
                        start = 16.dp,
                        end = 16.dp,
                        bottom = snackbarBottom,
                    ),
            ) { data ->
                Snackbar(
                    snackbarData = data,
                    shape = RoundedCornerShape(ToneTheme.radii.md),
                    containerColor = colors.snackbarBg,
                    contentColor = colors.snackbarInk,
                    actionColor = colors.snackbarAction,
                )
            }
        }
    }
}

@Composable
private fun PhoneBottomBar(
    activeTab: PhoneTab,
    onSelectTab: (PhoneTab) -> Unit,
) {
    val colors = ToneTheme.colors
    val typography = ToneTheme.typography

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
                .heightIn(min = 58.dp)
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            for (tab in PhoneTab.entries) {
                val active = activeTab == tab
                val tint = if (active) colors.ink else colors.inkMuted
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 50.dp)
                        .clip(RoundedCornerShape(ToneTheme.radii.md))
                        .clickable(
                            role = Role.Tab,
                            onClickLabel = tab.label,
                        ) { onSelectTab(tab) }
                        .semantics(mergeDescendants = true) {
                            contentDescription = tab.label
                        }
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    ToneIcon(kind = tab.icon, tint = tint, size = 20.dp)
                    Spacer(Modifier.height(3.dp))
                    Text(
                        text = tab.label,
                        style = typography.label,
                        color = tint,
                    )
                }
            }
        }
    }
}
