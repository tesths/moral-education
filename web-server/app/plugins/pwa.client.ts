// 已停用 PWA：不再注册 Service Worker，也不再提示安装。
// 保留客户端清理逻辑——若用户设备上残留旧的 Service Worker / 缓存，
// 这里主动注销并清空，避免继续跑旧页面或拦截请求。

const APP_BUILD = 'deyu-build-2026-12-08-01'
const BUILD_KEY = 'deyu_app_build'
const RELOAD_KEY = 'deyu_sw_purge_reloaded'

export default defineNuxtPlugin(() => {
  if (!import.meta.client) return
  if (!('serviceWorker' in navigator)) return

  async function purgeStale() {
    // 只清理一次（按构建版本记录），避免每次进页面都刷
    let stored: string | null = null
    try { stored = localStorage.getItem(BUILD_KEY) } catch {}
    if (stored === APP_BUILD) return

    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister().catch(() => {})))
      if (window.caches?.keys) {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})))
      }
      localStorage.setItem(BUILD_KEY, APP_BUILD)
      localStorage.removeItem('deyu_pwa_install_dismissed_until')
    } catch {}
  }

  purgeStale()
})
