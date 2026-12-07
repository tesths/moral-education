/** 固定 Asia/Shanghai 时区的 'YYYY-MM-DD HH:mm:ss'（Workers 默认为 UTC，业务口径必须固定） */
export function shanghaiNow(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const p: Record<string, string> = {}
  for (const x of parts) p[x.type] = x.value
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`
}
