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
