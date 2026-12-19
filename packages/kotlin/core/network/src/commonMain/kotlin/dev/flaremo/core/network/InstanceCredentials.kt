package dev.flaremo.core.network

import kotlinx.serialization.Serializable

/**
 * 一台已配对实例的凭据。
 *
 * `accessToken` 就是 `memos_pat_…`，直接放进 `Authorization: Bearer`；
 * `refreshToken` 只在设备流拿到的一对里有（§4.9 续期要靠它）。
 */
@Serializable
data class InstanceCredentials(
    val baseUrl: String,
    val accessToken: String,
    val refreshToken: String? = null,
    /** access token 过期时间（epoch millis）；0/空表示不过期或未知。 */
    val expiresAtEpochMillis: Long? = null,
    /** 配对时登记在实例「已连接应用」里的名字。 */
    val clientName: String? = null,
    /** 认证来源：`"device"`（设备配对）或 `"pat"`（手动访问令牌）。 */
    val authMode: String = "device",
    /** 账号展示名（来自 `/api/app/me`，可空）。 */
    val accountLabel: String? = null,
) {
    /** 去掉末尾斜杠，拼 URL 时不会出现 `//api/...`。 */
    val normalizedBaseUrl: String
        get() = baseUrl.trim().trimEnd('/')

    val displayHost: String
        get() = InstanceUrls.displayHost(normalizedBaseUrl)
}

/**
 * 凭据持久化（支持单实例兼容与多实例切换）。
 *
 * Android 使用基于 Android Keystore（AES-256-GCM）加密的安全存储并支持多实例列表；
 * 桌面端 [FileCredentialsStore] 仅实现基础三方法即可通过默认方法无缝兼容。
 */
interface CredentialsStore {
    fun load(): InstanceCredentials?
    fun save(credentials: InstanceCredentials)
    fun clear()

    /** 返回全部已保存实例（默认回落到单实例）。 */
    fun listAll(): List<InstanceCredentials> = listOfNotNull(load())

    /** 切换当前激活实例并返回其凭据。 */
    fun selectActive(baseUrl: String): InstanceCredentials? {
        val target = InstanceUrls.normalize(baseUrl) ?: return null
        return listAll().firstOrNull { it.normalizedBaseUrl == target }
    }

    /** 移除指定实例；若移除的是当前激活实例，自动回落到剩余实例或清空。 */
    fun remove(baseUrl: String) {
        val target = InstanceUrls.normalize(baseUrl) ?: return
        if (load()?.normalizedBaseUrl == target) {
            clear()
        }
    }
}

/**
 * 归一化用户输入的实例地址。
 *
 * 支持 `flaremo.example.com`、`http://localhost:8787`、`https://…/` 三种写法；
 * 不带 scheme 时，localhost/内网 IP 按 http，其它按 https（与 Apple 端一致）。
 */
object InstanceUrls {
    fun normalize(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return null
        if (trimmed.contains(' ') || trimmed.contains('\n')) return null
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            val hostPart = trimmed.substringAfter("://").substringBefore('/')
            if (hostPart.isBlank()) return null
            return trimmed
        }
        val host = trimmed.substringBefore('/')
        if (host.isBlank() || (!host.contains('.') && !host.startsWith("localhost"))) {
            return null
        }
        val local = host.startsWith("localhost") ||
            host.startsWith("127.0.0.1") ||
            host.startsWith("0.0.0.0") ||
            host.startsWith("10.") ||
            host.startsWith("192.168.") ||
            host.startsWith("[::1]")
        return (if (local) "http://" else "https://") + trimmed
    }

    fun displayHost(url: String): String =
        url.trim().removePrefix("https://").removePrefix("http://").trimEnd('/')
}
