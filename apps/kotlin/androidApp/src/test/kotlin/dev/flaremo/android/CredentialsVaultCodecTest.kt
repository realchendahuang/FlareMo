package dev.flaremo.android

import dev.flaremo.core.network.InstanceCredentials
import kotlin.test.Test
import kotlin.test.assertEquals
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
}
