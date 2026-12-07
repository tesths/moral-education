import { ref, computed, onMounted, onUnmounted } from 'vue'

/**
 * PWA 安装状态与引导逻辑。
 *
 * - 已安装（standalone 显示模式或 iOS navigator.standalone）→ installed=true，不提示。
 * - Android / 桌面 Chrome：监听 beforeinstallprompt，缓存事件，用户点击后再 prompt()。
 * - iOS Safari：无 beforeinstallprompt，退化为「手动添加到主屏幕」图文引导。
 * - 用户关闭过 → 记录到 localStorage，一段时间内不再打扰。
 */
const STORAGE_KEY = 'deyu_pwa_install_dismissed_until'

/** @type {any} 全局缓存的 beforeinstallprompt 事件（单例） */
let deferredPrompt: any = null

export type InstallPlatform = 'ios' | 'android' | 'desktop' | 'unknown'

export function usePwaInstall() {
  const installed = ref(false)
  const canPrompt = ref(false) // 有原生 beforeinstallprompt 可用（Android/Chrome/Edge）
  const dismissed = ref(false)
  const isIos = ref(false)
  const isStandalone = ref(false)

  const platform = computed<InstallPlatform>(() => {
    if (typeof navigator === 'undefined') return 'unknown'
    const ua = navigator.userAgent || ''
    const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1)
    if (ios) return 'ios'
    if (/android/i.test(ua)) return 'android'
    return 'desktop'
  })

  // 是否在微信/QQ/微博等「内置浏览器」中打开——这类环境无法"添加到主屏幕"，需引导用系统浏览器打开
  const isInAppBrowser = computed(() => {
    if (typeof navigator === 'undefined') return false
    const ua = navigator.userAgent || ''
    return /MicroMessenger|QQ\/|Weibo|AlipayClient|DingTalk|Lark|Feishu|wxwork/i.test(ua)
  })

  // 支持 ?pwa=ios / ?pwa=android / ?pwa=1 强制预览安装引导（用于老师/客服查看安装方式）
  const forcePreview = computed<InstallPlatform | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      const q = new URLSearchParams(window.location.search).get('pwa')
      if (q === 'ios' || q === 'android') return q
      if (q === '1' || q === 'true') return platform.value === 'desktop' ? 'ios' : platform.value
    } catch {}
    return null
  })

  /** 实际展示所用的平台（预览时以强制值为准） */
  const displayPlatform = computed<InstallPlatform>(() => forcePreview.value ?? platform.value)

  /** 是否应展示安装引导横幅 */
  const shouldShow = computed(() => {
    if (installed.value) return false // 已安装（standalone）就不提示
    if (forcePreview.value) return true
    if (isInAppBrowser.value) return true // 微信/QQ 内置浏览器：提示改用系统浏览器打开
    // 未安装：iOS 直接可用「添加到主屏幕」，始终提示手动指引；
    // Android/Chrome：拿到 beforeinstallprompt 才展示原生按钮。
    // 注意：不因「以后再说」而长期隐藏——用户希望「没安装就一直能再次提醒」，
    // 「以后再说」只关闭当次（组件内 visible=false），下次进入仍会提示。
    if (platform.value === 'ios') return true
    return canPrompt.value
  })

  function refreshStandalone() {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia?.('(display-mode: standalone)').matches
    const iosStandalone = (window.navigator as any).standalone === true
    isStandalone.value = !!mq || !!iosStandalone
    installed.value = isStandalone.value
  }

  function readDismissed() {
    try {
      const until = Number(localStorage.getItem(STORAGE_KEY) || '0')
      dismissed.value = until > Date.now()
    } catch {
      dismissed.value = false
    }
  }

  function dismiss(days = 14) {
    dismissed.value = true
    try {
      localStorage.setItem(STORAGE_KEY, String(Date.now() + days * 86400_000))
    } catch {}
  }

  async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!deferredPrompt) return 'unavailable'
    try {
      deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      deferredPrompt = null
      canPrompt.value = false
      if (choice?.outcome === 'accepted') {
        refreshStandalone()
        return 'accepted'
      }
      return 'dismissed'
    } catch {
      return 'unavailable'
    }
  }

  function onBeforeInstall(e: Event) {
    e.preventDefault()
    deferredPrompt = e
    canPrompt.value = true
  }
  function onInstalled() {
    installed.value = true
    canPrompt.value = false
  }

  onMounted(() => {
    refreshStandalone()
    readDismissed()
    isIos.value = platform.value === 'ios'
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    const mq = window.matchMedia?.('(display-mode: standalone)')
    mq?.addEventListener?.('change', refreshStandalone)
  })

  onUnmounted(() => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstall)
    window.removeEventListener('appinstalled', onInstalled)
  })

  return {
    installed,
    canPrompt,
    dismissed,
    shouldShow,
    platform,
    displayPlatform,
    forcePreview,
    isIos,
    isStandalone,
    isInAppBrowser,
    promptInstall,
    dismiss,
  }
}
