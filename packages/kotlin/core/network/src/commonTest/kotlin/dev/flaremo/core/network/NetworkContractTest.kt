package dev.flaremo.core.network

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class NetworkContractTest {
    @Test
    fun memoPatchPathStripsMemosPrefixToAvoidDoublePrefix404() {
        assertEquals(
            "/api/app/memos/0199aa00-0000-7000-8000-000000000101",
            HttpSyncTransport.memoPatchPath("memos/0199aa00-0000-7000-8000-000000000101"),
        )
        assertEquals(
            "/api/app/memos/0199aa00-0000-7000-8000-000000000101",
            HttpSyncTransport.memoPatchPath("0199aa00-0000-7000-8000-000000000101"),
        )
        assertEquals(
            "/api/app/memos/0199aa00-0000-7000-8000-000000000101?hard=true",
            HttpSyncTransport.memoHardDeletePath("memos/0199aa00-0000-7000-8000-000000000101"),
        )
        assertEquals(
            "/api/app/memos/0199aa00-0000-7000-8000-000000000101/comments",
            HttpSyncTransport.memoCommentPath("memos/0199aa00-0000-7000-8000-000000000101"),
        )
    }

    @Test
    fun networkErrorMessagesConvertRawEnglishErrorsIntoReadableChinese() {
        val reset = NetworkErrorMessages.formatRawMessage("java.io.IOException: Connection reset by peer")
        val dns = NetworkErrorMessages.formatRawMessage("UnresolvedAddressException: invalid.flaremo.invalid")
        val timeout = NetworkErrorMessages.formatRawMessage("SocketTimeoutException: connect timed out")
        val tls = NetworkErrorMessages.formatRawMessage("javax.net.ssl.SSLHandshakeException: cert invalid")
        kotlin.test.assertTrue(reset.contains("连接") && !reset.contains("Connection reset"))
        kotlin.test.assertTrue(dns.contains("域名") || dns.contains("解析"))
        kotlin.test.assertTrue(timeout.contains("超时"))
        kotlin.test.assertTrue(tls.contains("证书") || tls.contains("HTTPS"))
    }

    @Test
    fun instanceUrlsNormalizeHttpsLocalhostAndRejectInvalid() {
        assertEquals("https://flaremo.kosx.ai", InstanceUrls.normalize("flaremo.kosx.ai/"))
        assertEquals("http://localhost:8787", InstanceUrls.normalize("localhost:8787/"))
        assertEquals("http://192.168.1.8:8787", InstanceUrls.normalize("192.168.1.8:8787"))
        assertNull(InstanceUrls.normalize("   "))
        assertNull(InstanceUrls.normalize("not a url"))
    }

    @Test
    fun instanceInfoDecodesRealProductionCapabilitiesJson() {
        val raw = """
            {
              "version": "0.33.0",
              "api_versions": ["app-v1"],
              "capabilities": {
                "sync_changes": 1,
                "sync_hydrate": 1,
                "soft_delete_tombstone": 1,
                "optimistic_lock": 0,
                "native_push": [],
                "direct_upload": 0,
                "pat_grant": 0
              }
            }
        """.trimIndent()
        val decoded = FlareMoJson.decodeFromString(InstanceInfo.serializer(), raw)
        assertEquals("0.33.0", decoded.version)
        assertEquals(1, decoded.capabilities.syncChanges)
        assertEquals(1, decoded.capabilities.syncHydrate)
        assertEquals(0, decoded.capabilities.optimisticLock)
        assertEquals(0, decoded.capabilities.patGrant)
    }

    @Test
    fun todayReviewDecoderParsesServerReasonObjectAndPayloadTags() {
        val raw = """
            {
              "date": "2026-12-20",
              "items": [
                {
                  "memo": {
                    "name": "memos/0199aa00-0000-7000-8000-000000000777",
                    "content": "去年今天的灵感",
                    "create_time": "2025-12-20T04:00:00.000Z",
                    "update_time": "2025-12-20T04:00:00.000Z",
                    "pinned": false,
                    "payload": { "tags": ["产品", "复盘"] }
                  },
                  "reason": { "type": "years", "years": 1 },
                  "reviewed": false
                },
                {
                  "memo": {
                    "id": "0199aa00-0000-7000-8000-000000000888",
                    "content": "一周前记录 #工程",
                    "created_at": "2026-12-13T04:00:00.000Z",
                    "updated_at": "2026-12-13T04:00:00.000Z",
                    "payload": { "tags": [] }
                  },
                  "reason": { "type": "ladder", "days": 7 },
                  "reviewed": true
                }
              ]
            }
        """.trimIndent()

        val entries = InstanceClient.decodeTodayReviewResponse(raw)
        kotlin.test.assertNotNull(entries)
        assertEquals(2, entries.size)
        assertEquals("memos/0199aa00-0000-7000-8000-000000000777", entries[0].memo.id)
        assertEquals("on_this_day", entries[0].reason)
        assertEquals(listOf("产品", "复盘"), entries[0].memo.tags)
        assertEquals(false, entries[0].reviewed)
        assertEquals("memos/0199aa00-0000-7000-8000-000000000888", entries[1].memo.id)
        assertEquals("memory", entries[1].reason)
        assertEquals(listOf("工程"), entries[1].memo.tags)
        assertEquals(true, entries[1].reviewed)
    }

    @Test
    fun parseMemoResponseNormalizesUppercaseMemosStateAndVisibility() {
        val normalJson = """
            {
              "name": "memos/0199aa00-0000-7000-8000-000000000301",
              "content": "大写状态兼容",
              "state": "NORMAL",
              "visibility": "PRIVATE",
              "create_time": "2026-12-20T01:00:00.000Z",
              "update_time": "2026-12-20T01:00:00.000Z",
              "version": 2
            }
        """.trimIndent()
        val archivedJson = """
            {
              "name": "memos/0199aa00-0000-7000-8000-000000000302",
              "content": "大写归档兼容",
              "state": "ARCHIVED",
              "visibility": "PUBLIC",
              "create_time": "2026-12-20T01:00:00.000Z",
              "update_time": "2026-12-20T01:00:00.000Z",
              "version": 3
            }
        """.trimIndent()

        val normal = HttpSyncTransport.parseMemoResponse(normalJson)
        val archived = HttpSyncTransport.parseMemoResponse(archivedJson)
        kotlin.test.assertNotNull(normal)
        kotlin.test.assertNotNull(archived)
        assertEquals("normal", normal.status)
        assertEquals("private", normal.visibility)
        assertEquals("archived", archived.status)
        assertEquals("public", archived.visibility)
    }
}
