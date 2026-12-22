/**
 * 设置页 / 连接引导页用的日期格式化与倒计时工具。
 */

/** 只保留 HH:mm。 */
export function formatClock(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** 完整本地时间（设置页显示连接时间）。 */
export function formatDateTime(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d} ${formatClock(iso)}`
}

/** 距过期还有多少秒（给配对码倒计时；负数夹到 0）。 */
export function secondsUntil(iso, now = Date.now()) {
  const target = Date.parse(iso ?? '')
  if (!Number.isFinite(target)) return 0
  return Math.max(0, Math.round((target - now) / 1000))
}
