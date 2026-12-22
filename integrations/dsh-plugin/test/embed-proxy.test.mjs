import assert from 'node:assert/strict'
import test from 'node:test'
import http from 'node:http'
import { EmbedProxy } from '../lib/embed-proxy.js'

function createConnection(instanceUrl = 'https://flaremo.example', accessToken = 'tok_test') {
  return {
    async withAuth(_opts, fn) {
      return await fn(instanceUrl, accessToken)
    },
  }
}

test('EmbedProxy blocks /sw.js and synthesizes /api/auth/get-session with timeout signal', async () => {
  const seenSignals = []
  const proxy = new EmbedProxy({
    connection: createConnection(),
    port: 18890,
    requestTimeoutMs: 5_000,
    fetchImpl: async (url, init) => {
      seenSignals.push(Boolean(init?.signal))
      assert.equal(url, 'https://flaremo.example/api/app/me')
      assert.equal(init.headers.authorization, 'Bearer tok_test')
      return new Response(
        JSON.stringify({ id: 'users/1', name: 'Owner', email: 'owner@example.com' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    },
  })
  proxy.rebind('inst-1')
  const baseUrl = await proxy.start()
  try {
    const sw = await fetch(`${baseUrl}sw.js`)
    assert.equal(sw.status, 404)

    const sessionRes = await fetch(`${baseUrl}api/auth/get-session`)
    assert.equal(sessionRes.status, 200)
    const session = await sessionRes.json()
    assert.equal(session.user.id, 'users/1')
    assert.deepEqual(seenSignals, [true])
  } finally {
    await proxy.stop()
  }
})

test('EmbedProxy rejects oversized request bodies with HTTP 413 without hitting upstream', async () => {
  let upstreamCalls = 0
  const proxy = new EmbedProxy({
    connection: createConnection(),
    port: 18915,
    maxBodyBytes: 64,
    fetchImpl: async () => {
      upstreamCalls += 1
      return new Response('ok', { status: 200 })
    },
  })
  proxy.rebind('inst-1')
  const baseUrl = await proxy.start()
  try {
    // 1. Declared Content-Length over limit
    const overDeclared = await fetch(`${baseUrl}api/app/memos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(128),
    })
    assert.equal(overDeclared.status, 413)
    const errJson = await overDeclared.json()
    assert.match(errJson.error.message, /exceeds 64 bytes/)
    assert.equal(upstreamCalls, 0)

    // 2. Chunked stream without Content-Length over limit
    const url = new URL(`${baseUrl}api/app/memos`)
    const chunkedStatus = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: url.hostname,
          port: Number(url.port),
          path: url.pathname,
          method: 'POST',
          headers: { 'transfer-encoding': 'chunked' },
        },
        (res) => {
          res.resume()
          res.on('end', () => resolve(res.statusCode))
        },
      )
      req.on('error', reject)
      req.write('a'.repeat(40))
      req.write('b'.repeat(40))
      req.end()
    })
    assert.equal(chunkedStatus, 413)
    assert.equal(upstreamCalls, 0)

    // 3. Within limit succeeds
    const ok = await fetch(`${baseUrl}api/app/memos`, {
      method: 'POST',
      body: 'small',
    })
    assert.equal(ok.status, 200)
    assert.equal(upstreamCalls, 1)
  } finally {
    await proxy.stop()
  }
})

test('EmbedProxy returns HTTP 504 when upstream request times out', async () => {
  const proxy = new EmbedProxy({
    connection: createConnection(),
    port: 18940,
    requestTimeoutMs: 40,
    fetchImpl: async (_url, init) => {
      await new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal.reason ?? new DOMException('timed out', 'TimeoutError'))
        })
      })
      return new Response('unreachable', { status: 200 })
    },
  })
  proxy.rebind('inst-1')
  const baseUrl = await proxy.start()
  try {
    const res = await fetch(`${baseUrl}api/app/memos`)
    assert.equal(res.status, 504)
    const body = await res.json()
    assert.match(body.error.message, /timed out/)
  } finally {
    await proxy.stop()
  }
})

test('EmbedProxy coalesces concurrent start() calls onto a single listener', async () => {
  const proxy = new EmbedProxy({
    connection: createConnection(),
    port: 18965,
    fetchImpl: async () => new Response('ok', { status: 200 }),
  })
  proxy.rebind('inst-1')
  const [urlA, urlB] = await Promise.all([proxy.start(), proxy.start()])
  try {
    assert.equal(urlA, urlB)
    assert.equal(proxy.url, urlA)
  } finally {
    await proxy.stop()
  }
})

test('EmbedProxy destroys response cleanly when upstream body stream errors mid-flight', async () => {
  const warnings = []
  const proxy = new EmbedProxy({
    connection: createConnection(),
    port: 18990,
    logger: { warn: (msg) => warnings.push(msg) },
    fetchImpl: async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('partial'))
          controller.error(new Error('upstream reset'))
        },
      })
      return new Response(stream, { status: 200 })
    },
  })
  proxy.rebind('inst-1')
  const baseUrl = await proxy.start()
  try {
    await assert.rejects(() => fetch(`${baseUrl}api/app/memos`).then((r) => r.text()))
    assert.ok(warnings.some((msg) => msg.includes('stream error')))
  } finally {
    await proxy.stop()
  }
})
