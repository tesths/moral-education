import { describe, it, expect } from 'vitest'
import { rangeOf, fmtDate } from '~~/server/utils/stats'

describe('fmtDate', () => {
  it('格式化为 YYYY-MM-DD', () => {
    expect(fmtDate(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(fmtDate(new Date(2026, 11, 31))).toBe('2026-12-31')
  })
})

describe('rangeOf - 自然周 (周一~周日)', () => {
  it('周三属于 2026-11-25 所在的周 => 11-23 ~ 11-29', () => {
    // 2026-11-25 是周三
    const [from, to] = rangeOf('week', '2026-11-25')
    expect(from).toBe('2026-11-23') // 周一
    expect(to).toBe('2026-11-29')   // 周日
  })

  it('周一当天作为起点', () => {
    // 2026-11-23 是周一
    const [from, to] = rangeOf('week', '2026-11-23')
    expect(from).toBe('2026-11-23')
    expect(to).toBe('2026-11-29')
  })

  it('周日属于上一个周一所在的周', () => {
    // 2026-11-29 是周日
    const [from, to] = rangeOf('week', '2026-11-29')
    expect(from).toBe('2026-11-23')
    expect(to).toBe('2026-11-29')
  })

  it('跨月边界：2026-03-01 是周日 => 2-23 ~ 3-1', () => {
    const [from, to] = rangeOf('week', '2026-03-01')
    expect(from).toBe('2026-02-23')
    expect(to).toBe('2026-03-01')
  })
})

describe('rangeOf - 默认参考日期', () => {
  it('不传 ref 时以今天为参考，今天落在返回区间内', () => {
    const [from, to] = rangeOf('week')
    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    expect(from <= today).toBe(true)
    expect(today <= to).toBe(true)
  })
})

describe('rangeOf - 自然月', () => {
  it('月中 => 当月 1 日到最后一天', () => {
    const [from, to] = rangeOf('month', '2026-11-15')
    expect(from).toBe('2026-11-01')
    expect(to).toBe('2026-11-30')
  })

  it('二月（平年）=> 28 天', () => {
    const [from, to] = rangeOf('month', '2026-02-10')
    expect(from).toBe('2026-02-01')
    expect(to).toBe('2026-02-28')
  })

  it('二月（闰年 2028）=> 29 天', () => {
    const [from, to] = rangeOf('month', '2028-02-10')
    expect(from).toBe('2028-02-01')
    expect(to).toBe('2028-02-29')
  })
})
