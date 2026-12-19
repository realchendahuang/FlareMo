package dev.flaremo.core.network

/**
 * 将 Ktor/JVM 底层英文网络异常映射为可读、可操作的中文提示（Tone UI P0-07 / P1-10）。
 */
object NetworkErrorMessages {
    fun toUserMessage(error: Throwable, fallback: String = "网络连接失败，请检查网络或实例地址"): String {
        if (error is ApiError) {
            return formatRawMessage(error.message ?: fallback, fallback)
        }
        val raw = buildString {
            append(error::class.simpleName.orEmpty())
            append(' ')
            append(error.message.orEmpty())
            error.cause?.let {
                append(' ')
                append(it::class.simpleName.orEmpty())
                append(' ')
                append(it.message.orEmpty())
            }
        }
        return formatRawMessage(raw, fallback)
    }

    fun formatRawMessage(raw: String, fallback: String = "网络连接失败，请检查网络或实例地址"): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return fallback
        // 已是清晰的中文文案且不含裸露英文底层栈词时直接返回
        val lower = trimmed.lowercase()
        return when {
            "unresolvedaddress" in lower || "unknownhost" in lower || "nodename nor servname" in lower || "no address associated" in lower ->
                "找不到该服务器，请检查实例域名是否正确"
            "connection reset" in lower || "eofexception" in lower || "broken pipe" in lower || "unexpected end" in lower ->
                "无法连接到该实例，请检查域名是否正确或网络是否正常"
            "connection refused" in lower || "failed to connect" in lower || "connectexception" in lower ->
                "服务器拒绝连接，请确认实例服务已启动且地址正确"
            "timeout" in lower || "timed out" in lower ->
                "连接超时，请检查网络后重试"
            "ssl" in lower || "certificate" in lower || "handshake" in lower || "pkix" in lower ->
                "HTTPS 证书校验失败，请确认实例 SSL 配置正常"
            "network is unreachable" in lower || "no route to host" in lower ->
                "当前网络不可用，请检查网络连接后重试"
            containsChinese(trimmed) -> trimmed
            else -> fallback
        }
    }

    private fun containsChinese(text: String): Boolean =
        text.any { ch -> ch in '\u4E00'..'\u9FFF' }
}
