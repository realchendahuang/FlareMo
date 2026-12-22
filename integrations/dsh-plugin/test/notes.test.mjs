/**
 * 客户端日期格式化与倒计时工具单测。
 *
 * 固定时区到上海，避免断言随机器时区漂移。
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { formatClock, formatDateTime, secondsUntil } from '../src/client/notes.js'

process.env.TZ = 'Asia/Shanghai'

test('时间格式化', () => {
  assert.equal(formatClock('2026-11-08T10:30:00Z').length, 5)
  assert.match(formatDateTime('2026-11-08T10:30:00Z'), /^2026-11-08 \d\d:\d\d$/)
  assert.equal(formatClock('not-a-date'), '')
  assert.equal(formatDateTime('not-a-date'), '')
})

test('secondsUntil：过期夹到 0', () => {
  const future = new Date(Date.now() + 30_000).toISOString()
  assert.ok(secondsUntil(future) > 0 && secondsUntil(future) <= 30)
  assert.equal(secondsUntil('2000-01-01T00:00:00Z'), 0)
  assert.equal(secondsUntil(undefined), 0)
})
