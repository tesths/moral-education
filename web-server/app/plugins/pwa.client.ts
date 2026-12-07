// PWA Service Worker 注册 + 旧缓存自愈（仅客户端）。
// 生产构建下 /sw.js 由 public/ 提供。
//
// 自愈目的：用户设备上若残留旧的 Service Worker / 缓存，会继续跑旧页面。
// 这里用「构建版本号」比对：新版 JS 运行时的 APP_BUILD 与本地记录不一致时，
// 自动注销所有旧 SW、清空所有 cache，并整页刷新一次，让新版彻底接管。
// APP_BUILD 与 public/sw.js 的 CACHE_VERSION 同步递增。

const APP_BUILD = 'deyu-build-2026-12-07-11'
const BUILD_KEY = 'deyu_app_build'
const RELOAD_KEY = 'deyu_sw_heal_reloaded'

export default defineNuxtPlugin(() => {
  if (!import.meta.client) return
  if (!('serviceWorker' in navigator)) return

  const isSecure = window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1'
  if (!isSecure) return

  // ---- 1) 旧缓存自愈 ----
  async function healStaleBuild() {
    let stored: string | null = null
    try { stored = localStorage.getItem(BUILD_KEY) } catch {}
    if (stored === APP_BUILD) return // 已是当前版本，无需自愈
    if (stored === null) {
      try { localStorage.setItem(BUILD_KEY, APP_BUILD) } catch {}
      return
    }

    // 版本不一致：清掉旧 SW 与缓存，只做一次整页刷新（防循环）
    const alreadyReloaded = (() => { try { return sessionStorage.getItem(RELOAD_KEY) === APP_BUILD } catch { return false } })()
    if (alreadyReloaded) {
      // 已刷新过一次仍不一致（极端情况），只更新记录，不再刷新，避免死循环
      try { localStorage.setItem(BUILD_KEY, APP_BUILD) } catch {}
      return
    }
    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister().catch(() => {})))
      if (window.caches?.keys) {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})))
      }
      localStorage.setItem(BUILD_KEY, APP_BUILD)
      sessionStorage.setItem(RELOAD_KEY, APP_BUILD)
    } catch {}
    // 整页刷新，加载最新版
    window.location.reload()
  }

  // ---- 2) 注册 SW + 主动检查更新 ----
  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => { reg.update().catch(() => {}) })
      .catch((err) => { console.warn('[pwa] Service Worker 注册失败：', err) })
  }

  // 先自愈（可能会刷新页面，刷新后本函数不再继续），再注册
  healStaleBuild().then(() => {
    if (document.readyState === 'complete') register()
    else window.addEventListener('load', register, { once: true })
  })
})
