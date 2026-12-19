package dev.flaremo.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import dev.flaremo.core.network.CredentialsStore
import dev.flaremo.core.network.FlareMoJson
import dev.flaremo.core.network.InstanceCredentials
import dev.flaremo.core.network.InstanceUrls
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.put

/**
 * Android 安全多实例凭据存储（Android Keystore AES-256-GCM 加密 + 私有存储）。
 *
 * - 密钥由系统 Android Keystore 硬件/TEE 托管（永不离开 Keystore）
 * - 密文（12 字节随机 IV + AES-GCM 密文与认证标签）以 Base64 存于 MODE_PRIVATE 偏好中
 * - `AndroidManifest.xml` 已设 `android:allowBackup="false"`，令牌不参与云备份且不写日志
 * - 首次读取自动迁移旧版明文 `flaremo_credentials` 并彻底清除旧明文
 */
class AndroidCredentialsStore(
    context: Context,
    private val cipher: CredentialCipher = AndroidKeystoreCipher(),
) : CredentialsStore {
    private val securePrefs =
        context.getSharedPreferences(SECURE_PREFS_NAME, Context.MODE_PRIVATE)
    private val legacyPrefs =
        context.getSharedPreferences(LEGACY_PREFS_NAME, Context.MODE_PRIVATE)
    private val lock = Any()

    override fun load(): InstanceCredentials? = synchronized(lock) {
        val vault = readVaultLocked()
        val activeUrl = vault.activeBaseUrl ?: return vault.instances.firstOrNull()
        vault.instances.firstOrNull { it.normalizedBaseUrl == activeUrl }
            ?: vault.instances.firstOrNull()
    }

    override fun listAll(): List<InstanceCredentials> = synchronized(lock) {
        readVaultLocked().instances
    }

    override fun save(credentials: InstanceCredentials) = synchronized(lock) {
        val normalized = credentials.copy(baseUrl = credentials.normalizedBaseUrl)
        val current = readVaultLocked()
        val updatedList = current.instances
            .filterNot { it.normalizedBaseUrl == normalized.normalizedBaseUrl } + normalized
        writeVaultLocked(
            CredentialsVault(
                activeBaseUrl = normalized.normalizedBaseUrl,
                instances = updatedList,
            ),
        )
    }

    override fun selectActive(baseUrl: String): InstanceCredentials? = synchronized(lock) {
        val target = InstanceUrls.normalize(baseUrl) ?: return null
        val current = readVaultLocked()
        val match = current.instances.firstOrNull { it.normalizedBaseUrl == target } ?: return null
        writeVaultLocked(current.copy(activeBaseUrl = match.normalizedBaseUrl))
        match
    }

    override fun remove(baseUrl: String): Unit = synchronized(lock) {
        val target = InstanceUrls.normalize(baseUrl) ?: return
        val current = readVaultLocked()
        val remaining = current.instances.filterNot { it.normalizedBaseUrl == target }
        val nextActive = when {
            remaining.isEmpty() -> null
            current.activeBaseUrl == target -> remaining.first().normalizedBaseUrl
            else -> current.activeBaseUrl
        }
        if (remaining.isEmpty()) {
            securePrefs.edit().clear().apply()
        } else {
            writeVaultLocked(CredentialsVault(activeBaseUrl = nextActive, instances = remaining))
        }
    }

    override fun clear() = synchronized(lock) {
        securePrefs.edit().clear().apply()
        legacyPrefs.edit().clear().apply()
    }

    private fun readVaultLocked(): CredentialsVault {
        val encrypted = securePrefs.getString(KEY_ENCRYPTED_VAULT, null)
        if (!encrypted.isNullOrBlank()) {
            val decrypted = runCatching { cipher.decrypt(encrypted) }.getOrNull()
            if (decrypted != null) {
                return decodeVault(decrypted)
            }
        }
        // 自动迁移旧版明文存储，并清空明文
        val legacy = loadLegacyPlaintextLocked()
        if (legacy != null) {
            val migrated = CredentialsVault(
                activeBaseUrl = legacy.normalizedBaseUrl,
                instances = listOf(legacy),
            )
            writeVaultLocked(migrated)
            legacyPrefs.edit().clear().apply()
            return migrated
        }
        return CredentialsVault(activeBaseUrl = null, instances = emptyList())
    }

    private fun writeVaultLocked(vault: CredentialsVault) {
        val encoded = encodeVault(vault)
        val ciphertext = cipher.encrypt(encoded)
        securePrefs.edit().putString(KEY_ENCRYPTED_VAULT, ciphertext).apply()
    }

    private fun loadLegacyPlaintextLocked(): InstanceCredentials? {
        val baseUrl = legacyPrefs.getString("base_url", null) ?: return null
        val accessToken = legacyPrefs.getString("access_token", null) ?: return null
        if (baseUrl.isBlank() || accessToken.isBlank()) return null
        return InstanceCredentials(
            baseUrl = baseUrl,
            accessToken = accessToken,
            refreshToken = legacyPrefs.getString("refresh_token", null),
            expiresAtEpochMillis = legacyPrefs.getLong("expires_at", 0L).takeIf { it > 0L },
            clientName = legacyPrefs.getString("client_name", null),
        )
    }

    private companion object {
        const val SECURE_PREFS_NAME = "flaremo_credentials_secure"
        const val LEGACY_PREFS_NAME = "flaremo_credentials"
        const val KEY_ENCRYPTED_VAULT = "vault_v1"
    }
}

