@file:OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)

package dev.flaremo.core.sync

import dev.flaremo.core.db.FlareMoDatabase
import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.network.ApiError
import dev.flaremo.core.network.CredentialsStore
import dev.flaremo.core.network.DeviceAuthorization
import dev.flaremo.core.network.DevicePairingApi
import dev.flaremo.core.network.HydrateRequest
import dev.flaremo.core.network.HydrateResponse
import dev.flaremo.core.network.InstanceApi
import dev.flaremo.core.network.InstanceCapabilities
import dev.flaremo.core.network.InstanceCredentials
import dev.flaremo.core.network.InstanceInfo
import dev.flaremo.core.network.InstanceProbeResult
import dev.flaremo.core.network.InstanceUrls
import dev.flaremo.core.network.IssuedTokens
import dev.flaremo.core.network.PushRequest
import dev.flaremo.core.network.PushResponse
import dev.flaremo.core.network.SyncChange
import dev.flaremo.core.network.SyncChangesPage
import dev.flaremo.core.network.SyncTransport
import dev.flaremo.core.network.TokenPollResult
import dev.flaremo.core.network.TokenVerificationResult
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest

/**
 * SyncController 行为单测：
 * - 401 自动调用 refresh 轮换 access/refresh 令牌并落盘后重试成功
 * - PAT 直连校验与失败提示
 * - 多实例切换与移除回落
 */
class SyncControllerTest {
    private val directory: File = createTempDirectory("flaremo-sync-ctrl-test").toFile()
    private val database = FlareMoDatabase(File(directory, "library.sqlite").absolutePath)

    @AfterTest
    fun tearDown() {
        database.close()
        directory.deleteRecursively()
    }

    @Test
    fun `遇到 401 自动刷新令牌持久化新 refreshToken 并重试成功`() = runTest {
        val store = InMemoryCredentialsStore().apply {
            save(
                InstanceCredentials(
                    baseUrl = "https://flaremo.kosx.ai",
                    accessToken = "old_access",
                    refreshToken = "old_refresh",
                    authMode = "device",
                ),
            )
        }
        val pairing = FakePairingApi(
            refreshedTokens = IssuedTokens(
                accessToken = "new_access",
                refreshToken = "new_refresh",
                expiresIn = 3600,
            ),
        )
        val seenTokens = mutableListOf<String>()
        val controller = SyncController(
            database = database,
            credentialsStore = store,
            pairingClient = pairing,
            transportFactory = { creds ->
                seenTokens += creds.accessToken
                object : SyncTransport {
                    override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage {
                        if (creds.accessToken == "old_access") {
                            throw ApiError.Unauthorized()
                        }
                        return SyncChangesPage(
                            changes = listOf(SyncChange(seq = 5, entity = "memo", entityId = "memos/1", op = "upsert")),
                            nextSeq = 5,
                        )
                    }

                    override suspend fun hydrate(request: HydrateRequest): HydrateResponse =
                        HydrateResponse(emptyList())

                    override suspend fun push(request: PushRequest): PushResponse =
                        PushResponse(emptyList())
                }
            },
            ioDispatcher = StandardTestDispatcher(testScheduler),
        )

        controller.runOnceNow()

        assertEquals(listOf("old_access", "new_access"), seenTokens)
        assertEquals(listOf("old_refresh"), pairing.refreshCalls)
        assertEquals("new_access", store.load()?.accessToken)
        assertEquals("new_refresh", store.load()?.refreshToken)
        assertNull(controller.state.value.lastError)
        assertEquals(5, database.syncCursor().seq)
    }

    @Test
    fun `PAT 直连会校验令牌并支持多实例切换与移除`() = runTest {
        val store = InMemoryCredentialsStore()
        val switchedTo = mutableListOf<String?>()
        val instanceApi = FakeInstanceApi(validTokens = setOf("memos_pat_ok_1", "memos_pat_ok_2"))
        val controller = SyncController(
            database = database,
            credentialsStore = store,
            pairingClient = FakePairingApi(),
            transportFactory = {
                object : SyncTransport {
                    override suspend fun fetchChanges(since: Int, limit: Int) =
                        SyncChangesPage(emptyList(), nextSeq = since)

                    override suspend fun hydrate(request: HydrateRequest) = HydrateResponse()
                    override suspend fun push(request: PushRequest) = PushResponse(emptyList())
                }
            },
            instanceApi = instanceApi,
            onInstanceChanged = { switchedTo += it },
            ioDispatcher = StandardTestDispatcher(testScheduler),
        )

        // 1. 无效 PAT 应拒绝保存并给出错误说明
        controller.connectWithPat(this, "flaremo.kosx.ai", "memos_pat_bad")
        advanceUntilIdle()
        assertFalse(controller.state.value.connected)
        assertTrue(controller.state.value.lastError?.contains("无效") == true)

        // 2. 有效 PAT 连接第一台实例
        controller.connectWithPat(this, "flaremo.kosx.ai", "memos_pat_ok_1")
        advanceUntilIdle()
        assertTrue(controller.state.value.connected)
        assertEquals("https://flaremo.kosx.ai", controller.state.value.baseUrl)
        assertEquals("pat", controller.state.value.authMode)
        assertEquals("0.33.0", controller.state.value.instanceInfo?.version)

        // 3. 添加第二台实例并切回第一台
        controller.connectWithPat(this, "notes.example.com", "memos_pat_ok_2")
        advanceUntilIdle()
        assertEquals("https://notes.example.com", controller.state.value.baseUrl)
        assertEquals(2, controller.state.value.instances.size)

        controller.switchInstance(this, "https://flaremo.kosx.ai")
        advanceUntilIdle()
        assertEquals("https://flaremo.kosx.ai", controller.state.value.baseUrl)
        assertTrue(switchedTo.last() == "https://flaremo.kosx.ai")

        // 4. 移除当前激活实例后应自动回落到第二台实例
        controller.removeInstance("https://flaremo.kosx.ai")
        assertEquals("https://notes.example.com", controller.state.value.baseUrl)
        assertEquals(1, controller.state.value.instances.size)
    }

