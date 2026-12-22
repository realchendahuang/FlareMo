package dev.flaremo.core.sync

import dev.flaremo.core.db.FlareMoDatabase
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.network.ApiError
import dev.flaremo.core.network.CredentialsStore
import dev.flaremo.core.network.DevicePairingApi
import dev.flaremo.core.network.InstanceApi
import dev.flaremo.core.network.InstanceCredentials
import dev.flaremo.core.network.InstanceInfo
import dev.flaremo.core.network.InstanceProbeResult
import dev.flaremo.core.network.InstanceUrls
import dev.flaremo.core.network.NetworkErrorMessages
import dev.flaremo.core.network.SyncTransport
import dev.flaremo.core.network.TokenPollResult
import dev.flaremo.core.network.TokenVerificationResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

data class SavedInstanceInfo(
    val baseUrl: String,
    val displayHost: String,
    val authMode: String,
    val accountLabel: String?,
    val active: Boolean,
)

data class SyncUiState(
    val connected: Boolean = false,
    val baseUrl: String? = null,
    val authMode: String? = null,
    val accountLabel: String? = null,
    val syncing: Boolean = false,
    val connecting: Boolean = false,
    val pendingCount: Int = 0,
    val memoCount: Int = 0,
    val lastSyncAtEpochMillis: Long? = null,
    val lastPullAtIso: String? = null,
    val lastError: String? = null,
    val instanceInfo: InstanceInfo? = null,
    val instances: List<SavedInstanceInfo> = emptyList(),
    val workspaceRevision: Int = 0,
)

data class PairingPrompt(
    val baseUrl: String,
    val userCode: String,
    val verificationUri: String,
    val verificationUriComplete: String? = null,
    val expiresInSeconds: Int = 300,
)

/**
 * 同步前台控制器：
 * - [syncMutex] 保证同一时刻只执行一轮 pull+push，杜绝定时轮询与手动同步并发竞态；
 * - [refreshMutex] 实现 401/临期刷新单飞（single-flight），避免并发轮换互相吊销 refreshToken；
 * - [syncReviewMark] 与 [fetchOnlineReviewDeck] 统一复用 401 自动刷新链路。
 */
