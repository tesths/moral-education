import { authRedirect } from '~/composables/useAuthUtils'

export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.server) return
  // SSR 无法读取 localStorage：水合期间若立即重定向，服务端渲染的页面与客户端 vnode 会不一致。
  // 首屏跳转交给 app.vue 的 onMounted 处理，这里只管水合后的正常导航。
  if (useNuxtApp().isHydrating || !to.matched.length) return

  const { token, user } = useAuth()
  const redirect = authRedirect(to.path, token.value, user.value)
  if (redirect) return navigateTo(redirect, { replace: true })
})
