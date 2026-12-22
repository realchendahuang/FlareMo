import FlareMoCore
import Foundation
import Observation
import SwiftUI

/// 把「连上实例 + 多实例切换 + 同步 + 在线回顾」收在一个对象里，界面只读它的状态。
///
/// 设计上刻意不做成后台守护进程：v1 只在 App 前台跑（进入后台就停），
/// 与 §4.10「不挂长连接、靠推送唤醒 + pull」一致。
@MainActor
@Observable
public final class FMSyncCoordinator {
    /// 当前连接/同步状态机。
    public enum State: Equatable {
        /// 没有连接任何实例
        case disconnected
        /// 正在向实例申请配对码或验证 PAT
        case requestingCode
        /// 已经拿到配对码，等用户在浏览器里确认
        case awaitingApproval(userCode: String, verificationURL: URL)
        /// 已连接，空闲
        case idle
        case syncing
        case failed(String)
    }

    public private(set) var state: State = .disconnected
    public private(set) var lastSyncedAt: Date?
    /// 上次同步摘要（拉了/推了多少条），界面上给一行说明。
    public private(set) var lastSummary: String?
    /// 已连接的当前实例地址（来自 Keychain 里的凭据）。
    public private(set) var instanceURL: URL?
    /// 当前激活实例凭据。
    public private(set) var activeInstance: StoredCredentials?
    /// 已保存的全部实例列表（支持具名切换，不做聚合视图）。
    public private(set) var instances: [StoredCredentials] = []
    /// 服务端上报的版本号（来自 `/api/app/instance` 或 `/api/app/health`）。
    public private(set) var instanceVersion: String?
    /// 连接切换时回调给 `FMAppModel`，用于隔离切换本地 SQLite 库（async 保证切库完成再重建同步引擎，零竞态）。
    public var onActiveInstanceChanged: ((StoredCredentials?) async -> Void)?

    private var database: AppDatabase?
    private let credentialStore: any TokenStoring
    private var engine: SyncEngine?
    private var apiClient: FlareMoAPIClient?
    // `FlareMoCore` 里有个 `struct Task`（服务端 tasks 表），会遮蔽 `_Concurrency.Task`。
    private var autoSyncTask: _Concurrency.Task<Void, Never>?
    private var pairingTask: _Concurrency.Task<Void, Never>?
    private var hasRestoredOnce = false
    private var isForegroundActive = true

    /// 自动同步间隔。30 秒是成本与实时性的平衡（§9 成本模型）。
    private static let autoSyncInterval: Duration = .seconds(30)

    public init(database: AppDatabase?, credentialStore: any TokenStoring = KeychainTokenStore()) {
        self.database = database
        self.credentialStore = credentialStore
    }

    /// 供 `FMAppModel` 在切换实例本地库后重新绑定同步引擎。
    public func rebindDatabase(_ newDatabase: AppDatabase?) async {
        self.database = newDatabase
        if let active = activeInstance {
            await configureEngine(baseURL: active.baseURL)
        } else {
            engine = nil
        }
    }

    // MARK: - 启动时恢复

    /// App 启动时调：Keychain 里有凭据就直接进入可同步状态。
    public func restoreSession() async {
        guard !hasRestoredOnce else { return }
        hasRestoredOnce = true
        await reloadSavedInstances(notifySwitch: true)
        if let active = activeInstance {
            if onActiveInstanceChanged == nil {
                await configureEngine(baseURL: active.baseURL)
            }
            state = .idle
            startAutoSync()
            if let caps = try? await apiClient?.instance() {
                instanceVersion = caps.version
            }
        } else {
            state = .disconnected
        }
    }

    // MARK: - 配对码连接（RFC 8628）

