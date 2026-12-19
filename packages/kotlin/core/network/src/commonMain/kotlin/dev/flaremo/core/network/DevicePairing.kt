package dev.flaremo.core.network

import io.ktor.client.HttpClient
import io.ktor.client.request.forms.FormDataContent
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.Parameters
import io.ktor.http.contentType
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

interface DevicePairingApi {
    suspend fun start(
        baseUrl: String,
        clientName: String,
        clientType: String = "device",
        scopes: List<String> = listOf("notes"),
    ): DeviceAuthorization

    suspend fun poll(baseUrl: String, deviceCode: String): TokenPollResult

    suspend fun refresh(baseUrl: String, refreshToken: String): IssuedTokens
}

@Serializable
private data class StartDeviceRequest(
    @SerialName("client_name") val clientName: String,
    @SerialName("client_type") val clientType: String,
    val scopes: List<String>,
)

@Serializable
data class DeviceAuthorization(
    @SerialName("device_code") val deviceCode: String,
    @SerialName("user_code") val userCode: String,
    @SerialName("verification_uri") val verificationUri: String,
    @SerialName("verification_uri_complete") val verificationUriComplete: String? = null,
    @SerialName("expires_in") val expiresIn: Int = 300,
    @SerialName("interval") val interval: Int = 5,
)

@Serializable
data class IssuedTokens(
    @SerialName("access_token") val accessToken: String,
    @SerialName("token_type") val tokenType: String = "Bearer",
    @SerialName("expires_in") val expiresIn: Int = 0,
    @SerialName("refresh_token") val refreshToken: String? = null,
    val scope: String = "",
)

sealed interface TokenPollResult {
    data class Issued(val tokens: IssuedTokens) : TokenPollResult
    data object Pending : TokenPollResult
    data object SlowDown : TokenPollResult
    data object Denied : TokenPollResult
    data object Expired : TokenPollResult
    data class Failure(val message: String) : TokenPollResult
}

@Serializable
private data class OAuthErrorResponse(
    val error: String? = null,
    @SerialName("error_description") val errorDescription: String? = null,
)

class DevicePairingClient(private val client: HttpClient) : DevicePairingApi {
    override suspend fun start(
        baseUrl: String,
        clientName: String,
        clientType: String,
        scopes: List<String>,
    ): DeviceAuthorization {
        val normalized = InstanceUrls.normalize(baseUrl)
            ?: throw ApiError.Retryable("实例地址不合法，请输入完整域名或 URL")
        val response = try {
            client.post("$normalized/connect/device") {
                contentType(ContentType.Application.Json)
                header(HttpHeaders.Accept, ContentType.Application.Json.toString())
                setBody(
                    FlareMoJson.encodeToString(
                        StartDeviceRequest.serializer(),
                        StartDeviceRequest(clientName = clientName, clientType = clientType, scopes = scopes),
                    ),
                )
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            throw ApiError.Retryable(NetworkErrorMessages.toUserMessage(error), error)
        }
        val text = response.bodyAsText()
        if (response.status.value !in 200..299) {
            throw ApiError.Retryable(
                when (response.status.value) {
                    404 -> "该实例暂不支持设备配对，请升级实例或改用访问令牌 (PAT) 连接"
                    429 -> "申请过于频繁，请稍后再试"
                    else -> "申请配对码失败（HTTP ${response.status.value}），请稍后重试"
                },
            )
        }
        return try {
            FlareMoJson.decodeFromString(DeviceAuthorization.serializer(), text)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            throw ApiError.Decoding("解析配对响应失败，请确认填写的是 FlareMo 实例地址", error)
        }
    }

    override suspend fun poll(baseUrl: String, deviceCode: String): TokenPollResult {
        val normalized = InstanceUrls.normalize(baseUrl)
            ?: return TokenPollResult.Failure("实例地址不合法")
        val response = try {
            client.post("$normalized/connect/token") {
                setBody(
                    FormDataContent(
                        Parameters.build {
                            append("grant_type", DEVICE_CODE_GRANT_TYPE)
                            append("device_code", deviceCode)
                        },
                    ),
                )
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            return TokenPollResult.Failure(NetworkErrorMessages.toUserMessage(error))
        }
        val text = response.bodyAsText()
        val status = response.status.value

        if (status in 200..299) {
            val tokens = try {
                FlareMoJson.decodeFromString(IssuedTokens.serializer(), text)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Throwable) {
                return TokenPollResult.Failure("解析令牌响应失败，请重试")
            }
            return if (tokens.accessToken.isBlank()) {
                TokenPollResult.Failure("服务器未返回有效访问令牌")
            } else {
                TokenPollResult.Issued(tokens)
            }
        }

        val oauth = runCatching {
            FlareMoJson.decodeFromString(OAuthErrorResponse.serializer(), text)
        }.getOrNull()
        val code = oauth?.error
        if (status == 429 && (code == null || code == "slow_down")) return TokenPollResult.SlowDown
        return when (code) {
            "authorization_pending" -> TokenPollResult.Pending
            "slow_down" -> TokenPollResult.SlowDown
            "access_denied" -> TokenPollResult.Denied
            "expired_token", "invalid_grant" -> TokenPollResult.Expired
            else -> TokenPollResult.Failure("配对验证失败（HTTP $status），请重新获取配对码")
        }
    }

    override suspend fun refresh(baseUrl: String, refreshToken: String): IssuedTokens {
        val normalized = InstanceUrls.normalize(baseUrl)
            ?: throw ApiError.Retryable("实例地址不合法")
        val response = try {
            client.post("$normalized/connect/token") {
                setBody(
                    FormDataContent(
                        Parameters.build {
                            append("grant_type", REFRESH_TOKEN_GRANT_TYPE)
                            append("refresh_token", refreshToken)
                        },
                    ),
                )
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            throw ApiError.Retryable(NetworkErrorMessages.toUserMessage(error), error)
        }
        val text = response.bodyAsText()
        if (response.status.value !in 200..299) {
            throw ApiError.Unauthorized("刷新令牌失败（HTTP ${response.status.value}）")
        }
        return try {
            FlareMoJson.decodeFromString(IssuedTokens.serializer(), text)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            throw ApiError.Decoding("解析刷新令牌响应失败", error)
        }
    }

    private companion object {
        const val DEVICE_CODE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code"
        const val REFRESH_TOKEN_GRANT_TYPE = "refresh_token"
    }
}
