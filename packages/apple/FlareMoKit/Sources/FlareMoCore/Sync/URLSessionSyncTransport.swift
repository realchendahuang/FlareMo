import Foundation

/// 真实的同步传输层：`URLSession` + `URLRequest`。
///
/// 与 `SyncTransport` 分开的理由：引擎单测用假传输层，这里只测「请求怎么造、响应怎么解」，
/// 不把一个活的实例塞进单测（那会让测试依赖后端是否在跑）。
///
/// 线格式以 `docs/native-clients.md` §4.4 为准，并且和真实后端的响应对齐过
/// （下面的单测夹具就是后端实际吐出来的 JSON）。
public struct SyncHTTPConfiguration: Sendable {
    public var baseURL: URL
    /// 取 access token。
    public var accessToken: @Sendable () async throws -> String
    /// 收到 401 时强制刷新令牌并返回新 token（可选；未设置时直接抛 `.unauthorized`）。
    public var onUnauthorizedRefresh: (@Sendable () async throws -> String)?
    public var session: URLSession

    public init(
        baseURL: URL,
        accessToken: @escaping @Sendable () async throws -> String,
        onUnauthorizedRefresh: (@Sendable () async throws -> String)? = nil,
        session: URLSession = .shared
    ) {
        self.baseURL = baseURL
        self.accessToken = accessToken
        self.onUnauthorizedRefresh = onUnauthorizedRefresh
        self.session = session
    }
}

public struct URLSessionSyncTransport: SyncTransport {
    private let configuration: SyncHTTPConfiguration

    public init(configuration: SyncHTTPConfiguration) {
        self.configuration = configuration
    }

    // MARK: 拉

    public func fetchChanges(since: Int, limit: Int) async throws -> SyncChangesPage {
        var components = URLComponents(
            url: configuration.baseURL.appendingPathComponent("api/app/sync/changes"),
            resolvingAgainstBaseURL: false
        )
        components?.queryItems = [
            URLQueryItem(name: "since", value: String(since)),
            URLQueryItem(name: "limit", value: String(limit)),
        ]
        guard let url = components?.url else { throw SyncError.retryable("URL 组合失败") }
        let data = try await send(URLRequest(url: url), method: "GET", allowNotFoundFailure: false)
        return try Self.decoder.decode(SyncChangesPage.self, from: data)
    }

    // MARK: 补正文

    public func hydrate(_ request: HydrateRequest) async throws -> HydrateResponse {
        var urlRequest = URLRequest(
            url: configuration.baseURL.appendingPathComponent("api/app/sync/hydrate")
        )
        urlRequest.httpMethod = "POST"
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        urlRequest.httpBody = try Self.encoder.encode(request)
        let data = try await send(urlRequest, method: "POST", allowNotFoundFailure: false)
        return try Self.decoder.decode(HydrateResponse.self, from: data)
    }

    // MARK: 推

    /// 上送走的是既有 REST 端点（§4.4 表里没有批量的 `/sync/push`）：
    /// create → `POST /api/app/memos`，update/delete → `PATCH /api/app/memos/:id`。
    ///
    /// 逐条发而不是批量，是服务端的现状；等它有批量端点再换，引擎侧的接口不变。
    public func push(_ request: PushRequest) async throws -> PushResponse {
        var results: [PushResult] = []
        for operation in request.operations {
            let result = try await pushOne(operation)
            results.append(result)
        }
        return PushResponse(results: results)
    }