    @Test
    fun `并发 401 请求通过单飞锁只刷新一次令牌且全部重试成功`() = runTest {
        val store = InMemoryCredentialsStore().apply {
            save(
                InstanceCredentials(
                    baseUrl = "https://flaremo.kosx.ai",
                    accessToken = "old_access",
                    refreshToken = "old_refresh",
                    authMode = "device",
                ),
            )
        }
        val pairing = FakePairingApi(
            refreshedTokens = IssuedTokens(
                accessToken = "new_access",
                refreshToken = "new_refresh",
                expiresIn = 3600,
            ),
            refreshDelayMillis = 50L,
        )
        val instanceApi = object : InstanceApi {
            override suspend fun fetchInstanceInfo(baseUrl: String) = InstanceProbeResult.Legacy
            override suspend fun verifyAccessToken(baseUrl: String, accessToken: String) =
                TokenVerificationResult.Valid("tester")

            override suspend fun fetchTodayReview(
                credentials: InstanceCredentials,
                date: String,
                tzOffsetMinutes: Int,
            ): List<ReviewEntry>? {
                if (credentials.accessToken == "old_access") throw ApiError.Unauthorized()
                return listOf(
                    ReviewEntry(
                        memo = Memo(
                            id = "memos/rev-1",
                            content = "去年今天",
                            createdAt = "2025-12-20T04:00:00.000Z",
                            updatedAt = "2025-12-20T04:00:00.000Z",
                        ),
                        reason = "on_this_day",
                    ),
                )
            }

            override suspend fun markReview(
                credentials: InstanceCredentials,
                memoId: String,
                date: String,
                action: String,
            ): Boolean {
                if (credentials.accessToken == "old_access") throw ApiError.Unauthorized()
                return true
            }
        }
        val removedHosts = mutableListOf<String>()
        val controller = SyncController(
            database = database,
            credentialsStore = store,
            pairingClient = pairing,
            transportFactory = { creds ->
                object : SyncTransport {
                    override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage {
                        if (creds.accessToken == "old_access") throw ApiError.Unauthorized()
                        return SyncChangesPage(
                            changes = listOf(SyncChange(seq = 9, entity = "memo", entityId = "memos/9", op = "upsert")),
                            nextSeq = 9,
                        )
                    }

                    override suspend fun hydrate(request: HydrateRequest) = HydrateResponse()
                    override suspend fun push(request: PushRequest) = PushResponse(emptyList())
                }
            },
            instanceApi = instanceApi,
            onInstanceRemoved = { removedHosts += it },
            ioDispatcher = StandardTestDispatcher(testScheduler),
        )

        val syncTask = async { controller.runOnceNow() }
        val reviewTask = async { controller.fetchOnlineReviewDeck("2026-12-20", 480) }
        val results = awaitAll(syncTask, reviewTask)

        assertEquals(1, pairing.refreshCalls.size, "并发 401 只能调用一次 refresh，避免互相吊销令牌")
        assertEquals("new_access", store.load()?.accessToken)
        assertEquals("new_refresh", store.load()?.refreshToken)
        assertEquals(9, database.syncCursor().seq)
        val deck = results[1] as? List<*>
        assertEquals(1, deck?.size)

        controller.removeInstance("https://flaremo.kosx.ai")
        assertEquals(listOf("https://flaremo.kosx.ai"), removedHosts)
    }

