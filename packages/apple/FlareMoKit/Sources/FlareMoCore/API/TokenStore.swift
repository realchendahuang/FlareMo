import Foundation
import Security

/// 本文件负责：凭据的持久化抽象与 Keychain 实现。
///
/// 设计（`docs/agent-access-design.md` §6 / §8）：
/// - 一个实例一份凭据：access token（14 天）+ refresh token（90 天，**每次刷新轮换**）
///   + access 过期时间 + 实例 baseURL + 显示用客户端名；
/// - 凭据只存客户端安全存储（macOS/iOS = Keychain），不写日志、不进 UserDefaults；
/// - 协议 `TokenStoring` 抽出来，单测用内存 fake，**绝不碰真钥匙串**（会弹授权窗口，
///   CI / 无人值守环境直接卡住）。
///
/// 为什么手写 `SecItem` 而不引第三方：§5.3 的依赖白名单里 Keychain 只有 Valet
/// （可选替代）；这里只有 100 行读写，自己封装可以少一个依赖，也能精确控制
/// `kSecAttrAccessible`。
/// 认证模式：设备配对码（带可轮换 refresh token）或手动粘贴 PAT（直连 Bearer，无 refresh）。
public enum AuthMode: String, Codable, Sendable, Hashable {
    case device
    case pat
}

public struct StoredCredentials: Codable, Sendable, Hashable, Identifiable {
    /// 实例唯一标识（默认取归一化后的 `baseURL.absoluteString`）。
    public var id: String
    /// 用户给实例起的别名（为空时界面展示 host）。
    public var alias: String?
    /// 认证模式（默认 `.device`，兼容 v1 凭据 JSON）。
    public var authMode: AuthMode
    /// 实例根地址（配对时填写，末尾无斜杠）。
    public var baseURL: URL
    public var accessToken: String
    public var refreshToken: String
    /// access token 的过期时刻（本地时钟）。PAT 模式用 `.distantFuture`。
    public var accessExpiresAt: Date
    /// 服务端返回的 `scope` 原样保存（`"notes"` / `"notes admin"`）。
    public var scope: String?
    /// 「谁连了我的库」在客户端侧的显示名（服务端 `client_name`）。
    public var clientName: String?

    public init(
        id: String? = nil,
        alias: String? = nil,
        authMode: AuthMode = .device,
        baseURL: URL,
        accessToken: String,
        refreshToken: String,
        accessExpiresAt: Date,
        scope: String? = nil,
        clientName: String? = nil
    ) {
        self.id = id ?? baseURL.absoluteString
        self.alias = alias
        self.authMode = authMode
        self.baseURL = baseURL
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.accessExpiresAt = accessExpiresAt
        self.scope = scope
        self.clientName = clientName
    }

    private enum CodingKeys: String, CodingKey {
        case id, alias, authMode, baseURL, accessToken, refreshToken, accessExpiresAt, scope, clientName
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let baseURL = try c.decode(URL.self, forKey: .baseURL)
        self.baseURL = baseURL
        self.id = try c.decodeIfPresent(String.self, forKey: .id) ?? baseURL.absoluteString
        self.alias = try c.decodeIfPresent(String.self, forKey: .alias)
        self.authMode = try c.decodeIfPresent(AuthMode.self, forKey: .authMode) ?? .device
        self.accessToken = try c.decode(String.self, forKey: .accessToken)
        self.refreshToken = try c.decodeIfPresent(String.self, forKey: .refreshToken) ?? ""
        self.accessExpiresAt = try c.decode(Date.self, forKey: .accessExpiresAt)
        self.scope = try c.decodeIfPresent(String.self, forKey: .scope)
        self.clientName = try c.decodeIfPresent(String.self, forKey: .clientName)
    }

    /// 展示名：优先用户别名，回落域名。
    public var displayTitle: String {
        if let alias = alias?.trimmingCharacters(in: .whitespacesAndNewlines), !alias.isEmpty {
            return alias
        }
        return baseURL.host ?? baseURL.absoluteString
    }

    /// 本地库目录安全后缀：按实例 ID 稳定哈希，避免多实例数据混库。
    public var storageSlug: String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))
        let cleaned = id.unicodeScalars.map { allowed.contains($0) ? Character($0) : "-" }
        let collapsed = String(cleaned)
            .replacingOccurrences(of: "--+", with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))
        return collapsed.isEmpty ? "default" : String(collapsed.prefix(64))
    }

    /// access token 是否还「够用」：PAT 永不走 refresh；设备令牌剩余有效期大于 `leeway` 秒。
    public func isAccessTokenFresh(now: Date = Date(), leeway: TimeInterval = 60) -> Bool {
        if authMode == .pat || refreshToken.isEmpty {
            return true
        }
        return accessExpiresAt.timeIntervalSince(now) > leeway
    }
}