class SyncController(
    private val database: FlareMoDatabase,
    private val credentialsStore: CredentialsStore,
    private val pairingClient: DevicePairingApi,
    private val transportFactory: (InstanceCredentials) -> SyncTransport,
    private val defaultClientName: String = "FlareMo",
    private val instanceApi: InstanceApi? = null,
    private val databaseProvider: () -> FlareMoDatabase = { database },
    private val onInstanceChanged: (String?) -> Unit = {},
    private val onInstanceRemoved: (String) -> Unit = {},
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) {
    private val activeDatabase: FlareMoDatabase
        get() = databaseProvider()

    private val syncMutex = Mutex()
    private val refreshMutex = Mutex()
    @kotlin.concurrent.Volatile
    private var workspaceEpoch: Long = 0L

    private val _state = MutableStateFlow(initialState())
    val state: StateFlow<SyncUiState> = _state.asStateFlow()

    private val _pairing = MutableStateFlow<PairingPrompt?>(null)
    val pairing: StateFlow<PairingPrompt?> = _pairing.asStateFlow()

    private var loopJob: Job? = null
    private var connectJob: Job? = null
    private var syncJob: Job? = null

    private fun initialState(): SyncUiState {
        val credentials = credentialsStore.load()
        val db = activeDatabase
        return SyncUiState(
            connected = credentials != null,
            baseUrl = credentials?.normalizedBaseUrl,
            authMode = credentials?.authMode,
            accountLabel = credentials?.accountLabel,
            pendingCount = db.pendingOutboxCount(),
            memoCount = db.countMemos(),
            lastPullAtIso = db.lastPullAt(),
            instances = buildInstanceList(credentials?.normalizedBaseUrl),
        )
    }

    private fun buildInstanceList(activeBaseUrl: String?): List<SavedInstanceInfo> =
        credentialsStore.listAll().map { item ->
            SavedInstanceInfo(
                baseUrl = item.normalizedBaseUrl,
                displayHost = item.displayHost,
                authMode = item.authMode,
                accountLabel = item.accountLabel,
                active = item.normalizedBaseUrl == activeBaseUrl,
            )
        }

    fun refreshLocalStats() {
        val db = activeDatabase
        val activeUrl = credentialsStore.load()?.normalizedBaseUrl
        _state.update {
            it.copy(
                pendingCount = db.pendingOutboxCount(),
                memoCount = db.countMemos(),
                lastPullAtIso = db.lastPullAt(),
                instances = buildInstanceList(activeUrl),
            )
        }
    }

    // MARK: 循环

    fun start(
        scope: CoroutineScope,
        intervalMillis: Long = 30_000,
        shouldSync: () -> Boolean = { true },
    ) {
        if (loopJob?.isActive == true) return
        loopJob = scope.launch(ioDispatcher) {
            while (isActive) {
                if (shouldSync()) {
                    runOnceNow()
                }
                delay(intervalMillis)
            }
        }
    }

    fun stop() {
        loopJob?.cancel()
        loopJob = null
        connectJob?.cancel()
        connectJob = null
        syncJob?.cancel()
        syncJob = null
    }

    fun syncNow(scope: CoroutineScope) {
        if (syncJob?.isActive == true) return
        syncJob = scope.launch(ioDispatcher) { runOnceNow() }
    }

    fun probeInstance(scope: CoroutineScope, rawBaseUrl: String) {
        val api = instanceApi ?: return
        scope.launch(ioDispatcher) {
            val normalized = InstanceUrls.normalize(rawBaseUrl) ?: return@launch
            when (val result = api.fetchInstanceInfo(normalized)) {
                is InstanceProbeResult.Available -> _state.update { it.copy(instanceInfo = result.info) }
                InstanceProbeResult.Legacy -> _state.update { it.copy(instanceInfo = null) }
                is InstanceProbeResult.Unreachable -> Unit
            }
        }
    }

    // MARK: 配对（设备授权 RFC 8628）

    fun connect(
        scope: CoroutineScope,
        rawBaseUrl: String,
        clientName: String = defaultClientName,
    ) {
        connectJob?.cancel()
        connectJob = scope.launch(ioDispatcher) {
            val baseUrl = InstanceUrls.normalize(rawBaseUrl)
            if (baseUrl == null) {
                fail("实例地址不合法，请输入完整域名或 URL")
                return@launch
            }
            _state.update { it.copy(connecting = true, lastError = null) }
            try {
                val probed = instanceApi?.fetchInstanceInfo(baseUrl)
                if (probed is InstanceProbeResult.Available) {
                    _state.update { it.copy(instanceInfo = probed.info) }
                }

                val authorization = pairingClient.start(baseUrl, clientName)
                _state.update { it.copy(connecting = false) }
                _pairing.value = PairingPrompt(
                    baseUrl = baseUrl,
                    userCode = authorization.userCode,
                    verificationUri = authorization.verificationUri,
                    verificationUriComplete = authorization.verificationUriComplete,
                    expiresInSeconds = authorization.expiresIn,
                )
                val deadline = activeDatabase.currentEpochMillis() + authorization.expiresIn * 1000L
                var interval = authorization.interval.coerceIn(1, 60)
                while (activeDatabase.currentEpochMillis() < deadline) {
                    delay(interval * 1000L)
                    when (val result = pairingClient.poll(baseUrl, authorization.deviceCode)) {
                        is TokenPollResult.Issued -> {
                            val tokens = result.tokens
                            val expiresAt = if (tokens.expiresIn > 0) {
                                activeDatabase.currentEpochMillis() + tokens.expiresIn * 1000L
                            } else {
                                null
                            }
                            val accountLabel = (instanceApi?.verifyAccessToken(baseUrl, tokens.accessToken)
                                as? TokenVerificationResult.Valid)?.accountLabel
                            val saved = InstanceCredentials(
                                baseUrl = baseUrl,
                                accessToken = tokens.accessToken,
                                refreshToken = tokens.refreshToken,
                                expiresAtEpochMillis = expiresAt,
                                clientName = clientName,
                                authMode = "device",
                                accountLabel = accountLabel,
                            )
                            credentialsStore.save(saved)
                            onInstanceChanged(baseUrl)
                            activeDatabase.setSetting("instance_url", baseUrl)
                            _pairing.value = null
                            _state.update {
                                it.copy(
                                    connected = true,
                                    connecting = false,
                                    baseUrl = baseUrl,
                                    authMode = saved.authMode,
                                    accountLabel = saved.accountLabel,
                                    lastError = null,
                                    instances = buildInstanceList(baseUrl),
                                    workspaceRevision = it.workspaceRevision + 1,
                                )
                            }
                            runOnceNow()
                            return@launch
                        }
                        TokenPollResult.Pending -> Unit
                        TokenPollResult.SlowDown -> interval = (interval + 5).coerceAtMost(60)
                        TokenPollResult.Denied -> {
                            fail("配对请求已被拒绝，请重新获取配对码")
                            return@launch
                        }
                        TokenPollResult.Expired -> {
                            fail("配对码已过期，请重新获取")
                            return@launch
                        }
                        is TokenPollResult.Failure -> {
                            fail(NetworkErrorMessages.formatRawMessage(result.message))
                            return@launch
                        }
                    }
                }
                fail("配对超时，请重新获取配对码")
            } catch (error: CancellationException) {
                _state.update { it.copy(connecting = false) }
                throw error
            } catch (error: Throwable) {
                fail(NetworkErrorMessages.toUserMessage(error, "无法发起配对，请检查实例地址与网络"))
            }
        }
    }

    // MARK: PAT 直连兼容

    fun connectWithPat(
        scope: CoroutineScope,
        rawBaseUrl: String,
        rawToken: String,
        clientName: String = defaultClientName,
        onSuccess: () -> Unit = {},
    ) {
        connectJob?.cancel()
        connectJob = scope.launch(ioDispatcher) {
            val baseUrl = InstanceUrls.normalize(rawBaseUrl)
            if (baseUrl == null) {
                fail("实例地址不合法，请输入完整域名或 URL")
                return@launch
            }
            val token = rawToken.trim()
            if (token.isEmpty()) {
                fail("请输入访问令牌（memos_pat_…）")
                return@launch
            }
            _pairing.value = null
            _state.update { it.copy(connecting = true, lastError = null) }
            try {
                val api = instanceApi
                var accountLabel: String? = null
                if (api != null) {
                    val probed = api.fetchInstanceInfo(baseUrl)
                    if (probed is InstanceProbeResult.Available) {
                        _state.update { it.copy(instanceInfo = probed.info) }
                    }
                    when (val verified = api.verifyAccessToken(baseUrl, token)) {
                        is TokenVerificationResult.Valid -> accountLabel = verified.accountLabel
                        is TokenVerificationResult.Invalid -> {
                            fail(verified.message)
                            return@launch
                        }
                        is TokenVerificationResult.NetworkError -> {
                            fail(NetworkErrorMessages.formatRawMessage(verified.message))
                            return@launch
                        }
                    }
                }
                val saved = InstanceCredentials(
                    baseUrl = baseUrl,
                    accessToken = token,
                    refreshToken = null,
                    expiresAtEpochMillis = null,
                    clientName = clientName,
                    authMode = "pat",
                    accountLabel = accountLabel,
                )
                credentialsStore.save(saved)
                onInstanceChanged(baseUrl)
                activeDatabase.setSetting("instance_url", baseUrl)
                _state.update {
                    it.copy(
                        connected = true,
                        connecting = false,
                        baseUrl = baseUrl,
                        authMode = saved.authMode,
                        accountLabel = saved.accountLabel,
                        lastError = null,
                        instances = buildInstanceList(baseUrl),
                        workspaceRevision = it.workspaceRevision + 1,
                    )
                }
                onSuccess()
                runOnceNow()
            } catch (error: CancellationException) {
                _state.update { it.copy(connecting = false) }
                throw error
            } catch (error: Throwable) {
                fail(NetworkErrorMessages.toUserMessage(error, "令牌验证失败，请检查网络或令牌"))
            }
        }
    }

    // MARK: 多实例切换与移除

    fun switchInstance(scope: CoroutineScope, baseUrl: String) {
        cancelPairing()
        syncJob?.cancel()
        syncJob = null
        workspaceEpoch += 1
        scope.launch(ioDispatcher) {
            val selected = credentialsStore.selectActive(baseUrl) ?: return@launch
            onInstanceChanged(selected.normalizedBaseUrl)
            val db = activeDatabase
            _state.update {
                it.copy(
                    connected = true,
                    baseUrl = selected.normalizedBaseUrl,
                    authMode = selected.authMode,
                    accountLabel = selected.accountLabel,
                    syncing = false,
                    pendingCount = db.pendingOutboxCount(),
                    memoCount = db.countMemos(),
                    lastPullAtIso = db.lastPullAt(),
                    lastError = null,
                    instanceInfo = null,
                    instances = buildInstanceList(selected.normalizedBaseUrl),
                    workspaceRevision = it.workspaceRevision + 1,
                )
            }
            probeInstance(scope, selected.normalizedBaseUrl)
            syncNow(scope)
        }
    }

    fun removeInstance(baseUrl: String) {
        cancelPairing()
        syncJob?.cancel()
        syncJob = null
        workspaceEpoch += 1
        val normalized = InstanceUrls.normalize(baseUrl) ?: baseUrl.trim().trimEnd('/')
        credentialsStore.remove(normalized)
        onInstanceRemoved(normalized)
        val nextActive = credentialsStore.load()
        onInstanceChanged(nextActive?.normalizedBaseUrl)
        val db = activeDatabase
        _state.update {
            it.copy(
                connected = nextActive != null,
                baseUrl = nextActive?.normalizedBaseUrl,
                authMode = nextActive?.authMode,
                accountLabel = nextActive?.accountLabel,
                syncing = false,
                pendingCount = db.pendingOutboxCount(),
                memoCount = db.countMemos(),
                lastPullAtIso = db.lastPullAt(),
                lastError = null,
                instanceInfo = null,
                instances = buildInstanceList(nextActive?.normalizedBaseUrl),
                workspaceRevision = it.workspaceRevision + 1,
            )
        }
    }

    fun cancelPairing() {
        connectJob?.cancel()
        connectJob = null
        _pairing.value = null
        _state.update { it.copy(connecting = false) }
    }

    fun clearError() {
        _state.update { it.copy(lastError = null) }
    }

    fun disconnect() {
        val current = credentialsStore.load()?.normalizedBaseUrl
        if (current != null) {
            removeInstance(current)
            return
        }
        cancelPairing()
        syncJob?.cancel()
        syncJob = null
        workspaceEpoch += 1
        credentialsStore.clear()
        onInstanceChanged(null)
        val db = activeDatabase
        _state.update {
            it.copy(
                connected = false,
                baseUrl = null,
                authMode = null,
                accountLabel = null,
                lastError = null,
                syncing = false,
                instanceInfo = null,
                pendingCount = db.pendingOutboxCount(),
                memoCount = db.countMemos(),
                instances = emptyList(),
                workspaceRevision = it.workspaceRevision + 1,
            )
        }
    }

    // MARK: 在线今日回顾与标记（复用 401 单飞刷新链路）

    suspend fun fetchOnlineReviewDeck(date: String, tzOffsetMinutes: Int): List<ReviewEntry>? {
        val api = instanceApi ?: return null
        return withContext(ioDispatcher) {
            try {
                withAutoRefresh { creds ->
                    api.fetchTodayReview(credentials = creds, date = date, tzOffsetMinutes = tzOffsetMinutes)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Throwable) {
                null
            }
        }
    }

    fun syncReviewMark(scope: CoroutineScope, memoId: String, date: String, action: String) {
        val api = instanceApi ?: return
        scope.launch(ioDispatcher) {
            try {
                withAutoRefresh { creds ->
                    api.markReview(credentials = creds, memoId = memoId, date = date, action = action)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Throwable) {
                // 离线或瞬时失败静默保留本地标记，不打断用户
            }
        }
    }

    // MARK: 单轮同步（`syncMutex` 串行）+ 单飞 401 自动刷新（`refreshMutex`）

    suspend fun runOnceNow() = withContext(ioDispatcher) {
        syncMutex.withLock {
            val startEpoch = workspaceEpoch
            val initialCreds = credentialsStore.load()
            val db = activeDatabase
            if (initialCreds == null) {
                _state.update {
                    it.copy(
                        connected = false,
                        pendingCount = db.pendingOutboxCount(),
                        memoCount = db.countMemos(),
                        lastPullAtIso = db.lastPullAt(),
                        instances = buildInstanceList(null),
                    )
                }
                return@withLock
            }

            _state.update { it.copy(syncing = true) }
            try {
                var credentials = initialCreds

                if (_state.value.instanceInfo == null && instanceApi != null) {
                    val probe = instanceApi.fetchInstanceInfo(credentials.normalizedBaseUrl)
                    if (probe is InstanceProbeResult.Available && workspaceEpoch == startEpoch) {
                        _state.update { it.copy(instanceInfo = probe.info) }
                    }
                }

                val summary = withAutoRefresh(startEpoch = startEpoch) { activeCreds ->
                    credentials = activeCreds
                    SyncEngine(db, transportFactory(activeCreds)).runOnce()
                }

                if (workspaceEpoch != startEpoch) return@withLock
                val error = summary.pullError ?: summary.pushError
                _state.update {
                    it.copy(
                        connected = true,
                        baseUrl = credentials.normalizedBaseUrl,
                        authMode = credentials.authMode,
                        accountLabel = credentials.accountLabel,
                        syncing = false,
                        pendingCount = db.pendingOutboxCount(),
                        memoCount = db.countMemos(),
                        lastSyncAtEpochMillis = db.currentEpochMillis(),
                        lastPullAtIso = db.lastPullAt(),
                        lastError = error,
                        instances = buildInstanceList(credentials.normalizedBaseUrl),
                    )
                }
            } catch (error: CancellationException) {
                _state.update { it.copy(syncing = false) }
                throw error
            } catch (_: ApiError.Unauthorized) {
                if (workspaceEpoch != startEpoch) return@withLock
                _state.update {
                    it.copy(
                        syncing = false,
                        pendingCount = db.pendingOutboxCount(),
                        memoCount = db.countMemos(),
                        lastError = "登录凭据已失效，请在设置中重新配对或更新令牌",
                    )
                }
            } catch (error: Throwable) {
                if (workspaceEpoch != startEpoch) return@withLock
                _state.update {
                    it.copy(
                        syncing = false,
                        pendingCount = db.pendingOutboxCount(),
                        memoCount = db.countMemos(),
                        lastError = NetworkErrorMessages.toUserMessage(error),
                    )
                }
            }
        }
    }

    private sealed interface RefreshOutcome {
        data class Rotated(val credentials: InstanceCredentials) : RefreshOutcome
        data class TransientFailure(val error: ApiError.Retryable) : RefreshOutcome
        data object Unauthorized : RefreshOutcome
    }

    /** 带单飞 401 自动刷新与一次重试的请求执行器。 */
    private suspend fun <T> withAutoRefresh(
        startEpoch: Long = workspaceEpoch,
        block: suspend (InstanceCredentials) -> T,
    ): T {
        val db = activeDatabase
        val current = credentialsStore.load() ?: throw ApiError.Unauthorized()
        val prepared = ensureFreshCredentials(current, db, startEpoch)
        return try {
            block(prepared)
        } catch (unauthorized: ApiError.Unauthorized) {
            if (prepared.refreshToken == null) throw unauthorized
            when (val refreshed = refreshSingleFlight(staleCredentials = prepared, db = db, startEpoch = startEpoch)) {
                is RefreshOutcome.Rotated -> block(refreshed.credentials)
                is RefreshOutcome.TransientFailure -> throw refreshed.error
                RefreshOutcome.Unauthorized -> throw unauthorized
            }
        }
    }

    private suspend fun ensureFreshCredentials(
        credentials: InstanceCredentials,
        db: FlareMoDatabase,
        startEpoch: Long,
    ): InstanceCredentials {
        val expiresAt = credentials.expiresAtEpochMillis
        if (credentials.refreshToken != null &&
            expiresAt != null &&
            expiresAt - db.currentEpochMillis() <= PROACTIVE_REFRESH_WINDOW_MS
        ) {
            return when (val outcome = refreshSingleFlight(staleCredentials = credentials, db = db, startEpoch = startEpoch)) {
                is RefreshOutcome.Rotated -> outcome.credentials
                is RefreshOutcome.TransientFailure, RefreshOutcome.Unauthorized -> credentials
            }
        }
        return credentials
    }

    /**
     * 单飞刷新令牌：
     * - 进入 [refreshMutex] 后先复查存储里的最新凭据；若其他协程已经完成轮换，直接复用最新令牌，绝不重复调用 refresh！
     * - 拿到新一对令牌后第一时间落盘 [credentialsStore]（前提是当前实例未被移除/切换）。
     * - 区分瞬时网络故障（[RefreshOutcome.TransientFailure]）与明确 401/403（[RefreshOutcome.Unauthorized]），避免离线误报凭据失效。
     */
    private suspend fun refreshSingleFlight(
        staleCredentials: InstanceCredentials,
        db: FlareMoDatabase,
        startEpoch: Long,
    ): RefreshOutcome = refreshMutex.withLock {
        if (workspaceEpoch != startEpoch) return@withLock RefreshOutcome.Unauthorized
        val latest = credentialsStore.load()
        if (latest != null &&
            latest.normalizedBaseUrl == staleCredentials.normalizedBaseUrl &&
            latest.accessToken != staleCredentials.accessToken
        ) {
            return@withLock RefreshOutcome.Rotated(latest)
        }
        val target = latest?.takeIf { it.normalizedBaseUrl == staleCredentials.normalizedBaseUrl }
            ?: return@withLock RefreshOutcome.Unauthorized
        val refreshToken = target.refreshToken ?: return@withLock RefreshOutcome.Unauthorized
        return@withLock try {
            val issued = pairingClient.refresh(target.normalizedBaseUrl, refreshToken)
            if (workspaceEpoch != startEpoch) return@withLock RefreshOutcome.Unauthorized
            val newExpiresAt = if (issued.expiresIn > 0) {
                db.currentEpochMillis() + issued.expiresIn * 1000L
            } else {
                target.expiresAtEpochMillis
            }
            val rotated = target.copy(
                accessToken = issued.accessToken,
                refreshToken = issued.refreshToken ?: refreshToken,
                expiresAtEpochMillis = newExpiresAt,
            )
            credentialsStore.save(rotated)
            RefreshOutcome.Rotated(rotated)
        } catch (error: CancellationException) {
            throw error
        } catch (_: ApiError.Unauthorized) {
            RefreshOutcome.Unauthorized
        } catch (error: ApiError.Retryable) {
            RefreshOutcome.TransientFailure(error)
        } catch (error: Throwable) {
            RefreshOutcome.TransientFailure(
                ApiError.Retryable(NetworkErrorMessages.toUserMessage(error), error),
            )
        }
    }

    private fun fail(message: String) {
        _pairing.value = null
        _state.update { it.copy(connecting = false, lastError = message) }
    }

    private companion object {
        const val PROACTIVE_REFRESH_WINDOW_MS = 5 * 60 * 1000L
    }
}
