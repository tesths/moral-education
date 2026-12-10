// @vitest-environment nuxt
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'

// 捕获每次 api 调用的 URL，并返回一个空统计结果
const apiCalls: string[] = []
vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    initFromStorage: () => {},
    api: async (url: string) => {
      apiCalls.push(url)
      const q = new URLSearchParams(url.split('?')[1] || '')
      return { from: q.get('from'), to: q.get('to'), rows: [], groups: [] }
    },
  }),
}))

import StatsPage from '~/pages/stats.vue'

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function thisWeek(): [string, string] {
  const d = new Date()
  const diffToMon = (d.getDay() + 6) % 7
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMon)
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
  return [ymd(start), ymd(end)]
}

describe('统计页 组件', () => {
  beforeEach(() => {
    apiCalls.length = 0
  })

  it('渲染开始/结束两个日期框，不再有统计周期下拉', async () => {
    const wrapper = await mountSuspended(StatsPage)
    const dateInputs = wrapper.findAll('input[type="date"]')
    expect(dateInputs).toHaveLength(2)
    expect(wrapper.find('[data-testid="stats-from"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="stats-to"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="period-select"]').exists()).toBe(false)
  })

  it('挂载后按当前自然周（周一~周日）发起统计', async () => {
    const wrapper = await mountSuspended(StatsPage)
    await new Promise((r) => setTimeout(r, 10))
    const [f, t] = thisWeek()
    expect(apiCalls.length).toBeGreaterThanOrEqual(1)
    const last = apiCalls[apiCalls.length - 1]
    expect(last).toContain(`from=${f}`)
    expect(last).toContain(`to=${t}`)
    // 回显区间
    expect(wrapper.text()).toContain(f)
    expect(wrapper.text()).toContain(t)
  })

  it('修改日期后自动重新统计；开始晚于结束不报错', async () => {
    const wrapper = await mountSuspended(StatsPage)
    await new Promise((r) => setTimeout(r, 10))
    apiCalls.length = 0

    const from = wrapper.find('[data-testid="stats-from"]')
    const to = wrapper.find('[data-testid="stats-to"]')
    await from.setValue('2026-05-10')
    await to.setValue('2026-05-01')
    await new Promise((r) => setTimeout(r, 20))

    expect(apiCalls.length).toBeGreaterThanOrEqual(1)
    const last = apiCalls[apiCalls.length - 1]
    // 服务端/前端都会保证升序
    expect(last).toContain('from=2026-05-01')
    expect(last).toContain('to=2026-05-10')
  })

  it('恢复本周按钮把区间拉回当前自然周', async () => {
    const wrapper = await mountSuspended(StatsPage)
    await new Promise((r) => setTimeout(r, 10))

    // 先改成别的区间
    await wrapper.find('[data-testid="stats-from"]').setValue('2020-01-01')
    await wrapper.find('[data-testid="stats-to"]').setValue('2020-01-31')
    await new Promise((r) => setTimeout(r, 20))

    await wrapper.find('[data-testid="stats-reset"]').trigger('click')
    await new Promise((r) => setTimeout(r, 20))

    const [f, t] = thisWeek()
    expect((wrapper.find('[data-testid="stats-from"]').element as HTMLInputElement).value).toBe(f)
    expect((wrapper.find('[data-testid="stats-to"]').element as HTMLInputElement).value).toBe(t)
  })
})
