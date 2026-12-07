// @vitest-environment nuxt
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h } from 'vue'
import { useIdleLogout } from '~/composables/useIdleLogout'

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }))
mockNuxtImport('navigateTo', () => navigate)

const SupervisorSession = defineComponent({
  setup() {
    useAuth().initFromStorage()
    useIdleLogout()
    return () => h('div')
  },
})

const MINUTE = 60_000
let unmount: (() => void) | undefined

async function mountSession(signedIn = true) {
  if (signedIn) {
    localStorage.setItem('deyu_token', 'supervisor-token')
    localStorage.setItem('deyu_user', JSON.stringify({
      id: 1, account: 's1', name: '监督员', role: 'student', grade_id: 1, class_id: null,
    }))
  }
  const wrapper = await mountSuspended(SupervisorSession)
  unmount = () => wrapper.unmount()
}

describe('监督员网页会话空闲退出', () => {
  beforeEach(() => {
    localStorage.clear()
    navigate.mockReset()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  })

  afterEach(() => {
    unmount?.()
    unmount = undefined
    vi.useRealTimers()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('正常操作延长会话，空闲满 20 分钟后清理会话并回登录页', async () => {
    await mountSession()
    window.dispatchEvent(new Event('mousemove'))
    vi.advanceTimersByTime(19 * MINUTE)
    window.dispatchEvent(new Event('keydown'))
    vi.advanceTimersByTime(19 * MINUTE)
    expect(localStorage.getItem('deyu_token')).toBe('supervisor-token')
    expect(navigate).not.toHaveBeenCalled()

    vi.advanceTimersByTime(MINUTE)
    expect(localStorage.getItem('deyu_token')).toBeNull()
    expect(localStorage.getItem('deyu_user')).toBeNull()
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/login', { replace: true })
  })

  it('背景标签页的计时器暂停时，恢复前台会检查实际流逝时间', async () => {
    await mountSession()
    const start = Date.now()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    vi.setSystemTime(start + 21 * MINUTE)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(navigate).not.toHaveBeenCalled()

    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(localStorage.getItem('deyu_token')).toBeNull()
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/login', { replace: true })
  })

  it('未超时的前台恢复重置空闲计时，页面卸载后停止计时及监听', async () => {
    await mountSession()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const start = Date.now()
    vi.setSystemTime(start + 19 * MINUTE)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(19 * MINUTE)
    expect(navigate).not.toHaveBeenCalled()

    unmount?.()
    unmount = undefined
    vi.advanceTimersByTime(21 * MINUTE)
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('mousedown'))
    expect(localStorage.getItem('deyu_token')).toBe('supervisor-token')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('没有登录会话时，巡检不触发退出跳转', async () => {
    await mountSession(false)
    vi.advanceTimersByTime(21 * MINUTE)
    expect(navigate).not.toHaveBeenCalled()
  })
})
