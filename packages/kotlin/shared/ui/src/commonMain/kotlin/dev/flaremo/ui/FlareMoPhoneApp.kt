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
import androidx.compose.runtime.saveable.rememberSaveable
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
import dev.flaremo.core.model.MemoComment
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.model.TagSummary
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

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

private data class TimelineSnapshot(
    val memos: List<Memo> = emptyList(),
    val tags: List<TagSummary> = emptyList(),
    val totalCount: Int = 0,
    val archivedCount: Int = 0,
    val trashedCount: Int = 0,
    val pendingOutboxCount: Int = 0,
)

private data class DetailSnapshot(
    val memoId: String,
    val memo: Memo?,
    val comments: List<MemoComment>,
)

/**
 * 移动端根视图（Android）。
 *
 * 完整覆盖核心 5 屏与连接/详情/回收站：
 * - 底部三栏导航：记录（时间线 + 吸底速记）/ 回顾 / 设置
 * - 单一搜索入口（顶栏搜索按钮 → 独立搜索页）
 * - 详情页（含评论读写）、全屏编辑器、连接实例页、归档页、回收站页通过干净返回栈切换并支持系统返回键
 * - 删除、归档与回顾操作全部通过高对比非阻塞 Snackbar 提供撤销
 * - 所有本地 SQLite 读写与同步 I/O 均在 [Dispatchers.IO] 执行，吸底速记草稿状态隔离零整树重组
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
    var appearanceName by rememberSaveable {
        mutableStateOf(
            (initialAppearance ?: AppearanceMode.SYSTEM).wireValue,
        )
    }
    val appearance = AppearanceMode.fromWire(appearanceName)

    // 仅在外部未提供初始外观偏好时异步从本地库补读一次
    LaunchedEffect(initialAppearance) {
        if (initialAppearance == null) {
            val saved = withContext(Dispatchers.IO) {
                repository.getSetting(AppearanceMode.SETTING_KEY)
            }
            if (!saved.isNullOrBlank()) {
                appearanceName = AppearanceMode.fromWire(saved).wireValue
            }
        }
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

        var activeTabName by rememberSaveable { mutableStateOf(PhoneTab.TIMELINE.name) }
        val activeTab = remember(activeTabName) {
            PhoneTab.entries.firstOrNull { it.name == activeTabName } ?: PhoneTab.TIMELINE
        }
        var backStack by remember { mutableStateOf<List<PhoneOverlay>>(emptyList()) }
        // 不在根 composable 读取 draftState.value：仅 QuickComposerDock 订阅，打字零重组时间线
        val draftState = rememberSaveable { mutableStateOf("") }
        var selectedTag by rememberSaveable { mutableStateOf<String?>(null) }
        var dataRevision by remember { mutableIntStateOf(0) }
        var isRefreshing by remember { mutableStateOf(false) }
        var skippedReviewIds by remember { mutableStateOf<List<String>>(emptyList()) }
        var onlineReviewDeck by remember { mutableStateOf<List<ReviewEntry>?>(null) }
        var localReviewDeck by remember { mutableStateOf<List<ReviewEntry>>(emptyList()) }
        var localReviewedTodayCount by remember { mutableIntStateOf(0) }
        var loadingOnlineReview by remember { mutableStateOf(false) }

        var timelineSnapshot by remember { mutableStateOf(TimelineSnapshot()) }
        var archivedMemos by remember { mutableStateOf<List<Memo>>(emptyList()) }
        var trashedMemos by remember { mutableStateOf<List<Memo>>(emptyList()) }
        var detailSnapshot by remember { mutableStateOf<DetailSnapshot?>(null) }

        val syncState = sync?.state?.collectAsState()?.value
        val pairingState = sync?.pairing?.collectAsState()?.value
        val currentOverlay = backStack.lastOrNull()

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
        }

        // 独立监听 syncing 结束，防止同步报错导致下拉刷新圈卡死
        LaunchedEffect(syncState?.syncing) {
            if (isRefreshing && syncState?.syncing == false) {
                isRefreshing = false
            }
        }

        val todayDate = localDateToday()

        // 异步加载主视图快照（含轻量计数，不在时间线页预载 300 条归档/回收站）
        LaunchedEffect(dataRevision, selectedTag) {
            val tagFilter = selectedTag
            timelineSnapshot = withContext(Dispatchers.IO) {
                val list = if (tagFilter != null) {
                    repository.search(query = "in:timeline", tag = tagFilter, limit = 300)
                } else {
                    repository.list(limit = 300)
                }
                TimelineSnapshot(
                    memos = list,
                    tags = repository.listTags(),
                    totalCount = repository.count(),
                    archivedCount = repository.archivedCount(),
                    trashedCount = repository.trashedCount(),
                    pendingOutboxCount = repository.pendingSyncCount(),
                )
            }
        }

        // 按需异步加载归档列表
        LaunchedEffect(currentOverlay, dataRevision) {
            if (currentOverlay == PhoneOverlay.Archive) {
                archivedMemos = withContext(Dispatchers.IO) {
                    repository.listArchived(limit = 300)
                }
            }
        }

        // 按需异步加载回收站列表
        LaunchedEffect(currentOverlay, dataRevision) {
            if (currentOverlay == PhoneOverlay.Trash) {
                trashedMemos = withContext(Dispatchers.IO) {
                    repository.listTrashed(limit = 300)
                }
            }
        }

        // 按需异步加载详情与评论
        val detailOverlay = currentOverlay as? PhoneOverlay.Detail
        LaunchedEffect(detailOverlay?.memoId, dataRevision) {
            val targetId = detailOverlay?.memoId
            if (targetId == null) {
                detailSnapshot = null
            } else {
                val loaded = withContext(Dispatchers.IO) {
                    DetailSnapshot(
                        memoId = targetId,
                        memo = repository.getById(targetId),
                        comments = repository.listComments(targetId),
                    )
                }
                detailSnapshot = loaded
                if (loaded.memo == null) {
                    if (backStack.lastOrNull() == detailOverlay) {
                        backStack = backStack.dropLast(1)
                    }
                }
            }
        }

        // 按需异步加载本地回顾候选与今日已读计数
        LaunchedEffect(activeTab, dataRevision, todayDate) {
            if (activeTab == PhoneTab.REVIEW) {
                val (deck, count) = withContext(Dispatchers.IO) {
                    repository.reviewDeck(todayDate = todayDate, limit = 7) to
                        repository.reviewedCountToday(todayDate)
                }
                localReviewDeck = deck
                localReviewedTodayCount = count
            }
        }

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

        val reviewedTodayCount = remember(localReviewedTodayCount, onlineReviewDeck) {
            val onlineReviewed = onlineReviewDeck?.count { it.reviewed } ?: 0
            maxOf(localReviewedTodayCount, onlineReviewed)
        }
        val reviewEntries = remember(localReviewDeck, skippedReviewIds, onlineReviewDeck) {
            val base = onlineReviewDeck?.filterNot { it.reviewed } ?: localReviewDeck
            val skippedSet = skippedReviewIds.toSet()
            val front = base.filterNot { it.memo.id in skippedSet }
            val tail = skippedReviewIds.mapNotNull { id -> base.firstOrNull { it.memo.id == id } }
            front + tail
        }

        fun runDbMutation(afterMutation: () -> Unit = {}, mutation: () -> Unit) {
            scope.launch {
                withContext(Dispatchers.IO) {
                    mutation()
                    sync?.refreshLocalStats()
                }
                dataRevision += 1
                afterMutation()
            }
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
            if (popDetailIfNeeded) popOverlay()
            runDbMutation(
                afterMutation = {
                    showMessage(
                        message = "已移入回收站",
                        actionLabel = "撤销",
                        onAction = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            runDbMutation { repository.restore(memo.id) }
                        },
                    )
                },
            ) {
                repository.delete(memo.id)
            }
        }

        fun toggleArchiveWithUndo(memo: Memo, popDetailIfNeeded: Boolean = false) {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            val targetArchive = !memo.isArchived
            if (popDetailIfNeeded) popOverlay()
            runDbMutation(
                afterMutation = {
                    showMessage(
                        message = if (targetArchive) "已归档记录" else "已恢复到时间线",
                        actionLabel = "撤销",
                        onAction = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            runDbMutation { repository.setArchived(memo.id, !targetArchive) }
                        },
                    )
                },
            ) {
                repository.setArchived(memo.id, targetArchive)
            }
        }

        fun copyMemo(memo: Memo) {
            platformActions.copyText(memo.content)
            showMessage("已复制记录内容")
        }

        val imeVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0

        // 非首页 Tab 时按系统返回键回到「记录」Tab
        PlatformBackHandler(enabled = currentOverlay == null && activeTab != PhoneTab.TIMELINE) {
            activeTabName = PhoneTab.TIMELINE.name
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
                        existingTags = timelineSnapshot.tags,
                        onSave = { savedContent, savedTags ->
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            val editId = currentOverlay.editingMemoId
                            if (editId == null) {
                                draftState.value = ""
                            }
                            popOverlay()
                            runDbMutation(
                                afterMutation = {
                                    showMessage(if (editId != null) "已保存修改" else "已保存记录")
                                },
                            ) {
                                if (editId != null) {
                                    repository.update(editId, savedContent, savedTags)
                                } else {
                                    repository.create(savedContent, savedTags)
                                }
                            }
                        },
                        onCancel = { popOverlay() },
                    )
                }

                is PhoneOverlay.Detail -> {
                    val loaded = detailSnapshot?.takeIf { it.memoId == currentOverlay.memoId }
                    val memo = loaded?.memo
                    if (memo != null) {
                        PhoneDetailScreen(
                            memo = memo,
                            comments = loaded.comments,
                            onAddComment = { commentText ->
                                runDbMutation(
                                    afterMutation = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    },
                                ) {
                                    repository.addComment(memo.id, commentText)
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
                                runDbMutation { repository.setPinned(memo.id, !memo.pinned) }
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
                                    runDbMutation { repository.update(memo.id, toggled, memo.tags) }
                                }
                            },
                        )
                    }
                }

                is PhoneOverlay.Search -> {
                    PhoneSearchScreen(
                        initialQuery = currentOverlay.initialQuery,
                        tags = timelineSnapshot.tags,
                        onSearch = { q ->
                            withContext(Dispatchers.IO) {
                                repository.search(query = q, limit = 200)
                            }
                        },
                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                        onTogglePin = { memo ->
                            runDbMutation { repository.setPinned(memo.id, !memo.pinned) }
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
                            runDbMutation(afterMutation = { showMessage("已恢复到时间线") }) {
                                repository.restore(memo.id)
                            }
                        },
                        onHardDelete = { memo ->
                            runDbMutation(afterMutation = { showMessage("已彻底删除") }) {
                                repository.hardDelete(memo.id)
                            }
                        },
                        onEmptyTrash = {
                            runDbMutation(afterMutation = { showMessage("已清空回收站") }) {
                                repository.emptyTrash()
                            }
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
                                        memos = timelineSnapshot.memos,
                                        tags = timelineSnapshot.tags,
                                        selectedTag = selectedTag,
                                        draftState = draftState,
                                        todayDate = todayDate,
                                        syncState = syncState,
                                        isRefreshing = isRefreshing,
                                        onSelectTag = { selectedTag = it },
                                        onRefresh = {
                                            isRefreshing = true
                                            val connectedNow = sync != null && sync.state.value.connected
                                            if (connectedNow) {
                                                sync.syncNow(scope)
                                            }
                                            scope.launch {
                                                delay(350)
                                                withContext(Dispatchers.IO) { sync?.refreshLocalStats() }
                                                dataRevision += 1
                                                if (sync?.state?.value?.syncing != true) {
                                                    isRefreshing = false
                                                }
                                            }
                                        },
                                        onOpenSearch = { pushOverlay(PhoneOverlay.Search()) },
                                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                                        onOpenComposer = { initialDraft ->
                                            pushOverlay(PhoneOverlay.Composer(initialContent = initialDraft))
                                        },
                                        onOpenConnect = { pushOverlay(PhoneOverlay.Connect) },
                                        onQuickSend = { trimmed ->
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            val tagArg = selectedTag?.let { listOf(it) }.orEmpty()
                                            runDbMutation { repository.create(trimmed, tagArg) }
                                        },
                                        onTogglePin = { memo ->
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            runDbMutation { repository.setPinned(memo.id, !memo.pinned) }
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
                                        totalMemoCount = timelineSnapshot.totalCount,
                                        isLoading = loadingOnlineReview,
                                        onMarkReviewed = { memo ->
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            val removedEntry = onlineReviewDeck?.firstOrNull { it.memo.id == memo.id }
                                            if (removedEntry != null) {
                                                onlineReviewDeck = onlineReviewDeck?.filterNot { it.memo.id == memo.id }
                                            }
                                            sync?.syncReviewMark(scope, memo.id, todayDate, "reviewed")
                                            runDbMutation(
                                                afterMutation = {
                                                    showMessage(
                                                        message = "已标记今日回顾",
                                                        actionLabel = "撤销",
                                                        onAction = {
                                                            if (removedEntry != null) {
                                                                onlineReviewDeck = listOf(removedEntry) +
                                                                    onlineReviewDeck.orEmpty().filterNot { it.memo.id == memo.id }
                                                            }
                                                            runDbMutation { repository.unmarkReviewed(memo.id, todayDate) }
                                                        },
                                                    )
                                                },
                                            ) {
                                                repository.markReviewed(memo.id, todayDate)
                                            }
                                        },
                                        onSkip = { memo ->
                                            skippedReviewIds = skippedReviewIds.filterNot { it == memo.id } + memo.id
                                        },
                                        onMute = { memo ->
                                            val removedEntry = onlineReviewDeck?.firstOrNull { it.memo.id == memo.id }
                                            if (removedEntry != null) {
                                                onlineReviewDeck = onlineReviewDeck?.filterNot { it.memo.id == memo.id }
                                            }
                                            sync?.syncReviewMark(scope, memo.id, todayDate, "mute")
                                            runDbMutation(
                                                afterMutation = {
                                                    showMessage(
                                                        message = "后续回顾将跳过这条记录",
                                                        actionLabel = "撤销",
                                                        onAction = {
                                                            if (removedEntry != null) {
                                                                onlineReviewDeck = listOf(removedEntry) +
                                                                    onlineReviewDeck.orEmpty().filterNot { it.memo.id == memo.id }
                                                            }
                                                            sync?.syncReviewMark(scope, memo.id, todayDate, "unmute")
                                                            runDbMutation { repository.unmuteFromReview(memo.id) }
                                                        },
                                                    )
                                                },
                                            ) {
                                                repository.muteFromReview(memo.id, todayDate)
                                            }
                                        },
                                        onOpenDetail = { memo -> pushOverlay(PhoneOverlay.Detail(memo.id)) },
                                        onOpenComposer = { pushOverlay(PhoneOverlay.Composer()) },
                                        onGoTimeline = { activeTabName = PhoneTab.TIMELINE.name },
                                    )
                                }

                                PhoneTab.SETTINGS -> {
                                    PhoneSettingsScreen(
                                        syncState = syncState,
                                        appearance = appearance,
                                        localMemoCount = timelineSnapshot.totalCount,
                                        archivedCount = timelineSnapshot.archivedCount,
                                        trashedCount = timelineSnapshot.trashedCount,
                                        pendingOutboxCount = timelineSnapshot.pendingOutboxCount,
                                        appVersionName = appVersionName,
                                        onSelectAppearance = { mode ->
                                            appearanceName = mode.wireValue
                                            onAppearanceChanged(mode)
                                            runDbMutation {
                                                repository.setSetting(AppearanceMode.SETTING_KEY, mode.wireValue)
                                            }
                                        },
                                        onOpenConnect = { pushOverlay(PhoneOverlay.Connect) },
                                        onSyncNow = { sync?.syncNow(scope) },
                                        onSwitchInstance = { url ->
                                            sync?.switchInstance(scope, url)
                                            selectedTag = null
                                            onlineReviewDeck = null
                                            dataRevision += 1
                                            showMessage("已切换实例")
                                        },
                                        onRemoveInstance = { url ->
                                            selectedTag = null
                                            onlineReviewDeck = null
                                            runDbMutation(afterMutation = { showMessage("已移除实例") }) {
                                                sync?.removeInstance(url)
                                            }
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
                                onSelectTab = { activeTabName = it.name },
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
