package dev.flaremo.android

import android.app.Application
import dev.flaremo.core.network.DevicePairingClient
import dev.flaremo.core.network.HttpSyncTransport
import dev.flaremo.core.network.InstanceClient
import dev.flaremo.core.network.createFlareMoHttpClient
import dev.flaremo.core.sync.SyncController
import io.ktor.client.HttpClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/**
 * 应用级生命周期容器：
 * 持有跨配置变更（横竖屏旋转、系统深浅色切换、多窗口缩放）复用的 SQLite 工作区、Ktor Client 与 [SyncController]，
 * 避免 `Activity` 重建时打断配对/同步或反复开关数据库连接。
 */
class FlareMoApplication : Application() {
    val syncScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val credentialsStore: AndroidCredentialsStore by lazy {
        AndroidCredentialsStore(applicationContext)
    }

    val workspaces: AndroidWorkspaceManager by lazy {
        AndroidWorkspaceManager(
            context = applicationContext,
            initialBaseUrl = credentialsStore.load()?.normalizedBaseUrl,
        )
    }

    val httpClient: HttpClient by lazy {
        createFlareMoHttpClient()
    }

    val sync: SyncController by lazy {
        SyncController(
            database = workspaces.activeDatabase(),
            credentialsStore = credentialsStore,
            pairingClient = DevicePairingClient(httpClient),
            transportFactory = { credentials -> HttpSyncTransport(httpClient, credentials) },
            defaultClientName = "FlareMo Android",
            instanceApi = InstanceClient(httpClient),
            databaseProvider = { workspaces.activeDatabase() },
            onInstanceChanged = { nextBaseUrl -> workspaces.switchToInstance(nextBaseUrl) },
            onInstanceRemoved = { removedBaseUrl -> workspaces.removeInstance(removedBaseUrl) },
            ioDispatcher = Dispatchers.IO,
        )
    }
}