/// 多实例凭据集合（v2 存储形态，首次读取自动兼容 v1 单实例 JSON）。
public struct MultiInstanceCredentials: Codable, Sendable, Hashable {
    public var version: Int
    public var activeId: String?
    public var instances: [StoredCredentials]

    public init(version: Int = 2, activeId: String? = nil, instances: [StoredCredentials] = []) {
        self.version = version
        self.activeId = activeId
        self.instances = instances
    }

    public var active: StoredCredentials? {
        if let activeId, let match = instances.first(where: { $0.id == activeId }) {
            return match
        }
        return instances.first
    }

    public mutating func upsert(_ credentials: StoredCredentials, activate: Bool = true) {
        if let idx = instances.firstIndex(where: { $0.id == credentials.id }) {
            instances[idx] = credentials
        } else {
            instances.append(credentials)
        }
        if activate || activeId == nil {
            activeId = credentials.id
        }
    }

    public mutating func remove(id: String) {
        instances.removeAll { $0.id == id }
        if activeId == id {
            activeId = instances.first?.id
        }
    }
}

/// 凭据存储抽象。真实实现是 `KeychainTokenStore`；单测注入内存 fake。
public protocol TokenStoring: Sendable {
    func load() async throws -> StoredCredentials?
    func save(_ credentials: StoredCredentials) async throws
    func clear() async throws
}

/// 多实例扩展协议：未实现它的测试 fake 仍通过默认桥接无缝工作。
public protocol MultiInstanceTokenStoring: TokenStoring {
    func loadAll() async throws -> MultiInstanceCredentials
    func saveAll(_ collection: MultiInstanceCredentials) async throws
}

/// Keychain 实现：`kSecClassGenericPassword` + service/account 定位一条凭据。
///
/// - `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`：设备解锁过一次后可读
///   （后台同步需要），**不随 iCloud Keychain 同步**（凭据是单设备授权，不是账号级）。
/// - 单测不实例化它（构造本身不碰 Keychain，但 load/save 会），只保证编译通过与
///   `StoredCredentials` 的 Codable 保真。
public struct KeychainTokenStore: MultiInstanceTokenStoring {
    public let service: String
    public let account: String

    public init(
        service: String = "app.flaremo.credentials",
        account: String = "default"
    ) {
        self.service = service
        self.account = account
    }

    public func load() async throws -> StoredCredentials? {
        try await loadAll().active
    }

    public func save(_ credentials: StoredCredentials) async throws {
        var collection = (try? await loadAll()) ?? MultiInstanceCredentials()
        collection.upsert(credentials, activate: true)
        try await saveAll(collection)
    }

    public func clear() async throws {
        var collection = (try? await loadAll()) ?? MultiInstanceCredentials()
        if let active = collection.active {
            collection.remove(id: active.id)
        }
        if collection.instances.isEmpty {
            try deleteItem()
        } else {
            try await saveAll(collection)
        }
    }

    public func loadAll() async throws -> MultiInstanceCredentials {
        var query = baseQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        switch status {
        case errSecSuccess:
            guard let data = item as? Data else { throw TokenStoreError.invalidPayload }
            return try Self.decodeCollection(from: data)
        case errSecItemNotFound:
            return MultiInstanceCredentials()
        default:
            throw TokenStoreError.keychainStatus(status)
        }
    }

    public func saveAll(_ collection: MultiInstanceCredentials) async throws {
        if collection.instances.isEmpty {
            try deleteItem()
            return
        }
        let data: Data
        do {
            data = try Self.encoder.encode(collection)
        } catch {
            throw TokenStoreError.invalidPayload
        }
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]

        let updateStatus = SecItemUpdate(baseQuery as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecSuccess {
            return
        }
        guard updateStatus == errSecItemNotFound else {
            throw TokenStoreError.keychainStatus(updateStatus)
        }

        var addQuery = baseQuery
        addQuery.merge(attributes) { _, new in new }
        let addStatus = SecItemAdd(addQuery as CFDictionary, nil)
        guard addStatus == errSecSuccess else {
            throw TokenStoreError.keychainStatus(addStatus)
        }
    }

    /// 供单测校验 v1 单实例 JSON → v2 多实例集合的无损解码。
    public static func decodeCollection(from data: Data) throws -> MultiInstanceCredentials {
        if let v2 = try? decoder.decode(MultiInstanceCredentials.self, from: data) {
            return v2
        }
        do {
            let v1 = try decoder.decode(StoredCredentials.self, from: data)
            return MultiInstanceCredentials(version: 2, activeId: v1.id, instances: [v1])
        } catch {
            throw TokenStoreError.invalidPayload
        }
    }

    // MARK: - 内部

    private func deleteItem() throws {
        let status = SecItemDelete(baseQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw TokenStoreError.keychainStatus(status)
        }
    }

    private var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    private static var encoder: JSONEncoder {
        let encoder = JSONEncoder()
        // 凭据本身是 JSON 文本存在 Keychain 里；ISO-8601 方便出问题时人工查看。
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }

    private static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }
}
