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

export function fmtDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}