    /// 用户填完实例地址点「连接」：申请配对码并开始轮询。
    public func connect(instanceURL rawInput: String, alias: String? = nil) {
        pairingTask?.cancel()
        state = .requestingCode
        pairingTask = _Concurrency.Task { [weak self] in
            guard let self else { return }
            do {
                let normalizedURL = try FlareMoAPIClient.normalizeUserInputURL(rawInput)
                let client = FlareMoAPIClient(
                    baseURL: normalizedURL,
                    credentialStore: credentialStore
                )
                // 先探一下是不是 FlareMo 实例：地址填错了要立刻告诉用户。
                let capabilities = try await client.instance()
                instanceVersion = capabilities.version

                let deviceClient = DeviceAuthorizationClient(baseURL: client.baseURL)
                let authorization = try await deviceClient.start(
                    clientName: Self.clientName,
                    clientType: .device,
                    scopes: ["notes"]
                )
                state = .awaitingApproval(
                    userCode: authorization.userCode,
                    verificationURL: authorization.verificationURIComplete
                )

                let tokens = try await deviceClient.poll(authorization)
                var saved = try await client.savePairing(tokens, clientName: Self.clientName)
                let trimmedAlias = alias?.trimmingCharacters(in: .whitespacesAndNewlines)
                if let trimmedAlias, !trimmedAlias.isEmpty {
                    saved.alias = trimmedAlias
                    try await credentialStore.save(saved)
                }
                await activateCredentials(saved)
                await syncNow()
            } catch is CancellationError {
                // 用户主动取消，状态由 cancelPairing 重置
            } catch let error as DeviceAuthorizationError {
                state = .failed(Self.describe(error))
            } catch let error as FlareMoAPIError {
                state = .failed(Self.describe(error))
            } catch {
                state = .failed("无法连接实例：\(error.localizedDescription)")
            }
        }
    }

    // MARK: - PAT 直连兼容（服务端 pat_grant: 0，PAT 直接作 Bearer）

    /// 使用手动粘贴的 PAT（`memos_pat_...`）验证并连接实例。
    public func connectWithPAT(instanceURL rawInput: String, token rawToken: String, alias: String? = nil) async -> Bool {
        pairingTask?.cancel()
        state = .requestingCode
        do {
            let normalizedURL = try FlareMoAPIClient.normalizeUserInputURL(rawInput)
            let client = FlareMoAPIClient(
                baseURL: normalizedURL,
                credentialStore: credentialStore
            )
            let trimmedAlias = alias?.trimmingCharacters(in: .whitespacesAndNewlines)
            let (saved, health) = try await client.connectWithPAT(
                rawToken,
                alias: (trimmedAlias?.isEmpty == false) ? trimmedAlias : nil,
                clientName: Self.clientName
            )
            instanceVersion = health.version
            await activateCredentials(saved)
            await syncNow()
            return true
        } catch let error as FlareMoAPIError {
            state = .failed(Self.describe(error))
            return false
        } catch {
            state = .failed("无法验证访问令牌：\(error.localizedDescription)")
            return false
        }
    }

    /// 用户放弃配对。
    public func cancelPairing() {
        pairingTask?.cancel()
        pairingTask = nil
        state = activeInstance == nil ? .disconnected : .idle
    }

    /// 清除连接面板内的上一次瞬态报错（例如切换「配对码 / 访问令牌」模式时）。
    public func clearTransientError() {
        if case .failed = state {
            state = activeInstance == nil ? .disconnected : .idle
        }
    }

    /// 响应 App 前后台生命周期：退后台/非活跃立刻停止 30s 轮询，回到前台恢复并触发一次增量同步。
    public func handleScenePhase(_ phase: ScenePhase) {
        switch phase {
        case .active:
            let wasBackgrounded = !isForegroundActive
            isForegroundActive = true
            guard activeInstance != nil else { return }
            if autoSyncTask == nil {
                startAutoSync()
            }
            if wasBackgrounded {
                _Concurrency.Task { [weak self] in
                    await self?.syncNow()
                }
            }
        case .inactive, .background:
            isForegroundActive = false
            pauseAutoSync()
        @unknown default:
            isForegroundActive = false
            pauseAutoSync()
        }
    }

    /// 暂停自动同步定时循环（退后台或测试用）。
    public func pauseAutoSync() {
        autoSyncTask?.cancel()
        autoSyncTask = nil
    }

    /// 供单测/诊断观测：当前是否存在活跃自动同步循环。
    public var isAutoSyncRunning: Bool {
        autoSyncTask != nil
    }

    // MARK: - 多实例管理

    /// 切换当前激活实例（按实例隔离本地库，不做聚合视图）。
    public func switchInstance(id: String) async {
        guard let multi = credentialStore as? any MultiInstanceTokenStoring else { return }
        autoSyncTask?.cancel()
        autoSyncTask = nil
        do {
            var collection = try await multi.loadAll()
            guard let target = collection.instances.first(where: { $0.id == id }) else { return }
            collection.activeId = target.id
            try await multi.saveAll(collection)
            lastSyncedAt = nil
            lastSummary = nil
            instanceVersion = nil
            await activateCredentials(target)
            await syncNow()
        } catch {
            state = .failed("切换实例失败，请重试。")
        }
    }

