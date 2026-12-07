// @vitest-environment nuxt
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import LoginPage from '~/pages/login.vue'

describe('登录页 组件', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('渲染标题、账号、密码输入框与登录按钮', async () => {
    const wrapper = await mountSuspended(LoginPage)
    expect(wrapper.text()).toContain('德育管理系统')
    expect(wrapper.text()).toContain('以班级为核心的德育评分管理')
    expect(wrapper.find('button').exists()).toBe(true)
    // 两个 textbox（账号、密码）
    const inputs = wrapper.findAll('input')
    expect(inputs.length).toBeGreaterThanOrEqual(2)
  })

  it('表单为空时提交显示错误提示', async () => {
    const wrapper = await mountSuspended(LoginPage)
    const form = wrapper.find('form')
    await form.trigger('submit')
    await new Promise((r) => setTimeout(r, 50))
    expect(wrapper.text()).toContain('请输入账号和密码')
  })

  it('演示账号提示可见，所有账号共用一个登录表单', async () => {
    const wrapper = await mountSuspended(LoginPage)
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.text()).toContain('g1')
    expect(wrapper.findAll('form')).toHaveLength(1)
    expect(wrapper.find('a[href="/student/login"]').exists()).toBe(false)
  })
})
