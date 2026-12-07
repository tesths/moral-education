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
 */
const IDLE_LIMIT_MS = 20 * 60 * 1000
const IDLE_TICK_MS = 15 * 1000

export function useIdleLogout() {
  const { isLoggedIn, logout } = useAuth()

  let lastActivityAt = 0
  let timer: ReturnType<typeof setInterval> | undefined

  function checkIdle(): boolean {
    if (!isLoggedIn.value || Date.now() - lastActivityAt < IDLE_LIMIT_MS) return false
    stop()
    void logout()
    return true
  }

  const activityEvents: (keyof WindowEventMap)[] = [
    'mousedown', 'mousemove', 'touchstart', 'keydown', 'scroll', 'wheel',
  ]
  // 节流：mousemove/scroll 高频，最多每 2 秒记一次活动，降低开销
  function onActivity() {
    const now = Date.now()
    if (now - lastActivityAt >= 2000 && !checkIdle()) lastActivityAt = now
  }

  function onVisibility() {
    if (document.visibilityState === 'visible' && !checkIdle()) lastActivityAt = Date.now()
  }

  function start() {
    lastActivityAt = Date.now()
    timer = setInterval(checkIdle, IDLE_TICK_MS)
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

  onMounted(start)
  onUnmounted(stop)
}