internal data class CredentialsVault(
    val activeBaseUrl: String?,
    val instances: List<InstanceCredentials>,
)

internal fun encodeVault(vault: CredentialsVault): ByteArray {
    val listElement = FlareMoJson.encodeToJsonElement(
        ListSerializer(InstanceCredentials.serializer()),
        vault.instances,
    )
    val root = buildJsonObject {
        vault.activeBaseUrl?.let { put("active", it) }
        put("instances", listElement)
    }
    return root.toString().encodeToByteArray()
}

internal fun decodeVault(raw: ByteArray): CredentialsVault = runCatching {
    val root = FlareMoJson.parseToJsonElement(raw.decodeToString()) as? JsonObject
        ?: return CredentialsVault(null, emptyList())
    val active = (root["active"] as? JsonPrimitive)?.contentOrNull
    val instances = root["instances"]?.let { element ->
        FlareMoJson.decodeFromJsonElement(
            ListSerializer(InstanceCredentials.serializer()),
            element.jsonArray,
        )
    }.orEmpty()
    CredentialsVault(activeBaseUrl = active, instances = instances)
}.getOrElse {
    CredentialsVault(null, emptyList())
}

interface CredentialCipher {
    fun encrypt(plaintext: ByteArray): String
    fun decrypt(ciphertext: String): ByteArray?
}

/**
 * 基于 Android Keystore 的 AES-256-GCM 加解密器（API 26+ 原生内置，零废弃依赖）。
 */
private class AndroidKeystoreCipher : CredentialCipher {
    override fun encrypt(plaintext: ByteArray): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(plaintext)
        val combined = ByteArray(1 + iv.size + encrypted.size)
        combined[0] = iv.size.toByte()
        iv.copyInto(combined, destinationOffset = 1)
        encrypted.copyInto(combined, destinationOffset = 1 + iv.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    override fun decrypt(ciphertext: String): ByteArray? = runCatching {
        val combined = Base64.decode(ciphertext, Base64.NO_WRAP)
        if (combined.size < 2) return null
        val ivLen = combined[0].toInt() and 0xFF
        if (ivLen <= 0 || combined.size <= 1 + ivLen) return null
        val iv = combined.copyOfRange(1, 1 + ivLen)
        val payload = combined.copyOfRange(1 + ivLen, combined.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
        cipher.doFinal(payload)
    }.getOrNull()

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    private companion object {
        const val KEYSTORE_PROVIDER = "AndroidKeyStore"
        const val KEY_ALIAS = "app.flaremo.android.credentials.v1"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val GCM_TAG_BITS = 128
    }
}
