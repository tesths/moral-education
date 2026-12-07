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
    token.value = localStorage.getItem('deyu_token')
    try {
      user.value = token.value ? JSON.parse(localStorage.getItem('deyu_user') || 'null') : null
    } catch {
      user.value = null
    }
    try {
      const stored = user.value ? JSON.parse(localStorage.getItem('deyu_roles') || '[]') : []
      roles.value = Array.isArray(stored) ? stored : []
    } catch {
      roles.value = []
    }
  }

  async function login(account: string, password: string) {
    const r = await $fetch<{ token: string, user: AuthUser, roles: RoleInfo[] }>('/api/auth/login', {
      method: 'POST', body: { account, password },
    })
    token.value = r.token
    user.value = r.user
    roles.value = Array.isArray(r.roles) ? r.roles : []
    persist()
    return r.user
  }

  async function fetchMe() {
    const sessionToken = token.value
    const r = await $fetch<any>('/api/auth/me', {
      headers: sessionToken ? { authorization: `Bearer ${sessionToken}` } : {},
    })
    if (token.value !== sessionToken) return r
    user.value = r.user
    roles.value = Array.isArray(r.roles)
      ? r.roles
      : (Array.isArray(r.user?.allRoles) ? r.user.allRoles : [])
    persist()
    return r
  }

  /** 切换当前身份：后端校验归属并签发携带新 roleId 的 token */
  async function switchRole(roleId: number) {
    const sessionToken = token.value
    if (!sessionToken) return
    const r = await $fetch<{ token: string, user: AuthUser, roles: RoleInfo[] }>('/api/auth/switch-role', {
      method: 'POST',
      headers: { authorization: `Bearer ${sessionToken}` },
      body: { roleId },
    })
    // 退出或另一次身份切换期间发出的旧请求不能恢复之前的会话。
    if (token.value !== sessionToken) return
    token.value = r.token
    user.value = r.user
    roles.value = Array.isArray(r.roles) ? r.roles : []
    persist()
    return r.user
  }

  function logout() {
    token.value = null
    user.value = null
    roles.value = []
    persist()
    return navigateTo('/login', { replace: true })
  }

  /** 统一带 token 的请求封装 */
  async function api<T = any>(path: string, opts: any = {}): Promise<T> {
    const headers: Record<string, string> = { ...(opts.headers || {}) }
    const sessionToken = token.value
    if (sessionToken) headers.authorization = `Bearer ${sessionToken}`
    try {
      return await $fetch<T>(path, { ...opts, headers })
    } catch (e: any) {
      if (e?.statusCode === 401 && token.value === sessionToken) logout()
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
