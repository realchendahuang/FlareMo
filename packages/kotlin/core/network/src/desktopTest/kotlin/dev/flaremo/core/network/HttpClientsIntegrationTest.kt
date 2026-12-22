package dev.flaremo.core.network

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * 基于 JDK 内置 loopback HttpServer 的真实 Ktor HTTP 契约集成单测：
 * 覆盖 [HttpSyncTransport]、[DevicePairingClient]、[InstanceClient] 的路径、状态码、DTO 解析与错误映射。
 */
class HttpClientsIntegrationTest {
    private val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
        start()
    }
    private val baseUrl: String = "http://127.0.0.1:${server.address.port}"
    private val httpClient = createFlareMoHttpClient()

    @AfterTest
    fun tearDown() {
        httpClient.close()
        server.stop(0)
    }

    private fun respondJson(exchange: HttpExchange, status: Int, body: String) {
        val bytes = body.encodeToByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json; charset=utf-8")
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    @Test
    fun `HttpSyncTransport 解析 Worker MemoDto 响应处理 409 冲突与 404 hard_delete 幂等并映射 410`() = runTest {
        val seenPaths = mutableListOf<String>()
        server.createContext("/api/app/sync/changes") { ex ->
            seenPaths += "${ex.requestMethod} ${ex.requestURI}"
            respondJson(ex, 410, """{"error":{"message":"cursor expired"}}""")
        }
        server.createContext("/api/app/memos") { ex ->
            val path = ex.requestURI.rawPath
            val query = ex.requestURI.rawQuery
            seenPaths += "${ex.requestMethod} $path${if (query != null) "?$query" else ""}"
            when {
                ex.requestMethod == "POST" && path == "/api/app/memos" -> respondJson(
                    ex,
                    201,
                    """{"name":"memos/0199aa00-0000-7000-8000-000000000101","id":"0199aa00-0000-7000-8000-000000000101","content":"新建正文","state":"normal","pinned":false,"create_time":"2026-12-20T01:00:00.000Z","update_time":"2026-12-20T01:00:00.000Z","version":1}""",
                )
                ex.requestMethod == "PATCH" && path == "/api/app/memos/0199aa00-0000-7000-8000-000000000101" -> respondJson(
                    ex,
                    409,
                    """{"name":"memos/0199aa00-0000-7000-8000-000000000101","id":"0199aa00-0000-7000-8000-000000000101","content":"服务端最新正文","state":"normal","pinned":true,"create_time":"2026-12-20T01:00:00.000Z","update_time":"2026-12-20T02:00:00.000Z","version":4}""",
                )
                ex.requestMethod == "DELETE" && path == "/api/app/memos/0199aa00-0000-7000-8000-000000000202" && query == "hard=true" -> respondJson(
                    ex,
                    404,
                    """{"error":{"message":"not found"}}""",
                )
                else -> respondJson(ex, 500, """{"error":"unexpected"}""")
            }
        }

        val transport = HttpSyncTransport(
            client = httpClient,
            credentials = InstanceCredentials(baseUrl = baseUrl, accessToken = "memos_pat_test"),
        )

        assertFailsWith<ApiError.CursorExpired> {
            transport.fetchChanges(since = 0, limit = 50)
        }

        val pushResponse = transport.push(
            PushRequest(
                operations = listOf(
                    PushOperation(
                        idempotencyKey = "k-create",
                        op = "create",
                        entity = "memo",
                        entityId = "memos/0199aa00-0000-7000-8000-000000000101",
                        payload = buildJsonObject { put("content", "新建正文") },
                    ),
                    PushOperation(
                        idempotencyKey = "k-conflict",
                        op = "update",
                        entity = "memo",
                        entityId = "memos/0199aa00-0000-7000-8000-000000000101",
                        expectedVersion = 1,
                        payload = buildJsonObject { put("content", "旧编辑") },
                    ),
                    PushOperation(
                        idempotencyKey = "k-hard-del",
                        op = "hard_delete",
                        entity = "memo",
                        entityId = "memos/0199aa00-0000-7000-8000-000000000202",
                    ),
                ),
            ),
        )

        assertEquals(3, pushResponse.results.size)
        val created = pushResponse.results[0]
        assertEquals("applied", created.status)
        assertEquals("memos/0199aa00-0000-7000-8000-000000000101", created.serverMemo?.id)
        assertEquals("2026-12-20T01:00:00.000Z", created.serverMemo?.createdAt)

        val conflict = pushResponse.results[1]
        assertEquals("conflict", conflict.status)
        assertEquals(4, conflict.version)
        val serverMemo = assertNotNull(conflict.serverMemo)
        assertEquals("服务端最新正文", serverMemo.content)
        assertTrue(serverMemo.pinned)

        val hardDelete = pushResponse.results[2]
        assertEquals("applied", hardDelete.status)
        assertTrue(seenPaths.any { it == "PATCH /api/app/memos/0199aa00-0000-7000-8000-000000000101" })
        assertTrue(seenPaths.any { it == "DELETE /api/app/memos/0199aa00-0000-7000-8000-000000000202?hard=true" })
    }

    @Test
    fun `DevicePairingClient 覆盖 start poll 全状态与 refresh`() = runTest {
        var pollStep = 0
        server.createContext("/connect/device") { ex ->
            respondJson(
                ex,
                200,
                """{"device_code":"dc_1","user_code":"ABCD-1234","verification_uri":"$baseUrl/connect","expires_in":300,"interval":5}""",
            )
        }
        server.createContext("/connect/token") { ex ->
            val body = ex.requestBody.bufferedReader().readText()
            if (body.contains("grant_type=refresh_token")) {
                if (body.contains("refresh_token=good_rt")) {
                    respondJson(ex, 200, """{"access_token":"at_new","refresh_token":"rt_new","expires_in":3600}""")
                } else {
                    respondJson(ex, 401, """{"error":"invalid_grant"}""")
                }
                return@createContext
            }
            pollStep += 1
            when (pollStep) {
                1 -> respondJson(ex, 400, """{"error":"authorization_pending"}""")
                2 -> respondJson(ex, 429, """{"error":"slow_down"}""")
                3 -> respondJson(ex, 400, """{"error":"access_denied"}""")
                4 -> respondJson(ex, 400, """{"error":"expired_token"}""")
                else -> respondJson(ex, 200, """{"access_token":"memos_pat_issued","refresh_token":"rt_1","expires_in":1800}""")
            }
        }

        val pairing = DevicePairingClient(httpClient)
        val auth = pairing.start(baseUrl, "FlareMo Test")
        assertEquals("ABCD-1234", auth.userCode)
        assertEquals(TokenPollResult.Pending, pairing.poll(baseUrl, auth.deviceCode))
        assertEquals(TokenPollResult.SlowDown, pairing.poll(baseUrl, auth.deviceCode))
        assertEquals(TokenPollResult.Denied, pairing.poll(baseUrl, auth.deviceCode))
        assertEquals(TokenPollResult.Expired, pairing.poll(baseUrl, auth.deviceCode))
        val issued = pairing.poll(baseUrl, auth.deviceCode) as TokenPollResult.Issued
        assertEquals("memos_pat_issued", issued.tokens.accessToken)

        val rotated = pairing.refresh(baseUrl, "good_rt")
        assertEquals("at_new", rotated.accessToken)
        assertEquals("rt_new", rotated.refreshToken)

        assertFailsWith<ApiError.Unauthorized> {
            pairing.refresh(baseUrl, "bad_rt")
        }
    }

    @Test
    fun `InstanceClient 覆盖实例探测 PAT 回退校验与回顾 401 传播`() = runTest {
        server.createContext("/api/app/instance") { ex ->
            respondJson(ex, 404, """{"error":"not found"}""")
        }
        server.createContext("/api/app/me") { ex ->
            respondJson(ex, 404, """{"error":"legacy"}""")
        }
        server.createContext("/api/app/sync/changes") { ex ->
            val auth = ex.requestHeaders.getFirst("Authorization")
            if (auth == "Bearer memos_pat_valid") {
                respondJson(ex, 200, """{"changes":[],"next_seq":0,"has_more":false}""")
            } else {
                respondJson(ex, 401, """{"error":"unauthorized"}""")
            }
        }
        server.createContext("/api/app/review/today") { ex ->
            respondJson(ex, 401, """{"error":"unauthorized"}""")
        }
        server.createContext("/api/app/review/marks") { ex ->
            val auth = ex.requestHeaders.getFirst("Authorization")
            if (auth == "Bearer memos_pat_valid") {
                respondJson(ex, 200, """{"ok":true}""")
            } else {
                respondJson(ex, 403, """{"error":"forbidden"}""")
            }
        }

        val client = InstanceClient(httpClient)
        assertEquals(InstanceProbeResult.Legacy, client.fetchInstanceInfo(baseUrl))
        assertTrue(client.verifyAccessToken(baseUrl, "memos_pat_valid") is TokenVerificationResult.Valid)
        assertTrue(client.verifyAccessToken(baseUrl, "memos_pat_bad") is TokenVerificationResult.Invalid)

        val validCreds = InstanceCredentials(baseUrl = baseUrl, accessToken = "memos_pat_valid")
        val badCreds = InstanceCredentials(baseUrl = baseUrl, accessToken = "memos_pat_bad")
        assertFailsWith<ApiError.Unauthorized> {
            client.fetchTodayReview(validCreds, "2026-12-20", 480)
        }
        assertTrue(client.markReview(validCreds, "memos/1", "2026-12-20", "reviewed"))
        assertFailsWith<ApiError.Unauthorized> {
            client.markReview(badCreds, "memos/1", "2026-12-20", "reviewed")
        }
    }
}
