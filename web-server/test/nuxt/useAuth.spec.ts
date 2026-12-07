// @vitest-environment nuxt
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'

// mock $fetch
const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

// 在 nuxt 环境下定义 composable 需要一个 setup 作用域；用 defineComponent + mountSuspended
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h } from 'vue'

function makeHarness() {
  let auth: any
  const Comp = defineComponent({
    setup() {
      auth = useAuth()
      return () => h('div')
    },
  })
  return { Comp, getAuth: () => auth }
}

describe('useAuth (nuxt env)', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    if (import.meta.client) localStorage.clear()
  })

  it('login 成功后保存 token 与 user', async () => {
    fetchMock.mockResolvedValueOnce({ token: 'tk-123', user: { id: 1, account: 'admin', name: '管理员', role: 'admin', grade_id: null, class_id: null } })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    const u = await a.login('admin', 'pw')
    expect(u.role).toBe('admin')
    expect(a.token.value).toBe('tk-123')
    expect(a.isLoggedIn.value).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST', body: { account: 'admin', password: 'pw' },
    })
  })

  it('fetchMe 更新 user', async () => {
    fetchMock.mockResolvedValueOnce({ user: { id: 2, account: 't1001', name: '王老师', role: 'head_teacher', grade_id: 1, class_id: 1 } })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    const me = await a.fetchMe()
    expect(me.user.role).toBe('head_teacher')
    expect(a.user.value.name).toBe('王老师')
  })

  it('logout 清空登录态', async () => {
    fetchMock.mockResolvedValueOnce({ token: 'tk', user: { id: 1, account: 'a', name: 'n', role: 'admin', grade_id: null, class_id: null } })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    await a.login('a', 'b')
    expect(a.isLoggedIn.value).toBe(true)
    a.logout()
    expect(a.token.value).toBe(null)
    expect(a.isLoggedIn.value).toBe(false)
  })

  it('api 封装携带 Authorization 头', async () => {
    fetchMock.mockResolvedValueOnce({ records: [] })
    fetchMock.mockResolvedValueOnce({ token: 'tk', user: { id: 1, account: 'a', name: 'n', role: 'admin', grade_id: null, class_id: null } })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    // 先设置 token（直接赋值
    a.token.value = 'tk'
    const res = await a.api('/api/records')
    expect(res).toEqual({ records: [] })
    const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    expect(call[1].headers.authorization).toBe('Bearer tk')
  })

  it('api 遇 401 抛错并登出', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('unauth'), { statusCode: 401, data: { statusMessage: '未登录' } }))
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = 'tk'
    await expect(a.api('/api/records')).rejects.toThrow()
    expect(a.isLoggedIn.value).toBe(false)
  })

  it('initFromStorage 从 localStorage 恢复 token 与 user', async () => {
    localStorage.setItem('deyu_token', 'tk-storage')
    localStorage.setItem('deyu_user', JSON.stringify({ id: 7, account: 'g1', name: '一年级主任', role: 'grade_director', grade_id: 1, class_id: null }))
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    expect(a.token.value).toBe(null)
    a.initFromStorage()
    expect(a.token.value).toBe('tk-storage')
    expect(a.user.value.role).toBe('grade_director')
    expect(a.isLoggedIn.value).toBe(true)
  })

  it('initFromStorage 遇到损坏的 user JSON 时忽略、不抛错', async () => {
    localStorage.setItem('deyu_token', 'tk-ok')
    localStorage.setItem('deyu_user', '{not-json')
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    // useState 在用例间共享，显式重置后再测 initFromStorage
    a.token.value = null
    a.user.value = null
    expect(() => a.initFromStorage()).not.toThrow()
    expect(a.token.value).toBe('tk-ok')
    expect(a.user.value).toBe(null)
  })

  it('initFromStorage 无存储内容时保持未登录', async () => {
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = null
    a.user.value = null
    a.initFromStorage()
    expect(a.token.value).toBe(null)
    expect(a.user.value).toBe(null)
  })

  it('api 未登录时不带 Authorization 头', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = null
    await a.api('/api/auth/me')
    const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    expect(call[1].headers.authorization).toBeUndefined()
  })

  it('api 透传自定义 headers 并合并 Authorization', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = 'tk-merge'
    await a.api('/api/records', { method: 'POST', headers: { 'x-test': 'yes' } })
    const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    expect(call[1].headers['x-test']).toBe('yes')
    expect(call[1].headers.authorization).toBe('Bearer tk-merge')
    expect(call[1].method).toBe('POST')
  })

  it('api 错误按 statusMessage / data.statusMessage / message 兜底', async () => {
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('fallback'), { statusCode: 500, statusMessage: '顶层消息' }))
    await expect(a.api('/x')).rejects.toThrow('顶层消息')
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('fallback'), { statusCode: 500, data: { statusMessage: '数据消息' } }))
    await expect(a.api('/x')).rejects.toThrow('数据消息')
    fetchMock.mockRejectedValueOnce(new Error('仅有 message'))
    await expect(a.api('/x')).rejects.toThrow('仅有 message')
    fetchMock.mockRejectedValueOnce({})
    await expect(a.api('/x')).rejects.toThrow('请求失败')
  })

  it('logout 清空 localStorage 中的登录态', async () => {
    fetchMock.mockResolvedValueOnce({ token: 'tk', user: { id: 1, account: 'a', name: 'n', role: 'admin', grade_id: null, class_id: null } })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    await a.login('a', 'b')
    expect(localStorage.getItem('deyu_token')).toBe('tk')
    a.logout()
    expect(localStorage.getItem('deyu_token')).toBe(null)
    expect(localStorage.getItem('deyu_user')).toBe(null)
  })

  // ---- 多身份 ----
  const ROLES: any[] = [
    { id: 11, role: 'grade_director', grade_id: 1, class_id: null, grade_name: '一年级', class_name: null, is_primary: true },
    { id: 12, role: 'head_teacher', grade_id: 1, class_id: 1, grade_name: '一年级', class_name: '一1班', is_primary: false },
  ]

  it('login 成功后保存 roles 到 deyu_roles', async () => {
    fetchMock.mockResolvedValueOnce({ token: 'tk-roles', user: { id: 3, account: 'u', name: '用户', role: 'grade_director', grade_id: 1, class_id: null, roleId: 11, allRoles: ROLES }, roles: ROLES })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = null
    a.user.value = null
    a.roles.value = []
    await a.login('u', 'pw')
    expect(a.roles.value).toEqual(ROLES)
    expect(JSON.parse(localStorage.getItem('deyu_roles')!)).toEqual(ROLES)
  })

  it('fetchMe 更新 user 与 roles 并持久化', async () => {
    const newRoles = [ROLES[1]]
    fetchMock.mockResolvedValueOnce({ user: { id: 3, account: 'u', name: '用户', role: 'head_teacher', grade_id: 1, class_id: 1, roleId: 12, allRoles: newRoles }, roles: newRoles })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = 'tk-me'
    a.user.value = null
    a.roles.value = []
    const me = await a.fetchMe()
    expect(me.user.role).toBe('head_teacher')
    expect(a.user.value?.roleId).toBe(12)
    expect(a.roles.value).toEqual(newRoles)
    expect(JSON.parse(localStorage.getItem('deyu_roles')!)).toEqual(newRoles)
  })

  it('fetchMe 响应无 roles 时回退 user.allRoles', async () => {
    fetchMock.mockResolvedValueOnce({ user: { id: 3, account: 'u', name: '用户', role: 'head_teacher', grade_id: 1, class_id: 1, roleId: 12, allRoles: ROLES } })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = null
    a.user.value = null
    a.roles.value = []
    await a.fetchMe()
    expect(a.roles.value).toEqual(ROLES)
  })

  it('switchRole 成功更新 token/user/roles 并持久化', async () => {
    const switchedUser = { id: 3, account: 'u', name: '用户', role: 'head_teacher', grade_id: 1, class_id: 1, roleId: 12, allRoles: ROLES }
    fetchMock.mockResolvedValueOnce({ token: 'tk-switched', user: switchedUser, roles: ROLES, currentRoleId: 12 })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = 'tk-old'
    a.user.value = null
    a.roles.value = []
    const u = await a.switchRole(12)
    expect(u.role).toBe('head_teacher')
    expect(a.token.value).toBe('tk-switched')
    expect(a.user.value?.roleId).toBe(12)
    expect(a.roles.value).toEqual(ROLES)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/switch-role', expect.objectContaining({
      method: 'POST',
      body: { roleId: 12 },
      headers: { authorization: 'Bearer tk-old' },
    }))
    expect(JSON.parse(localStorage.getItem('deyu_user')!)).toMatchObject({ roleId: 12 })
    expect(JSON.parse(localStorage.getItem('deyu_roles')!)).toEqual(ROLES)
  })

  it('退出后返回的切换身份响应不会恢复会话', async () => {
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = 'tk-old'
    let resolve!: (value: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise((r) => { resolve = r }))

    const switched = a.switchRole(12)
    await a.logout()
    resolve({ token: 'tk-switched', user: { role: 'head_teacher' }, roles: ROLES })

    await expect(switched).resolves.toBeUndefined()
    expect(a.isLoggedIn.value).toBe(false)
    expect(localStorage.getItem('deyu_token')).toBeNull()
  })

  it('切换身份后，旧身份的个人信息和 401 响应不影响新会话', async () => {
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = 'tk-old'
    let resolveMe!: (value: unknown) => void
    let rejectApi!: (reason: Error) => void
    fetchMock.mockReturnValueOnce(new Promise((resolve) => { resolveMe = resolve }))
    fetchMock.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectApi = reject }))
    fetchMock.mockResolvedValueOnce({ token: 'tk-switched', user: { role: 'head_teacher' }, roles: ROLES })

    const oldMe = a.fetchMe()
    const oldApi = a.api('/api/records')
    await a.switchRole(12)
    resolveMe({ user: { role: 'grade_director' }, roles: [ROLES[0]] })
    const rejected = expect(oldApi).rejects.toThrow('旧会话失效')
    rejectApi(Object.assign(new Error('旧会话失效'), { statusCode: 401 }))

    await Promise.all([oldMe, rejected])
    expect(a.user.value.role).toBe('head_teacher')
    expect(localStorage.getItem('deyu_token')).toBe('tk-switched')
    expect(JSON.parse(localStorage.getItem('deyu_user')!)).toMatchObject({ role: 'head_teacher' })
  })

  it('initFromStorage 恢复 roles', async () => {
    localStorage.setItem('deyu_token', 'tk-storage')
    localStorage.setItem('deyu_user', JSON.stringify({ role: 'grade_director' }))
    localStorage.setItem('deyu_roles', JSON.stringify(ROLES))
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = null
    a.user.value = null
    a.roles.value = []
    a.initFromStorage()
    expect(a.roles.value).toEqual(ROLES)
  })

  it('initFromStorage 遇到损坏的 roles JSON 时忽略、不抛错', async () => {
    localStorage.setItem('deyu_token', 'tk-storage')
    localStorage.setItem('deyu_user', JSON.stringify({ role: 'grade_director' }))
    localStorage.setItem('deyu_roles', '{not-json')
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.token.value = null
    a.user.value = null
    a.roles.value = []
    expect(() => a.initFromStorage()).not.toThrow()
    expect(a.roles.value).toEqual([])
  })

  it('logout 清空 deyu_roles 与 roles 状态', async () => {
    fetchMock.mockResolvedValueOnce({ token: 'tk', user: { id: 3, account: 'u', name: '用户', role: 'grade_director', grade_id: 1, class_id: null, roleId: 11, allRoles: ROLES }, roles: ROLES })
    const { Comp, getAuth } = makeHarness()
    await mountSuspended(Comp)
    const a = getAuth()
    a.roles.value = []
    await a.login('u', 'pw')
    expect(localStorage.getItem('deyu_roles')).toBeTruthy()
    a.logout()
    expect(a.roles.value).toEqual([])
    expect(localStorage.getItem('deyu_roles')).toBe(null)
  })
})
