package dev.flaremo.core.network

import io.ktor.client.HttpClient
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put

@Serializable
private data class MemoPushResponseDto(
    val name: String? = null,
    val id: String? = null,
    val content: String = "",
    val visibility: String = "private",
    val state: String? = null,
    val status: String? = null,
    val pinned: Boolean = false,
    val source: String = "device",
    @SerialName("client_id") val clientId: String? = null,
    val payload: JsonElement? = null,
    @SerialName("create_time") val createTime: String? = null,
    @SerialName("update_time") val updateTime: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("deleted_at") val deletedAt: String? = null,
    val version: Int = 1,
)

/**
 * 真实同步传输层：Ktor + HTTP。
 *
 * - `PATCH /api/app/memos/:id` / `DELETE /api/app/memos/:id?hard=true` / `POST /api/app/memos/:parentId/comments`
 *   均自动剥离 `memos/` 前缀，避免双前缀 404。
 */
class HttpSyncTransport(
    private val client: HttpClient,
    private val credentials: InstanceCredentials,
) : SyncTransport {
    private val baseUrl: String = credentials.normalizedBaseUrl
    private val authorization: String = "Bearer ${credentials.accessToken}"

    // MARK: 拉

    override suspend fun fetchChanges(since: Int, limit: Int): SyncChangesPage {
        val response = try {
            client.get("$baseUrl/api/app/sync/changes") {
                header(HttpHeaders.Authorization, authorization)
                parameter("since", since)
                parameter("limit", limit)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            throw ApiError.Retryable(NetworkErrorMessages.toUserMessage(error), error)
        }
        val body = readSuccessBody(response)
        return decodeOrThrow("changes") {
            FlareMoJson.decodeFromString(SyncChangesPage.serializer(), body)
        }
    }

    // MARK: 补正文

    override suspend fun hydrate(request: HydrateRequest): HydrateResponse {
        val response = try {
            client.post("$baseUrl/api/app/sync/hydrate") {
                header(HttpHeaders.Authorization, authorization)
                contentType(ContentType.Application.Json)
                setBody(FlareMoJson.encodeToString(HydrateRequest.serializer(), request))
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            throw ApiError.Retryable(NetworkErrorMessages.toUserMessage(error), error)
        }
        val body = readSuccessBody(response)
        return decodeOrThrow("hydrate") {
            FlareMoJson.decodeFromString(HydrateResponse.serializer(), body)
        }
    }

    // MARK: 推

    override suspend fun push(request: PushRequest): PushResponse {
        val results = request.operations.map { pushOne(it) }
        return PushResponse(results)
    }

    private suspend fun pushOne(operation: PushOperation): PushResult {
        return try {
            val memoPathId = operation.entityId.removePrefix("memos/")
            val response: HttpResponse = when (operation.op) {
                "create" -> client.post("$baseUrl/api/app/memos") {
                    header(HttpHeaders.Authorization, authorization)
                    contentType(ContentType.Application.Json)
                    setBody(operation.payload.toString())
                }
                "update", "delete" -> client.patch("$baseUrl/api/app/memos/$memoPathId") {
                    header(HttpHeaders.Authorization, authorization)
                    contentType(ContentType.Application.Json)
                    setBody(buildPatchBody(operation).toString())
                }
                "hard_delete" -> client.delete("$baseUrl/api/app/memos/$memoPathId") {
                    header(HttpHeaders.Authorization, authorization)
                    parameter("hard", "true")
                }
                "create_comment" -> {
                    val parentId = (operation.payload["parent_memo_id"] as? JsonPrimitive)?.contentOrNull
                        ?.removePrefix("memos/")
                        ?: return PushResult(
                            idempotencyKey = operation.idempotencyKey,
                            status = "error",
                            message = "缺少父记录 ID",
                        )
                    val body = buildJsonObject {
                        (operation.payload["content"] as? JsonPrimitive)?.contentOrNull?.let { put("content", it) }
                        (operation.payload["client_id"] as? JsonPrimitive)?.contentOrNull?.let { put("client_id", it) }
                    }
                    client.post("$baseUrl/api/app/memos/$parentId/comments") {
                        header(HttpHeaders.Authorization, authorization)
                        contentType(ContentType.Application.Json)
                        setBody(body.toString())
                    }
                }
                else -> return PushResult(
                    idempotencyKey = operation.idempotencyKey,
                    status = "error",
                    message = "不支持的操作：${operation.op}",
                )
            }

            val text = response.bodyAsText()
            when (response.status.value) {
                in 200..299 -> {
                    val memo = if (operation.op == "create_comment") {
                        parseMemoResponse(text, fallbackContent = (operation.payload["content"] as? JsonPrimitive)?.contentOrNull.orEmpty())
                    } else {
                        parseMemoResponse(text)
                    }
                    PushResult(
                        idempotencyKey = operation.idempotencyKey,
                        status = "applied",
                        version = memo?.version,
                        serverMemo = memo,
                    )
                }
                404 -> if (operation.op == "hard_delete") {
                    // 服务端已不存在该记录，彻底删除视为幂等完成
                    PushResult(idempotencyKey = operation.idempotencyKey, status = "applied")
                } else {
                    PushResult(
                        idempotencyKey = operation.idempotencyKey,
                        status = "error",
                        message = "服务端未找到该记录（HTTP 404）",
                    )
                }
                401, 403 -> throw ApiError.Unauthorized()
                409 -> {
                    val memo = parseMemoResponse(text)
                    PushResult(
                        idempotencyKey = operation.idempotencyKey,
                        status = "conflict",
                        version = memo?.version,
                        serverMemo = memo,
                    )
                }
                else -> PushResult(
                    idempotencyKey = operation.idempotencyKey,
                    status = "error",
                    message = "同步失败（HTTP ${response.status.value}）",
                )
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: ApiError) {
            throw error
        } catch (error: Throwable) {
            PushResult(
                idempotencyKey = operation.idempotencyKey,
                status = "error",
                message = NetworkErrorMessages.toUserMessage(error),
            )
        }
    }

    private fun buildPatchBody(operation: PushOperation): JsonObject = buildJsonObject {
        operation.payload.forEach { (key, value) -> put(key, value) }
        operation.expectedVersion?.let { put("expected_version", it) }
        if (operation.op == "delete") {
            put("status", "trashed")
        }
    }

    private suspend fun readSuccessBody(response: HttpResponse): String {
        val status = response.status.value
        val text = response.bodyAsText()
        if (status in 200..299) return text
        throw when (status) {
            401, 403 -> ApiError.Unauthorized()
            410 -> ApiError.CursorExpired()
            404 -> ApiError.NotFound()
            409 -> ApiError.Conflict(text)
            else -> ApiError.Retryable("服务器返回异常（HTTP $status），请稍后重试")
        }
    }

    private fun <T> decodeOrThrow(what: String, parse: () -> T): T = try {
        parse()
    } catch (error: CancellationException) {
        throw error
    } catch (error: Throwable) {
        throw ApiError.Decoding("解析 $what 响应失败，请确认实例版本兼容", error)
    }

    companion object {
        /**
         * 统一解析服务端 `POST/PATCH /api/app/memos`、`POST .../comments` 与 `409 Conflict` 返回体：
         * 兼容 Memos DTO（`name` / `state` / `create_time` / `update_time`）与同步行格式（`id` / `status` / `created_at` / `updated_at`）。
         */
        fun parseMemoResponse(text: String, fallbackContent: String = ""): RemoteMemo? = runCatching {
            val dto = FlareMoJson.decodeFromString(MemoPushResponseDto.serializer(), text)
            val rawId = dto.name?.takeIf { it.isNotBlank() } ?: dto.id?.takeIf { it.isNotBlank() }
                ?: return@runCatching null
            val canonicalId = if (rawId.startsWith("memos/")) rawId else "memos/$rawId"
            val created = dto.createdAt ?: dto.createTime ?: ""
            val updated = dto.updatedAt ?: dto.updateTime ?: created
            val status = (dto.status ?: dto.state ?: "normal").lowercase()
            val visibility = dto.visibility.lowercase()
            RemoteMemo(
                id = canonicalId,
                content = dto.content.ifBlank { fallbackContent },
                visibility = visibility,
                status = status,
                pinned = dto.pinned,
                source = dto.source,
                clientId = dto.clientId,
                payload = dto.payload,
                createdAt = created,
                updatedAt = updated,
                deletedAt = dto.deletedAt,
                version = dto.version,
            )
        }.getOrNull()

        fun memoPatchPath(entityId: String): String =
            "/api/app/memos/${entityId.removePrefix("memos/")}"

        fun memoHardDeletePath(entityId: String): String =
            "/api/app/memos/${entityId.removePrefix("memos/")}?hard=true"

        fun memoCommentPath(parentMemoId: String): String =
            "/api/app/memos/${parentMemoId.removePrefix("memos/")}/comments"
    }
}
