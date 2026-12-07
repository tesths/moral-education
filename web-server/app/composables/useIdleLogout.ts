import { onMounted, onUnmounted } from 'vue'
import { useAuth } from './useAuth'

/**
 * 空闲自动退出：一段时间无任何操作（触屏 / 鼠标 / 键盘 / 滚动 / 切到后台再回来）
 * 后自动清除登录态并回到登录页。
 *
 * 复刻 android-app/src/store.ts 的会话空闲超时逻辑：
 *  - 每 IDLE_TICK_MS 巡检一次
 *  - 切换后台再回前台时，先按真实流逝时间判定是否已超时，未超时才重置计时
 *
 * @param opts.limitMs  空闲上限（默认 20 分钟）
 * @param opts.tickMs   巡检间隔（默认 15 秒）
 * @param opts.redirect 超时后跳转的登录页（默认 /student/login）
 */
export interface IdleLogoutOptions {
  limitMs?: number
  tickMs?: number
  redirect?: string
  enabled?: () => boolean
}

const DEFAULT_LIMIT_MS = 20 * 60 * 1000
const DEFAULT_TICK_MS = 15 * 1000

export function useIdleLogout(opts: IdleLogoutOptions = {}) {
  const limitMs = opts.limitMs ?? DEFAULT_LIMIT_MS
  const tickMs = opts.tickMs ?? DEFAULT_TICK_MS
  const redirect = opts.redirect ?? '/student/login'
  const { isLoggedIn, logout } = useAuth()

  let lastActivityAt = Date.now()
  let timer: ReturnType<typeof setInterval> | undefined
  let firing = false

  const enabled = () => (opts.enabled ? opts.enabled() : true) && isLoggedIn.value

  function markActivity() {
    lastActivityAt = Date.now()
  }

  function doLogout() {
    if (firing) return
    firing = true
    stop()
    try {
      logout(redirect)
    } finally {
      firing = false
    }
  }

  function checkIdle() {
    if (!enabled()) return
    if (Date.now() - lastActivityAt >= limitMs) doLogout()
  }

  const activityEvents: (keyof WindowEventMap)[] = [
    'mousedown', 'mousemove', 'touchstart', 'keydown', 'scroll', 'wheel',
  ]
  // 节流：mousemove/scroll 高频，最多每 2 秒记一次活动，降低开销
  let lastMark = 0
  function onActivity() {
    const now = Date.now()
    if (now - lastMark < 2000) return
    lastMark = now
    markActivity()
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') {
      // 回到前台：先判是否已超时，未超时再重置
      if (enabled()) {
        if (Date.now() - lastActivityAt >= limitMs) doLogout()
        else markActivity()
      }
    }
  }

  function start() {
    markActivity()
    stop()
    timer = setInterval(checkIdle, tickMs)
    activityEvents.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }))
    document.addEventListener('visibilitychange', onVisibility)
  }

  function stop() {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
    activityEvents.forEach((ev) => window.removeEventListener(ev, onActivity))
    document.removeEventListener('visibilitychange', onVisibility)
  }

  onMounted(() => {
    if (import.meta.client) start()
  })
  onUnmounted(() => {
    if (import.meta.client) stop()
  })

  return { markActivity, checkIdle, start, stop, limitMs }
}
