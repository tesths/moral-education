import { menuFor, isMenuActive, type AuthUser } from '~/composables/useAuthUtils'
import { ANDROID_STUDENT_LOGIN, retiredStudentRedirect } from '~/utils/studentPortal'

function clearStudentBrowserSession() {
  localStorage.removeItem('deyu_token')
  localStorage.removeItem('deyu_user')
  localStorage.removeItem('deyu_roles')
}

export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.server) return
  // SSR 无法读取 localStorage：水合期间若立即重定向，服务端渲染的页面与客户端 vnode 会不一致。
  // 首屏跳转交给 app.vue 的 onMounted 处理，这里只管水合后的正常导航。
  if (useNuxtApp().isHydrating) return

  const token = localStorage.getItem('deyu_token')
  let user: AuthUser | null = null
  try {
    const raw = localStorage.getItem('deyu_user')
    user = raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    user = null
  }

  const retiredRedirect = retiredStudentRedirect(to.path, user?.role)
  if (retiredRedirect) {
    if (user?.role === 'student') clearStudentBrowserSession()
    return navigateTo(retiredRedirect)
  }

  // ---------- 教师端区域 ----------
  if (!token && to.path !== '/login') {
    return navigateTo('/login')
  }
  if (token && to.path === '/login') {
    if (user?.role === 'student') {
      clearStudentBrowserSession()
      return navigateTo(ANDROID_STUDENT_LOGIN)
    }
    return navigateTo('/')
  }
  if (!token || to.path === '/login') return

  if (!user) return navigateTo('/login')
  // A student token can never grant access to teacher pages.
  if (user.role === 'student') {
    clearStudentBrowserSession()
    return navigateTo(ANDROID_STUDENT_LOGIN)
  }

  // 按角色的路由白名单：与顶部菜单同源，防止直接输 URL 越权
  const allowed = menuFor(user)
  if (!allowed.some((item) => isMenuActive(to.path, item.to))) {
    return navigateTo('/')
  }
})
