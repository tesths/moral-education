import { menuFor, isMenuActive, type AuthUser } from '~/composables/useAuthUtils'

const STUDENT_HOME = '/student'
const STUDENT_LOGIN = '/student/login'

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

  const isStudentArea = to.path === STUDENT_HOME || to.path.startsWith(STUDENT_HOME + '/')
  const isStudentLogin = to.path === STUDENT_LOGIN

  // ---------- 学生端区域 ----------
  if (isStudentArea) {
    // 学生端登录页：已登录学生直接进首页；其余放行
    if (isStudentLogin) {
      if (token && user?.role === 'student') return navigateTo(STUDENT_HOME)
      return
    }
    // 学生端其它页：必须已登录且身份是 student
    if (!token || !user) return navigateTo(STUDENT_LOGIN)
    if (user.role !== 'student') return navigateTo(STUDENT_LOGIN)
    return
  }

  // ---------- 教师端区域 ----------
  if (!token && to.path !== '/login') {
    return navigateTo('/login')
  }
  if (token && to.path === '/login') {
    // 学生身份误入教师端登录页：引导到学生端
    if (user?.role === 'student') return navigateTo(STUDENT_HOME)
    return navigateTo('/')
  }
  if (!token || to.path === '/login') return

  if (!user) return navigateTo('/login')
  // 学生身份不得进入教师端任何页面
  if (user.role === 'student') return navigateTo(STUDENT_HOME)

  // 按角色的路由白名单：与顶部菜单同源，防止直接输 URL 越权
  const allowed = menuFor(user)
  if (!allowed.some((item) => isMenuActive(to.path, item.to))) {
    return navigateTo('/')
  }
})
