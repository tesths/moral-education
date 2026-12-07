import { shanghaiNow } from './time'

/**
 * 解析并规范化「记录日期」。
 * 约定：扣分/加分的业务日期允许由录入者指定（默认当天）。
 * 返回一个 Asia/Shanghai 时区的 'YYYY-MM-DD HH:mm:ss' 时间串：
 *  - 传入 'YYYY-MM-DD' 时，日期取该天，时分秒取当前上海时间（保留排序先后）
 *  - 未传 / 非法 / 未来日期 时，返回当前上海时间（即默认当天）
 */
export function normalizeRecordDate(input: unknown, now: Date = new Date()): string {
  const current = shanghaiNow(now)
  const [today, hms] = current.split(' ')
  const raw = typeof input === 'string' ? input.trim() : ''
  // 仅接受 YYYY-MM-DD（也兼容带时间的 ISO 串，取其日期部分）
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return current

  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  // 校验是否为真实存在的日期
  const probe = new Date(y, mo - 1, d)
  if (probe.getFullYear() !== y || probe.getMonth() !== mo - 1 || probe.getDate() !== d) {
    return current
  }
  const dateStr = `${m[1]}-${m[2]}-${m[3]}`
  if (dateStr > today) return current // 不允许未来日期
  return `${dateStr} ${hms}`
}