    private func pushOne(_ operation: PushOperation) async throws -> PushResult {
        if operation.entity == "relation" {
            return try await pushCommentRelation(operation)
        }
        let memoPath = "api/app/memos"
        var urlRequest: URLRequest
        switch operation.op {
        case "create":
            urlRequest = URLRequest(url: configuration.baseURL.appendingPathComponent(memoPath))
            urlRequest.httpMethod = "POST"
            urlRequest.httpBody = try Self.encoder.encode(operation.payload)
        case "update", "delete":
            let bareID = MemoStore.bareID(operation.entityId)
            let isHardDelete: Bool = {
                guard operation.op == "delete", case let .bool(flag) = operation.payload["hard"] else {
                    return false
                }
                return flag
            }()
            if isHardDelete {
                var components = URLComponents(
                    url: configuration.baseURL.appendingPathComponent("\(memoPath)/\(bareID)"),
                    resolvingAgainstBaseURL: false
                )
                components?.queryItems = [URLQueryItem(name: "hard", value: "true")]
                guard let url = components?.url else {
                    throw SyncError.retryable("URL 组合失败")
                }
                urlRequest = URLRequest(url: url)
                urlRequest.httpMethod = "DELETE"
            } else {
                urlRequest = URLRequest(
                    url: configuration.baseURL.appendingPathComponent("\(memoPath)/\(bareID)")
                )
                urlRequest.httpMethod = "PATCH"
                var body = operation.payload
                if let expected = operation.expectedVersion {
                    // 服务端能力位 `optimistic_lock` 为 0 时忽略这个字段（§4.6），不会报错。
                    body["expected_version"] = .int(expected)
                }
                if operation.op == "delete" {
                    body["status"] = .string("trashed")
                }
                urlRequest.httpBody = try Self.encoder.encode(body)
            }
        default:
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "error",
                version: nil,
                message: "不支持的操作：\(operation.op)",
                serverMemo: nil
            )
        }
        if urlRequest.httpBody != nil {
            urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        do {
            let data = try await send(urlRequest, method: urlRequest.httpMethod ?? "POST")
            let memo = try? Self.decoder.decode(RemoteMemo.self, from: data)
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "applied",
                version: memo?.version,
                message: nil,
                serverMemo: memo
            )
        } catch is CancellationError {
            throw CancellationError()
        } catch SyncError.unauthorized {
            throw SyncError.unauthorized
        } catch let SyncHTTPFailure.status(code, _) where code == 404 && operation.op == "delete" {
            // 服务端已彻底删除该记录：视为幂等完成，避免无限退避重试。
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "applied",
                version: nil,
                message: nil,
                serverMemo: nil
            )
        } catch let SyncHTTPFailure.status(code, data) where code == 409 {
            // 冲突：服务端带回最新正文时用它覆盖本地（LWW）。
            let memo = try? Self.decoder.decode(RemoteMemo.self, from: data)
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "conflict",
                version: memo?.version,
                message: nil,
                serverMemo: memo
            )
        } catch {
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "error",
                version: nil,
                message: String(describing: error),
                serverMemo: nil
            )
        }
    }

    private func pushCommentRelation(_ operation: PushOperation) async throws -> PushResult {
        guard operation.op == "create",
              case let .string(parentID) = operation.payload["parent_memo_id"] ?? operation.payload["related_memo_id"],
              case let .string(content) = operation.payload["content"]
        else {
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "error",
                version: nil,
                message: "不支持的关系操作：\(operation.op)",
                serverMemo: nil
            )
        }
        let bareParent = MemoStore.bareID(parentID)
        var urlRequest = URLRequest(
            url: configuration.baseURL.appendingPathComponent("api/app/memos/\(bareParent)/comments")
        )
        urlRequest.httpMethod = "POST"
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var body: [String: JSONValue] = ["content": .string(content)]
        if let clientId = operation.clientId, !clientId.isEmpty {
            body["client_id"] = .string(clientId)
        }
        urlRequest.httpBody = try Self.encoder.encode(body)
        do {
            let data = try await send(urlRequest, method: "POST")
            let serverID = Self.extractCreatedCommentID(from: data)
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "applied",
                version: nil,
                message: nil,
                serverMemo: nil,
                serverEntityId: serverID
            )
        } catch is CancellationError {
            throw CancellationError()
        } catch SyncError.unauthorized {
            throw SyncError.unauthorized
        } catch {
            return PushResult(
                idempotencyKey: operation.idempotencyKey,
                status: "error",
                version: nil,
                message: String(describing: error),
                serverMemo: nil
            )
        }
    }

    // MARK: 公共

    private func send(
        _ request: URLRequest,
        method: String,
        allowRefreshRetry: Bool = true,
        overrideToken: String? = nil,
        allowNotFoundFailure: Bool = true
    ) async throws -> Data {
        var request = request
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let token: String
        if let overrideToken {
            token = overrideToken
        } else {
            do {
                token = try await configuration.accessToken()
            } catch is CancellationError {
                throw CancellationError()
            } catch FlareMoAPIError.unauthorized, FlareMoAPIError.notAuthenticated {
                throw SyncError.unauthorized
            } catch {
                throw SyncError.retryable(String(describing: error))
            }
        }
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await configuration.session.data(for: request)
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw SyncError.retryable(String(describing: error))
        }
        guard let http = response as? HTTPURLResponse else {
            throw SyncError.retryable("非 HTTP 响应")
        }
        switch http.statusCode {
        case 200..<300:
            return data
        case 401:
            if allowRefreshRetry, let refresh = configuration.onUnauthorizedRefresh {
                do {
                    let freshToken = try await refresh()
                    return try await send(
                        request,
                        method: method,
                        allowRefreshRetry: false,
                        overrideToken: freshToken,
                        allowNotFoundFailure: allowNotFoundFailure
                    )
                } catch is CancellationError {
                    throw CancellationError()
                } catch FlareMoAPIError.unauthorized, FlareMoAPIError.notAuthenticated, SyncError.unauthorized {
                    throw SyncError.unauthorized
                } catch {
                    // 断网/超时导致的刷新失败属于瞬态错误，绝不能误判成「凭证已失效」。
                    throw SyncError.retryable(String(describing: error))
                }
            }
            throw SyncError.unauthorized
        case 403:
            throw SyncError.unauthorized
        case 410:
            throw SyncError.cursorExpired
        case 404:
            if allowNotFoundFailure {
                throw SyncHTTPFailure.status(404, data)
            }
            throw SyncError.retryable("HTTP 404")
        case 409:
            throw SyncHTTPFailure.status(409, data)
        default:
            throw SyncError.retryable("HTTP \(http.statusCode)")
        }
    }

    /// 解析 `POST /api/app/memos/:parentId/comments` 返回的服务端评论 ID（兼容 `name` / `id` / `memo.name` / `memo.id`）。
    static func extractCreatedCommentID(from data: Data) -> String? {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        if let name = object["name"] as? String, !name.isEmpty {
            return MemoStore.canonicalID(name)
        }
        if let id = object["id"] as? String, !id.isEmpty {
            return MemoStore.canonicalID(id)
        }
        if let nested = object["memo"] as? [String: Any] {
            if let name = nested["name"] as? String, !name.isEmpty {
                return MemoStore.canonicalID(name)
            }
            if let id = nested["id"] as? String, !id.isEmpty {
                return MemoStore.canonicalID(id)
            }
        }
        return nil
    }

    static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    static var encoder: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }
}

/// 需要把响应体带出去的内部错误（409 冲突时服务端会回最新正文）。
enum SyncHTTPFailure: Error {
    case status(Int, Data)
}