    @Test
    fun `401 刷新遇到瞬时网络异常时保留网络提示而不误报凭据失效`() = runTest {
        val store = InMemoryCredentialsStore().apply {
            save(
                InstanceCredentials(
                    baseUrl = "https://flaremo.kosx.ai",
                    accessToken = "expired_access",
                    refreshToken = "valid_refresh",
                    authMode = "device",
                ),
            )
        }
        val offlinePairing = object : DevicePairingApi {
            override suspend fun start(baseUrl: String, clientName: String, clientType: String, scopes: List<String>) =
                error("unused")

            override suspend fun poll(baseUrl: String, deviceCode: String) = TokenPollResult.Pending

            override suspend fun refresh(baseUrl: String, refreshToken: String): IssuedTokens {
                throw ApiError.Retryable("连接超时，请检查网络后重试")
            }
        }
        val controller = SyncController(
            database = database,
            credentialsStore = store,
            pairingClient = offlinePairing,
            transportFactory = {
                object : SyncTransport {
                    override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage =
                        throw ApiError.Unauthorized()

                    override suspend fun hydrate(request: HydrateRequest) = HydrateResponse()
                    override suspend fun push(request: PushRequest) = PushResponse(emptyList())
                }
            },
            ioDispatcher = StandardTestDispatcher(testScheduler),
        )

        controller.runOnceNow()

        val error = controller.state.value.lastError.orEmpty()
        assertTrue(error.contains("超时"), "瞬时网络错误不应被误报为凭据失效，实际：$error")
        assertFalse(error.contains("凭据已失效"))
    }

    @Test
    fun `同步进行中移除实例不会把已移除实例的旧凭据或状态写回`() = runTest {
        val store = InMemoryCredentialsStore().apply {
            save(
                InstanceCredentials(
                    baseUrl = "https://flaremo.kosx.ai",
                    accessToken = "old_access",
                    refreshToken = "old_refresh",
                    authMode = "device",
                ),
            )
        }
        val pairing = FakePairingApi(
            refreshedTokens = IssuedTokens(accessToken = "stale_rotated", refreshToken = "stale_rt", expiresIn = 3600),
            refreshDelayMillis = 100L,
        )
        val controller = SyncController(
            database = database,
            credentialsStore = store,
            pairingClient = pairing,
            transportFactory = {
                object : SyncTransport {
                    override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage {
                        delay(50L)
                        throw ApiError.Unauthorized()
                    }

                    override suspend fun hydrate(request: HydrateRequest) = HydrateResponse()
                    override suspend fun push(request: PushRequest) = PushResponse(emptyList())
                }
            },
            ioDispatcher = StandardTestDispatcher(testScheduler),
        )

        controller.syncNow(this)
        delay(20L)
        controller.removeInstance("https://flaremo.kosx.ai")
        advanceUntilIdle()

        assertFalse(controller.state.value.connected)
        assertNull(controller.state.value.baseUrl)
        assertNull(store.load(), "移除实例后进行中的刷新不得把旧凭据写回存储")
    }
}

private class InMemoryCredentialsStore : CredentialsStore {
    private val map = LinkedHashMap<String, InstanceCredentials>()
    private var active: String? = null

    override fun load(): InstanceCredentials? = active?.let { map[it] } ?: map.values.firstOrNull()

    override fun save(credentials: InstanceCredentials) {
        val url = credentials.normalizedBaseUrl
        map[url] = credentials.copy(baseUrl = url)
        active = url
    }

    override fun clear() {
        map.clear()
        active = null
    }

    override fun listAll(): List<InstanceCredentials> = map.values.toList()

    override fun selectActive(baseUrl: String): InstanceCredentials? {
        val key = InstanceUrls.normalize(baseUrl) ?: return null
        val found = map[key] ?: return null
        active = key
        return found
    }

    override fun remove(baseUrl: String) {
        val key = InstanceUrls.normalize(baseUrl) ?: return
        map.remove(key)
        if (active == key) {
            active = map.keys.firstOrNull()
        }
    }
}

private class FakePairingApi(
    private val refreshedTokens: IssuedTokens = IssuedTokens(accessToken = "refreshed"),
    private val refreshDelayMillis: Long = 0L,
) : DevicePairingApi {
    val refreshCalls = mutableListOf<String>()

    override suspend fun start(
        baseUrl: String,
        clientName: String,
        clientType: String,
        scopes: List<String>,
    ): DeviceAuthorization = DeviceAuthorization(
        deviceCode = "dev_1",
        userCode = "ABCD-EFGH",
        verificationUri = "$baseUrl/connect",
    )

    override suspend fun poll(baseUrl: String, deviceCode: String): TokenPollResult =
        TokenPollResult.Pending

    override suspend fun refresh(baseUrl: String, refreshToken: String): IssuedTokens {
        if (refreshDelayMillis > 0L) delay(refreshDelayMillis)
        refreshCalls += refreshToken
        return refreshedTokens
    }
}

private class FakeInstanceApi(
    private val validTokens: Set<String>,
) : InstanceApi {
    override suspend fun fetchInstanceInfo(baseUrl: String): InstanceProbeResult =
        InstanceProbeResult.Available(
            InstanceInfo(
                version = "0.33.0",
                apiVersions = listOf("app-v1"),
                capabilities = InstanceCapabilities(syncChanges = 1, syncHydrate = 1, softDeleteTombstone = 1),
            ),
        )

    override suspend fun verifyAccessToken(
        baseUrl: String,
        accessToken: String,
    ): TokenVerificationResult = if (accessToken in validTokens) {
        TokenVerificationResult.Valid(accountLabel = "tester")
    } else {
        TokenVerificationResult.Invalid("访问令牌无效")
    }

    override suspend fun markReview(
        credentials: InstanceCredentials,
        memoId: String,
        date: String,
        action: String,
    ): Boolean = true
}
