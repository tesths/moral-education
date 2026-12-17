// @vitest-environment nuxt
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { mountSuspended } from '@nuxt/test-utils/runtime'

// mock $fetch：后台页面首屏会拉 users / grades / classes / rules
const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

import AdminPage from '../../app/pages/admin.vue'

function mockInitialData() {
  fetchMock.mockImplementation((url: string) => {
    if (url === '/api/admin/users') return Promise.resolve([])
    if (url === '/api/admin/grades') {
      return Promise.resolve([
        { id: 1, name: '一年级' },
        { id: 2, name: '二年级' },
        { id: 3, name: '三年级' },
      ])
    }
    if (url === '/api/admin/classes') return Promise.resolve([])
    if (url === '/api/admin/rules') return Promise.resolve([])
    return Promise.resolve({})
  })
}

async function mountAdmin() {
  const wrapper = await mountSuspended(AdminPage)
  // 等待 onMounted 里的 loadAll 完成
  await new Promise((r) => setTimeout(r, 0))
  await wrapper.vm.$nextTick()
  return wrapper
}

describe('后台「文明礼仪监督员（多选年级）」格子', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    mockInitialData()
    if (import.meta.client) localStorage.clear()
  })

  it('勾选年级后生成对应的多条 student 身份，可提交多年级', async () => {
    const wrapper: any = await mountAdmin()
    const vm = wrapper.vm
    // 初始应只有一条默认身份
    expect(vm.uf.roles.length).toBe(1)

    // 模拟勾选一年级、三年级
    vm.toggleSupervisorGrade(1, true)
    vm.toggleSupervisorGrade(3, true)
    await wrapper.vm.$nextTick()

    expect(vm.isSupervisorGrade(1)).toBe(true)
    expect(vm.isSupervisorGrade(3)).toBe(true)
    expect(vm.isSupervisorGrade(2)).toBe(false)

    const students = vm.uf.roles.filter((r: any) => r.role === 'student')
    expect(students.map((r: any) => Number(r.grade_id)).sort()).toEqual([1, 3])
    // 空的默认班主任占位行应已被移除
    expect(vm.uf.roles.some((r: any) => r.role === 'head_teacher' && r.grade_id === 'none')).toBe(false)
    // 主身份应存在且为监督员
    const primary = vm.uf.roles.find((r: any) => r.is_primary)
    expect(primary.role).toBe('student')

    // 提交 payload 结构正确
    const payload = vm.rolePayload()
    expect(payload.filter((r: any) => r.role === 'student').length).toBe(2)
    expect(payload.filter((r: any) => r.is_primary).length).toBe(1)
  })

  it('取消勾选年级会移除对应 student 身份', async () => {
    const wrapper: any = await mountAdmin()
    const vm = wrapper.vm
    vm.toggleSupervisorGrade(1, true)
    vm.toggleSupervisorGrade(2, true)
    await wrapper.vm.$nextTick()
    expect(vm.uf.roles.filter((r: any) => r.role === 'student').length).toBe(2)

    vm.toggleSupervisorGrade(1, false)
    await wrapper.vm.$nextTick()
    const students = vm.uf.roles.filter((r: any) => r.role === 'student')
    expect(students.length).toBe(1)
    expect(Number(students[0].grade_id)).toBe(2)
    expect(vm.isSupervisorGrade(1)).toBe(false)
  })

  it('全部取消后保留至少一条身份且主身份标记仍存在', async () => {
    const wrapper: any = await mountAdmin()
    const vm = wrapper.vm
    vm.toggleSupervisorGrade(1, true)
    await wrapper.vm.$nextTick()
    vm.toggleSupervisorGrade(1, false)
    await wrapper.vm.$nextTick()
    expect(vm.uf.roles.length).toBeGreaterThanOrEqual(1)
    expect(vm.uf.roles.some((r: any) => r.is_primary)).toBe(true)
  })
})

describe('学生账号 · 文明礼仪监督员管理员（只读）类型切换', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    mockInitialData()
    if (import.meta.client) localStorage.clear()
  })

  it('切到「文明礼仪监督员管理员」→ uf.roles 变成一条 supervisor_manager 主身份（不绑年级）', async () => {
    const wrapper: any = await mountAdmin()
    const vm = wrapper.vm
    vm.tab = 'students'
    await wrapper.vm.$nextTick()
    expect(vm.isStudentTab).toBe(true)
    expect(vm.isSupervisorManagerAccount).toBe(false)

    vm.setStudentKind('supervisor_manager')
    await wrapper.vm.$nextTick()

    expect(vm.isSupervisorManagerAccount).toBe(true)
    expect(vm.uf.roles).toEqual([{ role: 'supervisor_manager', grade_id: 'none', class_id: 'none', is_primary: true }])
    expect(vm.rolePayload()).toEqual([{ role: 'supervisor_manager', grade_id: null, class_id: null, is_primary: true }])
    expect(vm.validateRolesBeforeSubmit()).toBeNull()
  })

  it('切回「文明礼仪监督员」→ 恢复默认身份，仍需勾选授权年级', async () => {
    const wrapper: any = await mountAdmin()
    const vm = wrapper.vm
    vm.tab = 'students'
    await wrapper.vm.$nextTick()
    vm.setStudentKind('supervisor_manager')
    await wrapper.vm.$nextTick()
    vm.setStudentKind('student')
    await wrapper.vm.$nextTick()

    expect(vm.isSupervisorManagerAccount).toBe(false)
    expect(vm.validateRolesBeforeSubmit()).toBe('学生账号至少勾选一个授权年级')
    vm.toggleSupervisorGrade(1, true)
    await wrapper.vm.$nextTick()
    expect(vm.validateRolesBeforeSubmit()).toBeNull()
  })

  it('监督员管理员属于「学生账号」（不在教师账号列表里）', async () => {
    const wrapper: any = await mountAdmin()
    const vm = wrapper.vm
    expect(vm.isStudentAccount({ roles: [{ role: 'supervisor_manager' }], role: 'supervisor_manager' })).toBe(true)
    expect(vm.isStudentAccount({ roles: [{ role: 'student', grade_id: 1 }], role: 'student' })).toBe(true)
    expect(vm.isStudentAccount({ roles: [{ role: 'head_teacher' }], role: 'head_teacher' })).toBe(false)
  })
})
