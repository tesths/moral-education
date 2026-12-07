import type { AuthUser, RoleInfo } from './useAuthUtils'

export function useAuth() {
  const token = useState<string | null>('auth_token', () => null)
  const user = useState<AuthUser | null>('auth_user', () => null)
  const roles = useState<RoleInfo[]>('auth_roles', () => [])

  const isLoggedIn = computed(() => !!token.value)

  function persist() {
    if (import.meta.client) {
      if (token.value) localStorage.setItem('deyu_token', token.value)
      else localStorage.removeItem('deyu_token')
      if (user.value) localStorage.setItem('deyu_user', JSON.stringify(user.value))
      else localStorage.removeItem('deyu_user')
      if (roles.value.length) localStorage.setItem('deyu_roles', JSON.stringify(roles.value))
      else localStorage.removeItem('deyu_roles')
    }
  }

  function initFromStorage() {
    if (!import.meta.client) return
    const t = localStorage.getItem('deyu_token')
    const u = localStorage.getItem('deyu_user')
    const r = localStorage.getItem('deyu_roles')
    if (t) token.value = t
    if (u) { try { user.value = JSON.parse(u) } catch {} }
    if (r) { try { roles.value = JSON.parse(r) } catch {} }
  }

  async function login(account: string, password: string, portal?: 'student' | 'teacher') {
    const r = await $fetch<any>('/api/auth/login', { method: 'POST', body: { account, password, portal } })
    token.value = r.token
    user.value = r.user
    roles.value = Array.isArray(r.roles) ? r.roles : []
    persist()
    return r.user
  }

  async function fetchMe() {
    const r = await $fetch<any>('/api/auth/me', {
      headers: token.value ? { authorization: `Bearer ${token.value}` } : {},
    })
    user.value = r.user
    roles.value = Array.isArray(r.roles)
      ? r.roles
      : (Array.isArray(r.user?.allRoles) ? r.user.allRoles : [])
    persist()
    return r
  }

  /** 切换当前身份：后端校验归属并签发携带新 roleId 的 token */
  async function switchRole(roleId: number) {
    const r = await $fetch<any>('/api/auth/switch-role', {
      method: 'POST',
      headers: token.value ? { authorization: `Bearer ${token.value}` } : {},
      body: { roleId },
    })
    token.value = r.token
    user.value = r.user
    roles.value = Array.isArray(r.roles) ? r.roles : []
    persist()
    return r.user
  }

  function logout(redirectTo: string = '/login') {
    token.value = null
    user.value = null
    roles.value = []
    persist()
    navigateTo(redirectTo)
  }

  /** 统一带 token 的请求封装 */
  async function api<T = any>(path: string, opts: any = {}): Promise<T> {
    const headers: Record<string, string> = { ...(opts.headers || {}) }
    if (token.value) headers.authorization = `Bearer ${token.value}`
    try {
      return await $fetch<T>(path, { ...opts, headers })
    } catch (e: any) {
      if (e?.statusCode === 401) logout()
      const msg = e?.statusMessage || e?.data?.statusMessage || e?.message || '请求失败'
      throw new Error(msg)
    }
  }

  /** 撤销/作废一条加减分记录（权限由后端二次校验） */
  async function voidRecord(id: number) {
    return api(`/api/records/${id}/void`, { method: 'POST' })
  }

  return { token, user, roles, isLoggedIn, login, fetchMe, switchRole, logout, api, initFromStorage, voidRecord }
}
