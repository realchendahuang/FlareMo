package dev.flaremo.core.network

import dev.flaremo.core.model.Memo
import dev.flaremo.core.model.ReviewEntry
import dev.flaremo.core.model.TagExtractor
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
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
import kotlinx.serialization.json.contentOrNull

@Serializable
data class InstanceCapabilities(
    @SerialName("sync_changes") val syncChanges: Int = 0,
    @SerialName("sync_hydrate") val syncHydrate: Int = 0,
    @SerialName("soft_delete_tombstone") val softDeleteTombstone: Int = 0,
    @SerialName("optimistic_lock") val optimisticLock: Int = 0,
    @SerialName("native_push") val nativePush: List<String> = emptyList(),
    @SerialName("direct_upload") val directUpload: Int = 0,
    @SerialName("pat_grant") val patGrant: Int = 0,
)

@Serializable
data class InstanceInfo(
    val version: String = "",
    @SerialName("api_versions") val apiVersions: List<String> = emptyList(),
    val capabilities: InstanceCapabilities = InstanceCapabilities(),
)

sealed interface InstanceProbeResult {
    data class Available(val info: InstanceInfo) : InstanceProbeResult
    data object Legacy : InstanceProbeResult
    data class Unreachable(val message: String) : InstanceProbeResult
}

@Serializable
private data class MeResponse(
    val user: MeUser? = null,
    val name: String? = null,
    val email: String? = null,
    val username: String? = null,
)

@Serializable
private data class MeUser(
    val name: String? = null,
    val email: String? = null,
    val username: String? = null,
)

sealed interface TokenVerificationResult {
    data class Valid(val accountLabel: String?) : TokenVerificationResult
    data class Invalid(val message: String) : TokenVerificationResult
    data class NetworkError(val message: String) : TokenVerificationResult
}

@Serializable
private data class ReviewMarkRequest(
    val memoId: String,
    val date: String,
    val action: String,
)

@Serializable
private data class ReviewTodayResponse(
    val date: String = "",
    val items: List<ReviewTodayItemDto> = emptyList(),
)

@Serializable
private data class ReviewTodayItemDto(
    val memo: ReviewMemoDto,
    val reason: JsonElement? = null,
    val reviewed: Boolean = false,
)

@Serializable
private data class ReviewMemoPayloadDto(
    val tags: List<String> = emptyList(),
)

@Serializable
private data class ReviewMemoDto(
    val name: String = "",
    val id: String = "",
    val content: String = "",
    @SerialName("create_time") val createTime: String? = null,
    @SerialName("update_time") val updateTime: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    val pinned: Boolean = false,
    val tags: List<String> = emptyList(),
    val payload: ReviewMemoPayloadDto? = null,
)

/**
 * 实例探测、PAT 校验、在线今日回顾与回顾标记接口。
 *
 * `fetchTodayReview` 与 `markReview` 遇到 401/403 时抛出 [ApiError.Unauthorized]，
 * 由 [SyncController] 统一走单飞刷新令牌并重试。
 */
interface InstanceApi {
    suspend fun fetchInstanceInfo(baseUrl: String): InstanceProbeResult
    suspend fun verifyAccessToken(baseUrl: String, accessToken: String): TokenVerificationResult
    suspend fun fetchTodayReview(
        credentials: InstanceCredentials,
        date: String,
        tzOffsetMinutes: Int,
    ): List<ReviewEntry>? = null

    suspend fun markReview(
        credentials: InstanceCredentials,
        memoId: String,
        date: String,
        action: String,
    ): Boolean
}

