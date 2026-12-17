// @vitest-environment nuxt
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref, computed } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'

// mock useAuth：user 按当前用例切换（supervisor_manager / student / head_teacher）
const state = {
  user: ref<any>(null),
}
const apiCalls: string[] = []

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    user: state.user,
    api: async (url: string) => {
      apiCalls.push(url)
      if (url.startsWith('/api/admin/grades')) return [{ id: 1, name: '一年级' }, { id: 2, name: '二年级' }]
      if (url.startsWith('/api/admin/classes')) return [
        { id: 1, grade_id: 1, name: '一1班' },
        { id: 2, grade_id: 1, name: '一2班' },
        { id: 3, grade_id: 2, name: '二1班' },
      ]
      if (url.startsWith('/api/records')) return []
      return []
    },
    initFromStorage: () => {},
    voidRecord: async () => ({}),
  }),
}))

import RecordsPage from '~/pages/records.vue'

describe('记录查询页 · 文明礼仪监督员管理员（supervisor_manager）', () => {
  beforeEach(() => {
    apiCalls.length = 0
    state.user.value = {
      id: 99, account: 'supmgr', name: '监督员管理员', role: 'supervisor_manager', grade_id: null, class_id: null,
    }
  })

  it('超级管理员可跨年级筛选：年级下拉含「全部年级」，不锁定到某一 grade', async () => {
    const wrapper: any = await mountSuspended(RecordsPage)
    await new Promise((r) => setTimeout(r, 20))
    await wrapper.vm.$nextTick()
    const vm = wrapper.vm
    expect(vm.canCrossGrade).toBe(true)
    expect(vm.gradeOptions[0]).toMatchObject({ label: '全部年级', value: 'all' })
    expect(vm.gradeFilter).toBe('all')
    // 班级下拉按全部班级给出
    expect(vm.classOptions.some((o: any) => o.value === 3)).toBe(true)
  })

  it('只读：对记录没有撤销按钮（canVoidRecord 为 false）', async () => {
    const wrapper: any = await mountSuspended(RecordsPage)
    await new Promise((r) => setTimeout(r, 20))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="void-btn-1"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('记录查询')
  })

  it('普通学生的跨年级仍保持原样（student 也可跨年级）', async () => {
    state.user.value = {
      id: 5, account: 's1001', name: '监督员', role: 'student', grade_id: 1, class_id: null,
      allRoles: [{ role: 'student', grade_id: 1 }],
    }
    const wrapper: any = await mountSuspended(RecordsPage)
    await new Promise((r) => setTimeout(r, 20))
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.canCrossGrade).toBe(true)
  })
})
