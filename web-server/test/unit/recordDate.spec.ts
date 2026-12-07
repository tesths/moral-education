import { describe, it, expect } from 'vitest'
import { normalizeRecordDate } from '~~/server/utils/recordDate'

const NOW = new Date(2026, 10, 28, 14, 30, 15) // 2026-11-28 14:30:15 本地时间

describe('normalizeRecordDate', () => {
  it('未传/空/非法 => 默认当天（带当前时分秒）', () => {
    expect(normalizeRecordDate(undefined, NOW)).toBe('2026-11-28 14:30:15')
    expect(normalizeRecordDate('', NOW)).toBe('2026-11-28 14:30:15')
    expect(normalizeRecordDate('abc', NOW)).toBe('2026-11-28 14:30:15')
  })

  it('传入有效过去日期 => 该日期 + 当前时分秒', () => {
    expect(normalizeRecordDate('2026-11-20', NOW)).toBe('2026-11-20 14:30:15')
    expect(normalizeRecordDate('2026-01-05', NOW)).toBe('2026-01-05 14:30:15')
  })

  it('当天日期 => 保留当天', () => {
    expect(normalizeRecordDate('2026-11-28', NOW)).toBe('2026-11-28 14:30:15')
  })

  it('未来日期 => 回退到当天', () => {
    expect(normalizeRecordDate('2026-12-01', NOW)).toBe('2026-11-28 14:30:15')
    expect(normalizeRecordDate('2027-01-01', NOW)).toBe('2026-11-28 14:30:15')
  })

  it('不存在的日期（2026-02-30）=> 回退到当天', () => {
    expect(normalizeRecordDate('2026-02-30', NOW)).toBe('2026-11-28 14:30:15')
  })

  it('兼容带时间的 ISO 串 => 取其日期部分', () => {
    expect(normalizeRecordDate('2026-11-10T08:00:00', NOW)).toBe('2026-11-10 14:30:15')
  })

  it('非字符串输入 => 默认当天', () => {
    expect(normalizeRecordDate(123, NOW)).toBe('2026-11-28 14:30:15')
    expect(normalizeRecordDate({}, NOW)).toBe('2026-11-28 14:30:15')
  })
})