class InstanceClient(private val client: HttpClient) : InstanceApi {
    override suspend fun fetchInstanceInfo(baseUrl: String): InstanceProbeResult {
        val normalized = InstanceUrls.normalize(baseUrl)
            ?: return InstanceProbeResult.Unreachable("实例地址不合法，请输入完整域名或 URL")
        return try {
            val response = client.get("$normalized/api/app/instance") {
                header(HttpHeaders.Accept, ContentType.Application.Json.toString())
            }
            when (response.status.value) {
                in 200..299 -> {
                    val info = FlareMoJson.decodeFromString(
                        InstanceInfo.serializer(),
                        response.bodyAsText(),
                    )
                    InstanceProbeResult.Available(info)
                }
                404 -> InstanceProbeResult.Legacy
                else -> InstanceProbeResult.Unreachable("实例返回异常（HTTP ${response.status.value}）")
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            InstanceProbeResult.Unreachable(NetworkErrorMessages.toUserMessage(error))
        }
    }

    override suspend fun verifyAccessToken(
        baseUrl: String,
        accessToken: String,
    ): TokenVerificationResult {
        val normalized = InstanceUrls.normalize(baseUrl)
            ?: return TokenVerificationResult.Invalid("实例地址不合法")
        val trimmedToken = accessToken.trim()
        if (trimmedToken.isEmpty()) {
            return TokenVerificationResult.Invalid("请输入访问令牌")
        }
        return try {
            val meResponse = client.get("$normalized/api/app/me") {
                header(HttpHeaders.Authorization, "Bearer $trimmedToken")
                header(HttpHeaders.Accept, ContentType.Application.Json.toString())
            }
            when (meResponse.status.value) {
                in 200..299 -> {
                    val body = meResponse.bodyAsText()
                    val label = runCatching {
                        val dto = FlareMoJson.decodeFromString(MeResponse.serializer(), body)
                        dto.user?.name?.takeIf { it.isNotBlank() }
                            ?: dto.user?.username?.takeIf { it.isNotBlank() }
                            ?: dto.user?.email?.takeIf { it.isNotBlank() }
                            ?: dto.name?.takeIf { it.isNotBlank() }
                            ?: dto.username?.takeIf { it.isNotBlank() }
                            ?: dto.email?.takeIf { it.isNotBlank() }
                    }.getOrNull()
                    TokenVerificationResult.Valid(label)
                }
                401, 403 -> TokenVerificationResult.Invalid("访问令牌无效或已撤销，请检查后重试")
                404 -> verifyViaSyncChanges(normalized, trimmedToken)
                else -> TokenVerificationResult.NetworkError("实例返回异常（HTTP ${meResponse.status.value}）")
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            TokenVerificationResult.NetworkError(NetworkErrorMessages.toUserMessage(error))
        }
    }

    private suspend fun verifyViaSyncChanges(
        normalizedBaseUrl: String,
        token: String,
    ): TokenVerificationResult {
        val response = client.get("$normalizedBaseUrl/api/app/sync/changes") {
            header(HttpHeaders.Authorization, "Bearer $token")
            parameter("since", 0)
            parameter("limit", 1)
        }
        return when (response.status.value) {
            in 200..299, 410 -> TokenVerificationResult.Valid(accountLabel = null)
            401, 403 -> TokenVerificationResult.Invalid("访问令牌无效或已撤销，请检查后重试")
            else -> TokenVerificationResult.NetworkError("实例返回异常（HTTP ${response.status.value}）")
        }
    }

    override suspend fun fetchTodayReview(
        credentials: InstanceCredentials,
        date: String,
        tzOffsetMinutes: Int,
    ): List<ReviewEntry>? {
        val response = try {
            client.get("${credentials.normalizedBaseUrl}/api/app/review/today") {
                header(HttpHeaders.Authorization, "Bearer ${credentials.accessToken}")
                header(HttpHeaders.Accept, ContentType.Application.Json.toString())
                parameter("date", date)
                parameter("tzOffset", tzOffsetMinutes)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Throwable) {
            return null
        }

        if (response.status.value == 401 || response.status.value == 403) {
            throw ApiError.Unauthorized()
        }
        if (response.status.value !in 200..299) {
            return null
        }

        val body = response.bodyAsText()
        return decodeTodayReviewResponse(body)
    }

    companion object {
        /**
         * 解析服务端 `GET /api/app/review/today` 真实契约：
         * - `items[i].reason` 支持服务端对象 `{"type":"years","years":N}` / `{"type":"ladder","days":N}`，并兼容纯字符串兜底；
         * - 标签合并 `memo.payload.tags`、顶层 `memo.tags` 与正文内 `#标签`。
         */
        fun decodeTodayReviewResponse(body: String): List<ReviewEntry>? = runCatching {
            val dto = FlareMoJson.decodeFromString(ReviewTodayResponse.serializer(), body)
            dto.items.mapNotNull { item ->
                val rawId = item.memo.name.ifBlank { item.memo.id }
                if (rawId.isBlank()) return@mapNotNull null
                val canonicalId = if (rawId.startsWith("memos/")) rawId else "memos/$rawId"
                val createdAt = item.memo.createTime ?: item.memo.createdAt ?: ""
                val updatedAt = item.memo.updateTime ?: item.memo.updatedAt ?: createdAt
                val explicitTags = buildList {
                    addAll(item.memo.tags)
                    item.memo.payload?.tags?.let { addAll(it) }
                }
                val tags = TagExtractor.merge(item.memo.content, explicitTags)
                ReviewEntry(
                    memo = Memo(
                        id = canonicalId,
                        content = item.memo.content,
                        createdAt = createdAt,
                        updatedAt = updatedAt,
                        pinned = item.memo.pinned,
                        tags = tags,
                    ),
                    reason = parseReviewReason(item.reason),
                    reviewed = item.reviewed,
                )
            }
        }.getOrNull()

        private fun parseReviewReason(raw: JsonElement?): String = when (raw) {
            is JsonObject -> when ((raw["type"] as? JsonPrimitive)?.contentOrNull) {
                "years", "on_this_day" -> "on_this_day"
                "ladder" -> "memory"
                else -> "memory"
            }
            is JsonPrimitive -> when (raw.contentOrNull) {
                "years", "on_this_day" -> "on_this_day"
                else -> raw.contentOrNull?.takeIf { it.isNotBlank() } ?: "memory"
            }
            else -> "memory"
        }
    }

    override suspend fun markReview(
        credentials: InstanceCredentials,
        memoId: String,
        date: String,
        action: String,
    ): Boolean {
        val normalizedId = if (memoId.startsWith("memos/")) memoId else "memos/$memoId"
        val response = try {
            client.post("${credentials.normalizedBaseUrl}/api/app/review/marks") {
                header(HttpHeaders.Authorization, "Bearer ${credentials.accessToken}")
                contentType(ContentType.Application.Json)
                setBody(
                    FlareMoJson.encodeToString(
                        ReviewMarkRequest.serializer(),
                        ReviewMarkRequest(memoId = normalizedId, date = date, action = action),
                    ),
                )
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Throwable) {
            return false
        }
        if (response.status.value == 401 || response.status.value == 403) {
            throw ApiError.Unauthorized()
        }
        return response.status.value in 200..299
    }
}
