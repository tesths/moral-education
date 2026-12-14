import { describe, it, expect } from 'vitest'
import { normalizeRecordDateKeepingTime } from '~~/server/utils/recordDate'

const NOW = new Date('2026-11-28T14:30:15+08:00')

describe('normalizeRecordDateKeepingTime', () => {
  it('合法过去日期 => 保留原时分秒、替换日期', () => {
    expect(normalizeRecordDateKeepingTime('2026-11-20', '2026-11-10 08:05:09', NOW)).toBe('2026-11-20 08:05:09')
    expect(normalizeRecordDateKeepingTime('2026-01-05', '2026-11-10 23:59:59', NOW)).toBe('2026-01-05 23:59:59')
  })

  it('当天日期 => 允许', () => {
    expect(normalizeRecordDateKeepingTime('2026-11-28', '2026-11-10 08:00:00', NOW)).toBe('2026-11-28 08:00:00')
  })

  it('未来日期 => null（不静默回退）', () => {
    expect(normalizeRecordDateKeepingTime('2026-12-01', '2026-11-10 08:00:00', NOW)).toBeNull()
    expect(normalizeRecordDateKeepingTime('2027-01-01', '2026-11-10 08:00:00', NOW)).toBeNull()
  })

  it('非法 / 不存在的日期 => null', () => {
    expect(normalizeRecordDateKeepingTime('abc', '2026-11-10 08:00:00', NOW)).toBeNull()
    expect(normalizeRecordDateKeepingTime('', '2026-11-10 08:00:00', NOW)).toBeNull()
    expect(normalizeRecordDateKeepingTime(undefined, '2026-11-10 08:00:00', NOW)).toBeNull()
    expect(normalizeRecordDateKeepingTime('2026-02-30', '2026-11-10 08:00:00', NOW)).toBeNull()
  })

  it('兼容带时间的 ISO 串 => 取其日期部分并保留原时分秒', () => {
    expect(normalizeRecordDateKeepingTime('2026-11-10T08:00:00', '2026-11-01 09:08:07', NOW)).toBe('2026-11-10 09:08:07')
  })

  it('原 created_at 缺少时分秒时 => 回退到当前上海时间时分秒', () => {
    expect(normalizeRecordDateKeepingTime('2026-11-10', '2026-11-01', NOW)).toBe('2026-11-10 14:30:15')
  })

  it('输入前后空格会被 trim', () => {
    expect(normalizeRecordDateKeepingTime('  2026-11-20  ', '2026-11-10 08:05:09', NOW)).toBe('2026-11-20 08:05:09')
  })

  it('非字符串输入 => null', () => {
    expect(normalizeRecordDateKeepingTime(123, '2026-11-10 08:00:00', NOW)).toBeNull()
    expect(normalizeRecordDateKeepingTime({}, '2026-11-10 08:00:00', NOW)).toBeNull()
    expect(normalizeRecordDateKeepingTime(null, '2026-11-10 08:00:00', NOW)).toBeNull()
  })

  it('当天边界：今天可改，明天不可改', () => {
    // NOW 为 2026-11-28；今天=2026-11-28 允许，2026-11-29 为未来 => null
    expect(normalizeRecordDateKeepingTime('2026-11-28', '2026-11-10 08:00:00', NOW)).toBe('2026-11-28 08:00:00')
    expect(normalizeRecordDateKeepingTime('2026-11-29', '2026-11-10 08:00:00', NOW)).toBeNull()
  })
})