    /// 重命名实例显示别名。
    public func renameInstance(id: String, alias: String) async {
        guard let multi = credentialStore as? any MultiInstanceTokenStoring else { return }
        let trimmed = alias.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            var collection = try await multi.loadAll()
            guard let index = collection.instances.firstIndex(where: { $0.id == id }) else { return }
            collection.instances[index].alias = trimmed.isEmpty ? nil : trimmed
            try await multi.saveAll(collection)
            instances = collection.instances
            activeInstance = collection.active
        } catch {
            state = .failed("重命名实例失败，请重试。")
        }
    }

    /// 移除指定实例凭据；若为当前实例则切到下一个已保存实例或回到未连接状态。
    public func removeInstance(id: String) async {
        if let multi = credentialStore as? any MultiInstanceTokenStoring {
            do {
                var collection = try await multi.loadAll()
                let removingActive = collection.active?.id == id
                collection.remove(id: id)
                try await multi.saveAll(collection)
                instances = collection.instances
                activeInstance = collection.active
                if removingActive {
                    autoSyncTask?.cancel()
                    autoSyncTask = nil
                    lastSyncedAt = nil
                    lastSummary = nil
                    instanceVersion = nil
                    if let next = collection.active {
                        instanceURL = next.baseURL
                        if let onActiveInstanceChanged {
                            await onActiveInstanceChanged(next)
                        } else {
                            await configureEngine(baseURL: next.baseURL)
                        }
                        state = .idle
                        if isForegroundActive { startAutoSync() }
                    } else {
                        engine = nil
                        apiClient = nil
                        instanceURL = nil
                        await onActiveInstanceChanged?(nil)
                        state = .disconnected
                    }
                }
            } catch {
                state = .failed("移除实例失败，请重试。")
            }
        } else {
            await disconnect()
        }
    }

    /// 断开当前实例：清 Keychain 当前凭据、停同步。
    public func disconnect() async {
        if let active = activeInstance {
            await removeInstance(id: active.id)
            return
        }
        autoSyncTask?.cancel()
        autoSyncTask = nil
        engine = nil
        apiClient = nil
        try? await credentialStore.clear()
        instances = []
        activeInstance = nil
        instanceURL = nil
        instanceVersion = nil
        lastSyncedAt = nil
        lastSummary = nil
        state = .disconnected
        await onActiveInstanceChanged?(nil)
    }

    // MARK: - 同步

    /// 手动/自动同步都走这里。并发调用会被 `syncing` 状态挡住（单写者）。
    public func syncNow() async {
        guard let engine else { return }
        if case .syncing = state { return }
        state = .syncing
        let summary = await engine.runOnce()
        if let errorKind = summary.pullErrorKind ?? summary.pushErrorKind {
            if errorKind == .cancelled {
                state = .idle
                return
            }
            state = .failed(Self.friendlySyncError(kind: errorKind))
            return
        }
        if let error = summary.pullError ?? summary.pushError {
            state = .failed(Self.friendlySyncError(raw: error))
            return
        }
        lastSyncedAt = .now
        lastSummary = Self.describe(summary)
        state = .idle
    }

    // MARK: - 在线今日回顾桥接

    public func fetchTodayReview(date: String, tzOffset: Int) async throws -> TodayReviewResponse? {
        guard let apiClient, activeInstance != nil else { return nil }
        return try await apiClient.todayReview(date: date, tzOffset: tzOffset)
    }

    public func markReview(memoId: String, date: String, action: ReviewMarkAction) async {
        guard let apiClient, activeInstance != nil else { return }
        try? await apiClient.markReview(memoId: memoId, date: date, action: action)
    }

    // MARK: - 内部

    private func reloadSavedInstances(notifySwitch: Bool) async {
        if let multi = credentialStore as? any MultiInstanceTokenStoring,
           let collection = try? await multi.loadAll()
        {
            instances = collection.instances
            activeInstance = collection.active
            instanceURL = collection.active?.baseURL
        } else if let single = try? await credentialStore.load() {
            instances = [single]
            activeInstance = single
            instanceURL = single.baseURL
        } else {
            instances = []
            activeInstance = nil
            instanceURL = nil
        }
        if notifySwitch {
            await onActiveInstanceChanged?(activeInstance)
        }
    }

    private func activateCredentials(_ credentials: StoredCredentials) async {
        await reloadSavedInstances(notifySwitch: false)
        activeInstance = credentials
        instanceURL = credentials.baseURL
        if !instances.contains(where: { $0.id == credentials.id }) {
            instances.append(credentials)
        }
        if let onActiveInstanceChanged {
            await onActiveInstanceChanged(credentials)
        } else {
            await configureEngine(baseURL: credentials.baseURL)
        }
        state = .idle
        if isForegroundActive {
            startAutoSync()
        }
    }

    private func startAutoSync() {
        autoSyncTask?.cancel()
        autoSyncTask = _Concurrency.Task { [weak self] in
            while !_Concurrency.Task.isCancelled {
                try? await _Concurrency.Task.sleep(for: Self.autoSyncInterval)
                guard !_Concurrency.Task.isCancelled else { return }
                await self?.syncNow()
            }
        }
    }

    private func configureEngine(baseURL: URL) async {
        let client = FlareMoAPIClient(
            baseURL: baseURL,
            credentialStore: credentialStore
        )
        self.apiClient = client
        guard let database else {
            self.engine = nil
            return
        }
        let transport = URLSessionSyncTransport(
            configuration: SyncHTTPConfiguration(
                baseURL: baseURL,
                accessToken: client.accessTokenProvider(),
                onUnauthorizedRefresh: {
                    try await client.tokenManager.forceRefresh().accessToken
                }
            )
        )
        engine = SyncEngine(database: database, transport: transport)
    }

    private static let clientName: String = {
        #if os(macOS)
            "FlareMo macOS"
        #else
            "FlareMo iOS"
        #endif
    }()

    private static func describe(_ error: DeviceAuthorizationError) -> String {
        switch error {
        case .denied: "配对请求已被拒绝，请重新发起连接。"
        case .expired: "配对码已过期，请重新获取。"
        case .timedOut: "等待浏览器确认超时，请重试。"
        case .network(let detail): "无法连接实例（\(detail)），请检查地址与网络。"
        }
    }

    private static func describe(_ error: FlareMoAPIError) -> String {
        switch error {
        case .invalidBaseURL:
            return "实例地址格式不正确，请输入完整域名（如 https://flaremo.kosx.ai）。"
        case .notAuthenticated:
            return "尚未连接实例，请先完成配对或填写访问令牌。"
        case .unauthorized:
            return "访问凭证无效或已失效，请重新配对或更换访问令牌。"
        case .notFound:
            return "实例未提供对应接口，请确认地址正确且服务端已升级。"
        case .server(let status, let message):
            return message.map { "服务端错误（\($0)），请稍后重试。" } ?? "服务端返回异常（HTTP \(status)），请稍后重试。"
        case .transport:
            return "网络连接失败，请检查网络或实例地址后重试。"
        case .decoding:
            return "实例响应格式不兼容，请确认该地址为 FlareMo 实例。"
        }
    }

    static func friendlySyncError(kind: SyncFailureKind) -> String {
        switch kind {
        case .unauthorized:
            return "登录凭证已失效，请在设置里重新连接实例。"
        case .retryable, .cursorExpired:
            return "网络不稳定，待同步记录已保存在本地，稍后将自动重试。"
        case .cancelled, .other:
            return "同步未完成，请检查网络后点击重试。"
        }
    }

    private static func friendlySyncError(raw: String) -> String {
        if raw.contains("unauthorized") {
            return friendlySyncError(kind: .unauthorized)
        }
        if raw.contains("retryable") {
            return friendlySyncError(kind: .retryable)
        }
        return friendlySyncError(kind: .other)
    }

    private static func describe(_ summary: SyncRunSummary) -> String {
        var parts: [String] = []
        if let pull = summary.pull, pull.applied > 0 {
            parts.append("拉取 \(pull.applied) 条")
        }
        if let push = summary.push {
            if push.applied > 0 { parts.append("上传 \(push.applied) 条") }
            if push.conflicts > 0 { parts.append("合并 \(push.conflicts) 条") }
            if push.retried > 0 { parts.append("待重试 \(push.retried) 条") }
        }
        return parts.isEmpty ? "已是最新" : parts.joined(separator: " · ")
    }
}
