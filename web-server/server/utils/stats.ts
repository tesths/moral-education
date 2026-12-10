/**
 * 计算自然周（周一~周日）/ 自然月的起止日期。
 * @param period 'week' | 'month'
 * @param ref 参考日期 'YYYY-MM-DD'，缺省为今天
 * @returns [from, to] 均为 'YYYY-MM-DD'
 */
export function rangeOf(period: 'week' | 'month', ref?: string): [string, string] {
  const d = ref ? new Date(ref + 'T00:00:00') : new Date()
  if (period === 'month') {
    const start = new Date(d.getFullYear(), d.getMonth(), 1)
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    return [fmtDate(start), fmtDate(end)]
  }
  // week: 周一为一周开始
  const day = d.getDay() // 0=周日
  const diffToMon = (day + 6) % 7
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMon)
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
  return [fmtDate(start), fmtDate(end)]
}

/**
 * 解析自定义起止日期区间 'YYYY-MM-DD'。
 * 校验是否为真实存在的日期；非法或缺省返回 null。
 * 若 from > to 会自动交换，保证 [from, to] 升序。
 */
export function parseRange(fromRaw?: string, toRaw?: string): [string, string] | null {
  const from = normalizeDay(fromRaw)
  const to = normalizeDay(toRaw)
  if (!from || !to) return null
  return from <= to ? [from, to] : [to, from]
}

/** 校验并规范化单个日期串（YYYY-MM-DD），非法返回 null */
function normalizeDay(raw?: string): string | null {
  const s = typeof raw === 'string' ? raw.trim() : ''
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const probe = new Date(y, mo - 1, d)
  if (probe.getFullYear() !== y || probe.getMonth() !== mo - 1 || probe.getDate() !== d) return null
  return `${m[1]}-${m[2]}-${m[3]}`
}

export function fmtDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}
