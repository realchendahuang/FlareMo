package dev.flaremo.android

import dev.flaremo.core.network.InstanceCredentials
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CredentialsVaultCodecTest {
    @Test
    fun vaultRoundTripsMultipleInstancesAndActiveSelection() {
        val vault = CredentialsVault(
            activeBaseUrl = "https://flaremo.kosx.ai",
            instances = listOf(
                InstanceCredentials(
                    baseUrl = "https://flaremo.kosx.ai",
                    accessToken = "memos_pat_one",
                    refreshToken = "refresh_one",
                    expiresAtEpochMillis = 1_900_000_000_000L,
                    clientName = "FlareMo Android",
                    authMode = "device",
                    accountLabel = "alice",
                ),
                InstanceCredentials(
                    baseUrl = "https://self.example.org",
                    accessToken = "memos_pat_two",
                    authMode = "pat",
                ),
            ),
        )

        val encoded = encodeVault(vault)
        val decoded = decodeVault(encoded)

        assertEquals("https://flaremo.kosx.ai", decoded.activeBaseUrl)
        assertEquals(2, decoded.instances.size)
        assertEquals("refresh_one", decoded.instances[0].refreshToken)
        assertEquals("pat", decoded.instances[1].authMode)
    }

    @Test
    fun corruptVaultBytesFallbackSafelyToEmpty() {
        val decoded = decodeVault("not-valid-json".encodeToByteArray())
        assertNull(decoded.activeBaseUrl)
        assertTrue(decoded.instances.isEmpty())
    }

    @Test
    fun androidCredentialsStoreSupportsMultiInstanceSwitchRemoveAndLegacyMigration() {
        val secure = InMemoryKeyValueStore()
        val legacy = InMemoryKeyValueStore().apply {
            putString("base_url", "https://legacy.example.com/")
            putString("access_token", "memos_pat_legacy")
            putString("refresh_token", "rt_legacy")
        }
        val cipher = FakePrefixCipher()
        val store = AndroidCredentialsStore(secureStore = secure, legacyStore = legacy, cipher = cipher)

        // 首次读取自动迁移旧明文并彻底清空旧存储
        val migrated = store.load()
        assertEquals("https://legacy.example.com", migrated?.normalizedBaseUrl)
        assertEquals("memos_pat_legacy", migrated?.accessToken)
        assertNull(legacy.getString("access_token"), "旧明文存储必须在迁移后被清空")
        assertTrue(secure.getString("vault_v1")?.startsWith("ENC:") == true)

        // 添加第二台实例并切换
        store.save(
            InstanceCredentials(
                baseUrl = "https://second.example.org/",
                accessToken = "memos_pat_second",
                authMode = "pat",
            ),
        )
        assertEquals(2, store.listAll().size)
        assertEquals("https://second.example.org", store.load()?.normalizedBaseUrl)

        store.selectActive("https://legacy.example.com")
        assertEquals("https://legacy.example.com", store.load()?.normalizedBaseUrl)

        // 移除当前激活实例后回落到剩余实例
        store.remove("https://legacy.example.com")
        assertEquals(1, store.listAll().size)
        assertEquals("https://second.example.org", store.load()?.normalizedBaseUrl)

        // 密文损坏时不崩溃并安全回落空态
        secure.putString("vault_v1", "CORRUPT_CIPHERTEXT")
        assertNull(store.load())
        assertTrue(store.listAll().isEmpty())

        store.clear()
        assertNull(secure.getString("vault_v1"))
    }

    @Test
    fun workspaceKeyForUrlIsDeterministicAndIsolatedAcrossHosts() {
        val k1 = AndroidWorkspaceManager.workspaceKeyForUrl("https://a.example.com")
        val k1Again = AndroidWorkspaceManager.workspaceKeyForUrl("https://a.example.com")
        val k2 = AndroidWorkspaceManager.workspaceKeyForUrl("https://b.example.com")
        assertEquals(k1, k1Again)
        assertNotEquals(k1, k2)
        assertTrue(k1.startsWith("ws_") && k1.length == 19)
    }
}

private class InMemoryKeyValueStore : KeyValueStore {
    private val strings = LinkedHashMap<String, String>()
    private val longs = LinkedHashMap<String, Long>()

    override fun getString(key: String): String? = strings[key]

    override fun getLong(key: String, default: Long): Long = longs[key] ?: default

    override fun putString(key: String, value: String) {
        strings[key] = value
    }

    override fun clear() {
        strings.clear()
        longs.clear()
    }
}

private class FakePrefixCipher : CredentialCipher {
    override fun encrypt(plaintext: ByteArray): String = "ENC:" + plaintext.decodeToString()

    override fun decrypt(ciphertext: String): ByteArray? =
        if (ciphertext.startsWith("ENC:")) ciphertext.removePrefix("ENC:").encodeToByteArray() else null
}
