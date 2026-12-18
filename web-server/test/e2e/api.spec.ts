import { describe, it, expect } from 'vitest'
import { setup, $fetch } from '@nuxt/test-utils/e2e'
import { fileURLToPath } from 'node:url'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { signToken } from '../../server/utils/jwt'

const tmpDb = join(mkdtempSync(join(tmpdir(), 'deyu-e2e-')), 'test.db')
process.env.DEYU_DB = tmpDb

async function login(account: string, password: string): Promise<string> {
  const r = await $fetch('/api/auth/login', { method: 'POST', body: { account, password } })
  return (r as any).token
}
const auth = (token: string) => ({ headers: { authorization: `Bearer ${token}` } })

async function expectStatus(promise: Promise<any>, codes: number[]) {
  try {
    await promise
  } catch (e: any) {
    expect(codes).toContain(e.statusCode)
    return
  }
  throw new Error(`expected HTTP ${codes.join('/')}, but request succeeded`)
}

await setup({
  rootDir: fileURLToPath(new URL('../..', import.meta.url)),
  build: true,
  server: true,
  env: { DEYU_DB: tmpDb, JWT_SECRET: 'e2e-secret' },
})

describe('E2E: Web 统一登录入口', () => {
  it.each(['/student', '/student/login', '/student/record', '/student/mine'])(
    '%s 已不再注册为网页路由',
    async (path) => {
      await expect($fetch(path)).rejects.toMatchObject({ statusCode: 404 })
    },
  )

  it('/login 提供统一的账号登录表单', async () => {
    const page = String(await $fetch('/login'))
    expect(page).toContain('data-testid="login-btn"')
    expect(page).not.toContain('href="/student')
  })

  it('/ 的 SSR 首屏不是空白（等待客户端恢复身份时显示加载占位）', async () => {
    // 2026-12-14 白屏事故：SSR 时 authReady=false → <NuxtLayout v-if> 不渲染 → #__nuxt 为空。
    // 之后若 JS 资源加载失败，页面就永远是一片白。现在必须有可见的占位提示。
    const page = String(await $fetch('/'))
    expect(page).toContain('data-testid="app-boot"')
    expect(page).toContain('正在加载…')
  })
})

describe('E2E: 服务探针', () => {
  it('/api/health 无需数据库或登录即可返回 liveness', async () => {
    const response = await $fetch('/api/health', { headers: { accept: 'application/json' } }) as any
    expect(response.status).toBe('ok')
    expect(response.service).toBe('deyu-management')
    expect(response.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })
})

describe('E2E: 认证', () => {
  it('正确账号密码登录返回 token、roles 与 currentRoleId', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'admin', password: 'admin123' } })
    expect(r.token).toBeTruthy()
    expect(r.user.role).toBe('admin')
    expect(Array.isArray(r.roles)).toBe(true)
    expect(r.roles.length).toBeGreaterThan(0)
    expect(r.currentRoleId).toBeTruthy()
    expect(r.user.roleId).toBe(r.currentRoleId)
  })
  it('错误密码 401', async () => {
    await expect($fetch('/api/auth/login', { method: 'POST', body: { account: 'admin', password: 'x' } })).rejects.toMatchObject({ statusCode: 401 })
  })
  it('/api/auth/me 需要登录', async () => {
    await expect($fetch('/api/auth/me')).rejects.toMatchObject({ statusCode: 401 })
  })
  it('/api/auth/me 返回年级主任信息', async () => {
    const t = await login('g1', '123456')
    const me: any = await $fetch('/api/auth/me', auth(t))
    expect(me.user.role).toBe('grade_director')
    expect(me.grade.name).toBe('一年级')
  })
  it('admin token 调 /api/auth/me 仍得到主身份 admin', async () => {
    const adminT = await login('admin', 'admin123')
    const me: any = await $fetch('/api/auth/me', auth(adminT))
    expect(me.user.role).toBe('admin')
    expect(me.user.grade_id).toBeNull()
    expect(me.user.class_id).toBeNull()
  })
  it('旧 token（payload 无 roleId）回退主身份', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'admin', password: 'admin123' } })
    const legacyToken = await signToken(
      { id: r.user.id, account: 'admin', role: 'admin', name: r.user.name },
      // 与 nuxt.config.ts 的 runtimeConfig.jwtSecret 保持一致（setup 的 JWT_SECRET 不会覆盖它）
      'deyu-local-secret',
    )
    const me: any = await $fetch('/api/auth/me', auth(legacyToken))
    expect(me.user.role).toBe('admin')
    expect(me.user.roleId).toBe(r.currentRoleId)
  })
})

describe('E2E: 网页统一登录与 Android 角色白名单', () => {
  it('portal=student 时学生账号可登录', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 's1001', password: '123456', portal: 'student' } })
    expect(r.token).toBeTruthy()
    expect(r.user.role).toBe('student')
  })
  it('portal=student 时非学生账号被拒 403（不签发 token）', async () => {
    await expect($fetch('/api/auth/login', { method: 'POST', body: { account: 'g1', password: '123456', portal: 'student' } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/auth/login', { method: 'POST', body: { account: 'admin', password: 'admin123', portal: 'student' } }))
      .rejects.toMatchObject({ statusCode: 403 })
  })
  it.each([['s1001', 'student'], ['g1', 'grade_director']])(
    '统一登录 %s 由服务端返回当前身份 %s',
    async (account, role) => {
      const token = await login(account, '123456')
      expect(token).toBeTruthy()
      const me: any = await $fetch('/api/auth/me', auth(token))
      expect(me.user.role).toBe(role)
    },
  )
})

describe('E2E: 多身份切换', () => {
  it('切换到另一个身份后，新 token 的 /api/auth/me 反映新角色与绑定', async () => {
    const adminT = await login('admin', 'admin123')
    // 通过后台创建一个拥有两条身份的账号：一年级班主任（主） + 二年级年级主任
    await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2emulti', name: '多身份老师', password: 'pw123',
        roles: [
          { role: 'head_teacher', grade_id: 1, class_id: 1, is_primary: true },
          { role: 'grade_director', grade_id: 2 },
        ],
      },
      ...auth(adminT),
    })

    // 后台列表应聚合出两条身份（主身份在前），供管理端回填编辑
    const users: any[] = await $fetch('/api/admin/users', auth(adminT))
    const createdUser = users.find((u) => u.account === 'e2emulti')
    expect(createdUser?.roles?.length).toBe(2)
    expect(createdUser.roles[0]).toMatchObject({ role: 'head_teacher', is_primary: true })
    expect(createdUser.roles[1]).toMatchObject({ role: 'grade_director', grade_id: 2 })

    const logged: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'e2emulti', password: 'pw123' } })
    expect(logged.roles.length).toBeGreaterThanOrEqual(2)
    expect(logged.user.role).toBe('head_teacher')
    const target = logged.roles.find((r: any) => r.role === 'grade_director')
    expect(target).toBeTruthy()
    expect(target.id).not.toBe(logged.currentRoleId)

    const switched: any = await $fetch('/api/auth/switch-role', {
      method: 'POST',
      body: { roleId: target.id },
      ...auth(logged.token),
    })
    expect(switched.token).toBeTruthy()
    expect(switched.token).not.toBe(logged.token)
    expect(switched.currentRoleId).toBe(target.id)
    expect(switched.user.role).toBe('grade_director')
    expect(switched.user.grade_id).toBe(2)

    const me: any = await $fetch('/api/auth/me', auth(switched.token))
    expect(me.user.role).toBe('grade_director')
    expect(me.user.roleId).toBe(target.id)
    expect(me.user.grade_id).toBe(2)
    expect(me.user.class_id).toBeNull()
    expect(me.grade.name).toBe('二年级')
  })

  it('非法 roleId 返回 400/403', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'admin', password: 'admin123' } })
    await expectStatus(
      $fetch('/api/auth/switch-role', { method: 'POST', body: { roleId: 99999999 }, ...auth(r.token) }),
      [400, 403],
    )
  })

  it('监督员主身份不能切换到教师身份', async () => {
    const admin = await login('admin', 'admin123')
    await $fetch('/api/admin/users', {
      method: 'POST', ...auth(admin),
      body: {
        account: 'e2eprimarystudent', name: '监督员主身份测试', password: 'pw123',
        roles: [
          { role: 'student', grade_id: 1, is_primary: true },
          { role: 'grade_director', grade_id: 1 },
        ],
      },
    })
    const session: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eprimarystudent', password: 'pw123' },
    })
    expect(session.user.role).toBe('student')
    const teacher = session.roles.find((role: any) => role.role === 'grade_director')
    expect(teacher).toBeTruthy()
    await expect($fetch('/api/auth/switch-role', {
      method: 'POST', body: { roleId: teacher.id }, ...auth(session.token),
    })).rejects.toMatchObject({ statusCode: 403 })
  })

  it('身份被管理员移除后，旧 token 不会回退到另一个身份', async () => {
    const adminT = await login('admin', 'admin123')
    await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2estalerole', name: '身份过期测试', password: 'pw123',
        roles: [
          { role: 'head_teacher', class_id: 1, is_primary: true },
          { role: 'student', grade_id: 1, is_primary: false },
        ],
      },
      ...auth(adminT),
    })
    const teacherLogin: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2estalerole', password: 'pw123', portal: 'teacher' },
    })
    const studentRole = teacherLogin.roles.find((role: any) => role.role === 'student')
    const studentSession: any = await $fetch('/api/auth/switch-role', {
      method: 'POST', body: { roleId: studentRole.id }, ...auth(teacherLogin.token),
    })
    await $fetch(`/api/admin/users/${teacherLogin.user.id}`, {
      method: 'PUT',
      body: { roles: [{ role: 'head_teacher', class_id: 1, is_primary: true }] },
      ...auth(adminT),
    })
    await expect($fetch('/api/auth/me', auth(studentSession.token))).rejects.toMatchObject({ statusCode: 401 })
  })
})

describe('E2E: 真实基础数据', () => {
  it('34 个班级、6 个年级', async () => {
    const adminT = await login('admin', 'admin123')
    const grades: any = await $fetch('/api/admin/grades', auth(adminT))
    const classes: any = await $fetch('/api/admin/classes', auth(adminT))
    expect(grades.length).toBe(6)
    expect(classes.length).toBe(34)
    expect(classes[0].name).toBe('一1班')
  })
  it('10 个量化维度扣分项（默认分值均在 0.5/1/1.5/2 档位内）', async () => {
    const adminT = await login('admin', 'admin123')
    const rules: any = await $fetch('/api/admin/rules', auth(adminT))
    expect(rules.length).toBe(10)
    const sancao = rules.find((r: any) => r.name === '三操')
    expect([0.5, 1, 1.5, 2]).toContain(sancao.default_score)
  })
})

describe('E2E: 权限隔离', () => {
  it('年级主任可录入本年级班级', async () => {
    const gdT = await login('g1', '123456')
    const r: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 1, reason: '主任扣分' }, ...auth(gdT) })
    expect(r.id).toBeTruthy()
  })
  it('年级主任跨年级录入 403（一年级主任录二年级班）', async () => {
    const gdT = await login('g1', '123456')
    // 一1~一5 是 class 1~5，二1班是 class 6
    await expect($fetch('/api/records', { method: 'POST', body: { class_id: 6, type: 'add', score: 1 }, ...auth(gdT) }))
      .rejects.toMatchObject({ statusCode: 403 })
  })
  it('文明礼仪监督员可检查任意班级（跨班录入）', async () => {
    const stuT = await login('s1001', '123456') // 一年级1班
    const r: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 2, type: 'add', score: 1 }, ...auth(stuT) })
    expect(r.id).toBeTruthy()
  })
  it('一名监督员可配置多年级（多条 student 身份），登录后同时覆盖这些年级', async () => {
    const adminT = await login('admin', 'admin123')
    // 后台「新建用户」的「文明礼仪监督员（多选年级）」格子会提交成多条 student 身份
    await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: {
        account: 'e2emultigradesup', name: '多年级监督员', password: 'pw123',
        roles: [
          { role: 'student', grade_id: 1, is_primary: true },
          { role: 'student', grade_id: 2, is_primary: false },
          { role: 'student', grade_id: 3, is_primary: false },
        ],
      },
    })
    const session: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2emultigradesup', password: 'pw123' },
    })
    const stuToken = session.token
    // 一年级班（class 1）、二年级班（class 6）、三年级班（class 12）都可录入
    for (const classId of [1, 6, 12]) {
      const r: any = await $fetch('/api/records', {
        method: 'POST', body: { class_id: classId, type: 'add', score: 1, reason: '多年级检查' }, ...auth(stuToken),
      })
      expect(r.id).toBeTruthy()
    }
    // 未授权年级（如四年级班级）录入应 403
    const grades: any[] = await $fetch('/api/admin/grades', auth(adminT))
    const classes: any[] = await $fetch('/api/admin/classes', auth(adminT))
    const grade4 = grades.find((g) => g.name === '四年级') || grades[3]
    const g4Class = classes.find((c) => c.grade_id === grade4.id)
    await expect($fetch('/api/records', {
      method: 'POST', body: { class_id: g4Class.id, type: 'add', score: 1 }, ...auth(stuToken),
    })).rejects.toMatchObject({ statusCode: 403 })
  })
  it('学生访问后台用户列表 403', async () => {
    const stuT = await login('s1001', '123456')
    await expect($fetch('/api/admin/users', auth(stuT))).rejects.toMatchObject({ statusCode: 403 })
  })
  it('本人记录在分页前按登录人筛选', async () => {
    const student = await login('s1001', '123456')
    const teacher = await login('g1', '123456')
    const oldest: any = await $fetch('/api/records', {
      method: 'POST', body: { class_id: 1, type: 'add', score: 1 }, ...auth(student),
    })
    const newestMine: any = await $fetch('/api/records', {
      method: 'POST', body: { class_id: 1, type: 'add', score: 1 }, ...auth(student),
    })
    const newestOverall: any = await $fetch('/api/records', {
      method: 'POST', body: { class_id: 1, type: 'add', score: 1 }, ...auth(teacher),
    })
    const latest: any[] = await $fetch('/api/records?limit=1', auth(student))
    const mine: any[] = await $fetch('/api/records?mine=1&limit=1', auth(student))
    const older: any[] = await $fetch('/api/records?mine=1&limit=1&offset=1', auth(student))
    expect(latest.map(r => r.id)).toEqual([newestOverall.id])
    expect(mine.map(r => r.id)).toEqual([newestMine.id])
    expect(older.map(r => r.id)).toEqual([oldest.id])
  })
  it('本人的记录可按日期筛选（监督员「我提交的」日期筛选）', async () => {
    const student = await login('s1001', '123456')
    // 一条明确日期（较早）与一条今天
    await $fetch('/api/records', {
      method: 'POST', body: { class_id: 1, type: 'subtract', score: 1, date: '2026-01-05' }, ...auth(student),
    })
    await $fetch('/api/records', {
      method: 'POST', body: { class_id: 1, type: 'subtract', score: 1 }, ...auth(student),
    })
    const day: any[] = await $fetch('/api/records?mine=1&from=2026-01-05&to=2026-01-05&limit=10000', auth(student))
    expect(day.length).toBeGreaterThan(0)
    // 返回的每条都是本人、且都在所选当天
    for (const r of day) {
      expect(r.recorder_user_id).toBeDefined()
      expect((r.created_at || '').slice(0, 10)).toBe('2026-01-05')
    }
    // 该日期范围不包含今天的记录
    const todayStr = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    if (todayStr !== '2026-01-05') {
      expect(day.every((r) => (r.created_at || '').slice(0, 10) !== todayStr)).toBe(true)
    }
  })
  it('学生名册仅管理员可读，教师目录按身份范围返回', async () => {
    const adminT = await login('admin', 'admin123')
    const studentT = await login('s1001', '123456')
    const gradeT = await login('g1', '123456')
    await expect($fetch('/api/admin/students', auth(studentT))).rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/admin/students', auth(gradeT))).rejects.toMatchObject({ statusCode: 403 })

    const visibleClasses: any[] = await $fetch('/api/admin/classes', auth(gradeT))
    const visibleGrades: any[] = await $fetch('/api/admin/grades', auth(gradeT))
    expect(visibleClasses).toHaveLength(5)
    expect(visibleClasses.every((cls) => cls.grade_id === 1)).toBe(true)
    expect(visibleGrades.map((grade) => grade.id)).toEqual([1])

    const adminClasses: any[] = await $fetch('/api/admin/classes', auth(adminT))
    expect(adminClasses).toHaveLength(34)
  })
  it('身份必须有唯一主身份，并符合角色范围', async () => {
    const adminT = await login('admin', 'admin123')
    await expect($fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2ebadroles', name: '角色不一致', password: 'pw123', role: 'admin',
        roles: [{ role: 'grade_director', grade_id: 1, is_primary: true }],
      },
      ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 400 })

    await expect($fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2emultipleprimary', name: '多个主身份', password: 'pw123',
        roles: [
          { role: 'grade_director', grade_id: 1, is_primary: true },
          { role: 'head_teacher', class_id: 1, is_primary: true },
        ],
      },
      ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 400 })

    await expect($fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2eunscopedstudent', name: '无范围监督员', password: 'pw123',
        roles: [{ role: 'student', is_primary: true }],
      },
      ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 400 })

    await expect($fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2eduplicaterole', name: '重复身份', password: 'pw123',
        roles: [
          { role: 'grade_director', grade_id: 1, is_primary: true },
          { role: 'grade_director', grade_id: 1, is_primary: false },
        ],
      },
      ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 400 })

    const created: any = await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2eeditrolescope', name: '身份范围一致性', password: 'pw123',
        roles: [{ role: 'grade_director', grade_id: 1, is_primary: true }],
      },
      ...auth(adminT),
    })
    await expect($fetch(`/api/admin/users/${created.id}`, {
      method: 'PUT',
      body: {
        grade_id: 2,
        roles: [{ role: 'grade_director', grade_id: 1, is_primary: true }],
      },
      ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 400 })
  })
  it('不能停用最后一个启用管理员', async () => {
    const adminT = await login('admin', 'admin123')
    const users: any[] = await $fetch('/api/admin/users', auth(adminT))
    const admin = users.find((user) => user.account === 'admin')
    await expect($fetch(`/api/admin/users/${admin.id}`, {
      method: 'PUT', body: { active: false }, ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 400 })
  })
  it('监督员读取不到停用的评分项目', async () => {
    const adminT = await login('admin', 'admin123')
    const studentT = await login('s1001', '123456')
    const disabled: any = await $fetch('/api/admin/rules', {
      method: 'POST',
      body: { name: '仅管理端项目', type: 'subtract', default_score: 1 },
      ...auth(adminT),
    })
    const createdRule = (await $fetch('/api/admin/rules', auth(adminT)) as any[])
      .find((rule) => rule.id === disabled.id)
    await $fetch(`/api/admin/rules/${disabled.id}`, {
      method: 'PUT', body: { ...createdRule, enabled: false }, ...auth(adminT),
    })
    const visible: any[] = await $fetch('/api/admin/rules', auth(studentT))
    expect(visible.some((rule) => rule.id === disabled.id)).toBe(false)
    await $fetch(`/api/admin/rules/${disabled.id}`, { method: 'DELETE', ...auth(adminT) })
  })
  it('学生访问全校统计 403（H1：student 不得读统计）', async () => {
    const stuT = await login('s1001', '123456')
    await expect($fetch('/api/stats/summary?period=week', auth(stuT))).rejects.toMatchObject({ statusCode: 403 })
  })
  it('年级主任统计只看到本年级班级（一年级5个班）', async () => {
    const gdT = await login('g1', '123456')
    const r: any = await $fetch('/api/stats/summary?period=week', auth(gdT))
    expect(r.rows.length).toBe(5)
    expect(r.rows.every((x: any) => x.grade_name === '一年级')).toBe(true)
  })
  it('管理员统计看到全部 34 个班级', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/stats/summary?period=week', auth(adminT))
    expect(r.rows.length).toBe(34)
  })
  it('自定义起止日期：按 from/to 区间统计并原样回显', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/stats/summary?from=2026-01-01&to=2026-01-31', auth(adminT))
    expect(r.from).toBe('2026-01-01')
    expect(r.to).toBe('2026-01-31')
    expect(r.rows.length).toBe(34)
  })
  it('自定义区间开始晚于结束：服务端自动对调后回显升序区间', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/stats/summary?from=2026-03-31&to=2026-03-01', auth(adminT))
    expect(r.from).toBe('2026-03-01')
    expect(r.to).toBe('2026-03-31')
  })
  it('非法 from/to 回退到默认自然周区间', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/stats/summary?from=2026-02-30&to=bad', auth(adminT))
    // 非法日期 parseRange 返回 null，回退到默认自然周：from <= to 且 rows 正常
    expect(r.rows.length).toBe(34)
    expect(r.from <= r.to).toBe(true)
  })
})

describe('E2E: 评分录入与统计', () => {
  it('学生录入扣分后计入统计', async () => {
    const stuT = await login('s1001', '123456')
    const adminT = await login('admin', 'admin123')
    // H1：统计不再接受 student token，基线改用 admin 读取
    const before: any = await $fetch('/api/stats/summary?period=month', auth(adminT))
    const c1Before = before.rows.find((r: any) => r.class_id === 1)
    await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 2, rule_item_id: 1, reason: 'e2e扣分' }, ...auth(stuT) })
    const after: any = await $fetch('/api/stats/summary?period=month', auth(adminT))
    const c1After = after.rows.find((r: any) => r.class_id === 1)
    expect(c1After.sub_total).toBe(c1Before.sub_total + 2)
  })

  it('监督员可查看所有提交记录（不限本人）', async () => {
    const stuT = await login('s1001', '123456')
    const recs: any = await $fetch('/api/records', auth(stuT))
    expect(recs.length).toBeGreaterThan(0)
    expect(recs.some((r: any) => r.recorder_role === 'grade_director')).toBe(true)
  })

  it('管理员可作废记录', async () => {
    const adminT = await login('admin', 'admin123')
    const recs: any = await $fetch('/api/records', auth(adminT))
    const id = recs[0].id
    await $fetch(`/api/records/${id}/void`, { method: 'POST', ...auth(adminT) })
    const after: any = await $fetch('/api/records', auth(adminT))
    expect(after.find((r: any) => r.id === id)).toBeUndefined()
  })

  it('管理员可修改记录日期（保留时分秒），非管理员 403，未来日期 400', async () => {
    const adminT = await login('admin', 'admin123')
    const stuT = await login('s1001', '123456')
    const created: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 1, reason: 'e2e改日期' }, ...auth(stuT) })
    const before: any[] = await $fetch('/api/records', auth(adminT))
    const beforeRow = before.find((r: any) => r.id === created.id)!
    const beforeTime = beforeRow.created_at.slice(11) // HH:mm:ss

    // 非管理员不能改
    await expect($fetch(`/api/records/${created.id}/date`, { method: 'POST', body: { date: '2026-01-05' }, ...auth(stuT) }))
      .rejects.toMatchObject({ statusCode: 403 })

    // 未来日期被拒
    await expect($fetch(`/api/records/${created.id}/date`, { method: 'POST', body: { date: '2999-01-01' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })

    // 正常改到过去日期：日期部分替换，时分秒保留
    await $fetch(`/api/records/${created.id}/date`, { method: 'POST', body: { date: '2026-01-05' }, ...auth(adminT) })
    const afterList: any[] = await $fetch('/api/records?from=2026-01-05&to=2026-01-05', auth(adminT))
    const afterRow = afterList.find((r: any) => r.id === created.id)!
    expect(afterRow.created_at.slice(0, 10)).toBe('2026-01-05')
    expect(afterRow.created_at.slice(11)).toBe(beforeTime)
  })

  it('修改记录日期：非法日期 400、不存在 404、非法 ID 400、已作废 400、未登录 401', async () => {
    const adminT = await login('admin', 'admin123')
    const stuT = await login('s1001', '123456')
    const created: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'add', score: 1, reason: 'e2e改日期边界' }, ...auth(stuT) })

    // 非法（不存在的）日期 => 400
    await expect($fetch(`/api/records/${created.id}/date`, { method: 'POST', body: { date: '2026-02-30' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
    // 空日期 => 400
    await expect($fetch(`/api/records/${created.id}/date`, { method: 'POST', body: {}, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
    // 不存在的记录 => 404
    await expect($fetch('/api/records/99999999/date', { method: 'POST', body: { date: '2026-01-05' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 404 })
    // 非法 ID => 400
    await expect($fetch('/api/records/0/date', { method: 'POST', body: { date: '2026-01-05' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
    // 未登录 => 401
    await expect($fetch(`/api/records/${created.id}/date`, { method: 'POST', body: { date: '2026-01-05' } }))
      .rejects.toMatchObject({ statusCode: 401 })

    // 作废后不能再改日期 => 400
    await $fetch(`/api/records/${created.id}/void`, { method: 'POST', ...auth(adminT) })
    await expect($fetch(`/api/records/${created.id}/date`, { method: 'POST', body: { date: '2026-01-05' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
  })

  it('录入人可撤销本人任意记录，不能撤销他人记录；管理员可作废他人记录', async () => {
    const stuT = await login('s1001', '123456')
    const gdT = await login('g1', '123456')
    const adminT = await login('admin', 'admin123')
    const own: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 1, reason: 'e2e本人撤销' }, ...auth(stuT) })
    await $fetch(`/api/records/${own.id}/void`, { method: 'POST', ...auth(stuT) })
    const afterOwn: any[] = await $fetch('/api/records', auth(stuT))
    expect(afterOwn.find((r: any) => r.id === own.id)).toBeUndefined()

    const other: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'add', score: 1, reason: 'e2e他人记录' }, ...auth(gdT) })
    await expect($fetch(`/api/records/${other.id}/void`, { method: 'POST', ...auth(stuT) })).rejects.toMatchObject({ statusCode: 403 })
    await $fetch(`/api/records/${other.id}/void`, { method: 'POST', ...auth(adminT) })
    const afterAdmin: any[] = await $fetch('/api/records', auth(adminT))
    expect(afterAdmin.find((r: any) => r.id === other.id)).toBeUndefined()
  })

  it('记录查询支持 limit/offset 翻页以覆盖历史记录', async () => {
    const adminT = await login('admin', 'admin123')
    const first: any[] = await $fetch('/api/records?limit=2', auth(adminT))
    const second: any[] = await $fetch('/api/records?limit=2&offset=2', auth(adminT))
    expect(first.length).toBe(2)
    expect(second.length).toBe(2)
    expect(second[0].id).not.toBe(first[0].id)
  })

  it('记录查询默认按一年级→六年级、班级号升序排列', async () => {
    const adminT = await login('admin', 'admin123')
    const [classes, records]: [any[], any[]] = await Promise.all([
      $fetch('/api/admin/classes', auth(adminT)) as any,
      $fetch('/api/records?limit=10000', auth(adminT)) as any,
    ])
    const classMeta = new Map(classes.map((c) => [c.id, c]))
    const ordered = records.every((r, i) => {
      if (i === 0) return true
      const prev = classMeta.get(records[i - 1].class_id)!
      const cur = classMeta.get(r.class_id)!
      if (prev.grade_id !== cur.grade_id) return prev.grade_id < cur.grade_id
      return prev.id <= cur.id
    })
    expect(ordered).toBe(true)
  })

  it('sort=time_asc：日期(旧→新)优先；同一天内不看时分秒，一律按年级→班级排序', async () => {
    const adminT = await login('admin', 'admin123')
    const stuT = await login('s1001', '123456')
    const moralT = await login('moral', '123456')
    const classes: any[] = await $fetch('/api/admin/classes', auth(adminT))
    const classMeta = new Map(classes.map((c) => [c.id, c]))

    // 选两个不同年级的班级：低年级班（班级1）

    // 1) 不同日期：一条 2026-01-01（older），一条 2026-02-01（newer）——日期升序
    const older: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'add', score: 1, reason: 'e2e排序-旧' }, ...auth(stuT) })
    const newer: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'add', score: 1, reason: 'e2e排序-新' }, ...auth(stuT) })
    await $fetch(`/api/records/${older.id}/date`, { method: 'POST', body: { date: '2026-01-01' }, ...auth(adminT) })
    await $fetch(`/api/records/${newer.id}/date`, { method: 'POST', body: { date: '2026-02-01' }, ...auth(adminT) })

    // 2) 同一天（2026-01-01）不同年级：用德育主任在更高年级的班级录入，验证同一天按年级升序。
    //    刻意让高年级记录晚录入（时分秒更大），若仍按录入时间排会排到后面——这里应因年级更高也排后面，
    //    但关键在下面的“班级优先”用例：低年级记录即便录入更晚，也要排在前面。
    const highClass = classes.find((c) => (classMeta.get(c.id)?.grade_id ?? 0) > (classMeta.get(1)?.grade_id ?? 0))
    const high: any = highClass
      ? await $fetch('/api/records', { method: 'POST', body: { class_id: highClass.id, type: 'add', score: 1, reason: 'e2e排序-高年级同日' }, ...auth(moralT) })
      : null
    if (high) await $fetch(`/api/records/${high.id}/date`, { method: 'POST', body: { date: '2026-01-01' }, ...auth(adminT) })

    // 3) 「班级优先、忽略时分秒」核心用例：同一天（2026-03-15），先在低年级班(1)录入一条早的，
    //    再在高年级班(highClass)录入一条晚的；因为同一天按年级/班级排，低年级班必须在前，与录入先后无关。
    const lowEarly: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'add', score: 1, reason: 'e2e排序-同日低年级' }, ...auth(stuT) })
    await $fetch(`/api/records/${lowEarly.id}/date`, { method: 'POST', body: { date: '2026-03-15' }, ...auth(adminT) })
    let highLate: any = null
    if (highClass) {
      highLate = await $fetch('/api/records', { method: 'POST', body: { class_id: highClass.id, type: 'add', score: 1, reason: 'e2e排序-同日高年级' }, ...auth(moralT) })
      await $fetch(`/api/records/${highLate.id}/date`, { method: 'POST', body: { date: '2026-03-15' }, ...auth(adminT) })
    }

    const asc: any[] = await $fetch('/api/records?sort=time_asc&limit=10000', auth(adminT))
    const day = (s: string) => s.slice(0, 10)
    // 整体：日期（天）单调不减；同一天内按 grade_id 升序、再按 class_id 升序
    const ordered = asc.every((r, i) => {
      if (i === 0) return true
      const prev = asc[i - 1]
      if (day(prev.created_at) < day(r.created_at)) return true
      if (day(prev.created_at) > day(r.created_at)) return false
      const pg = classMeta.get(prev.class_id)?.grade_id ?? 0
      const cg = classMeta.get(r.class_id)?.grade_id ?? 0
      if (pg !== cg) return pg < cg
      return prev.class_id <= r.class_id
    })
    expect(ordered).toBe(true)

    // 不同日期：旧在前
    const io = asc.findIndex((r) => r.id === older.id)
    const inew = asc.findIndex((r) => r.id === newer.id)
    expect(io).toBeLessThan(inew)

    // 同一天不同年级：低年级在前
    if (high) {
      const iHigh = asc.findIndex((r) => r.id === high.id)
      expect(day(asc[io].created_at)).toBe('2026-01-01')
      expect(day(asc[iHigh].created_at)).toBe('2026-01-01')
      expect(io).toBeLessThan(iHigh)
    }

    // 核心：同一天(2026-03-15)内，低年级(1)即便录入更早，也应排在高年级之前；且二者之间不应夹入其他日期
    if (highLate) {
      const iLow = asc.findIndex((r) => r.id === lowEarly.id)
      const iHighLate = asc.findIndex((r) => r.id === highLate.id)
      expect(day(asc[iLow].created_at)).toBe('2026-03-15')
      expect(day(asc[iHighLate].created_at)).toBe('2026-03-15')
      expect(iLow).toBeLessThan(iHighLate)
      // 同一班级(1)在 2026-03-15 内不应被更晚录入但年级更高的记录插到前面
      const gradeLow = classMeta.get(lowEarly.class_id)?.grade_id ?? 0
      const gradeHigh = classMeta.get(highClass!.id)?.grade_id ?? 0
      expect(gradeLow).toBeLessThan(gradeHigh)
    }
  })

  it('sort=time_asc 与班级/类型筛选叠加仍按时间升序，且分页结果连续不重复', async () => {
    const adminT = await login('admin', 'admin123')
    const stuT = await login('s1001', '123456')
    // 班级 2 造两条不同日期的记录
    const a: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 2, type: 'add', score: 1, reason: '排序筛选A' }, ...auth(stuT) })
    const b: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 2, type: 'subtract', score: 1, reason: '排序筛选B' }, ...auth(stuT) })
    await $fetch(`/api/records/${a.id}/date`, { method: 'POST', body: { date: '2026-04-01' }, ...auth(adminT) })
    await $fetch(`/api/records/${b.id}/date`, { method: 'POST', body: { date: '2026-05-01' }, ...auth(adminT) })

    // 叠加班级筛选：只含该班，且时间升序
    const filtered: any[] = await $fetch('/api/records?sort=time_asc&class_id=2&limit=10000', auth(adminT))
    expect(filtered.every((r) => r.class_id === 2)).toBe(true)
    const sorted = filtered.every((r, i) => i === 0 || filtered[i - 1].created_at <= r.created_at)
    expect(sorted).toBe(true)
    const ia = filtered.findIndex((r) => r.id === a.id)
    const ib = filtered.findIndex((r) => r.id === b.id)
    expect(ia).toBeLessThan(ib)

    // 分页：全量前 N 与分页拼接一致
    const all: any[] = await $fetch('/api/records?sort=time_asc&limit=10000', auth(adminT))
    const p1: any[] = await $fetch('/api/records?sort=time_asc&limit=2&offset=0', auth(adminT))
    const p2: any[] = await $fetch('/api/records?sort=time_asc&limit=2&offset=2', auth(adminT))
    expect([...p1, ...p2].map((r) => r.id)).toEqual(all.slice(0, 4).map((r) => r.id))
    // 分页之间不重复
    expect(p1.some((r) => p2.find((x) => x.id === r.id))).toBe(false)
  })

  it('班主任查询扣分时看不到录入人（recorder 字段清空）', async () => {
    const adminT = await login('admin', 'admin123')
    await $fetch('/api/admin/users', { method: 'POST', body: { account: 'e2eht2', name: 'E2E班主任2', role: 'head_teacher', password: 'pw123', class_id: 1 }, ...auth(adminT) })
    const htT = await login('e2eht2', 'pw123')
    const recs: any[] = await $fetch('/api/records', auth(htT))
    expect(recs.length).toBeGreaterThan(0)
    expect(recs.every((r) => r.recorder_name === null && r.recorder_role === null)).toBe(true)
  })
})

describe('E2E: 新分层角色（校长/德育主任/文明礼仪监督员）', () => {
  it('校长登录成功，role=principal', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'principal', password: '123456' } })
    expect(r.user.role).toBe('principal')
    expect(r.token).toBeTruthy()
  })
  it('德育主任登录成功，role=moral_director', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'moral', password: '123456' } })
    expect(r.user.role).toBe('moral_director')
  })
  it('校长可看到全校 34 个班统计', async () => {
    const t = await login('principal', '123456')
    const r: any = await $fetch('/api/stats/summary?period=week', auth(t))
    expect(r.rows.length).toBe(34)
  })
  it('德育主任可看到全校 34 个班统计', async () => {
    const t = await login('moral', '123456')
    const r: any = await $fetch('/api/stats/summary?period=week', auth(t))
    expect(r.rows.length).toBe(34)
  })
  it('校长无评分录入权限（API 403）', async () => {
    const t = await login('principal', '123456')
    await expect($fetch('/api/records', { method: 'POST', body: { class_id: 6, type: 'subtract', score: 1, reason: '校长检查' }, ...auth(t) }))
      .rejects.toMatchObject({ statusCode: 403 })
  })
  it('德育主任可给任意年级班级录入', async () => {
    const t = await login('moral', '123456') // 无年级绑定，可录任意班级
    const r: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 6, type: 'subtract', score: 1, reason: '德育主任跨年级检查' }, ...auth(t) })
    expect(r.id).toBeTruthy()
  })
  it('德育主任可批量给任意年级加分', async () => {
    const t = await login('moral', '123456')
    const r: any = await $fetch('/api/records/batch', { method: 'POST', body: { grade_id: 3, type: 'add', score: 1, overall_reason: '德育主任表扬' }, ...auth(t) })
    expect(r.count).toBeGreaterThan(0)
  })
  it('校长访问后台用户列表 403（后台仅 admin）', async () => {
    const t = await login('principal', '123456')
    await expect($fetch('/api/admin/users', auth(t))).rejects.toMatchObject({ statusCode: 403 })
  })
  it('管理员可创建校长角色账号', async () => {
    const adminT = await login('admin', 'admin123')
    await $fetch('/api/admin/users', { method: 'POST', body: { account: 'e2eprincipal', name: 'E2E校长', role: 'principal', password: 'pw123' }, ...auth(adminT) })
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'e2eprincipal', password: 'pw123' } })
    expect(r.user.role).toBe('principal')
  })
  it('非法角色被拒绝 400', async () => {
    const adminT = await login('admin', 'admin123')
    await expect($fetch('/api/admin/users', { method: 'POST', body: { account: 'e2ebad', name: 'X', role: 'superuser', password: 'pw' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('E2E: 整年级批量加减分', () => {
  it('年级主任给本年级整年级扣分：每班一条，理由逐班/总理由回退', async () => {
    const gdT = await login('g1', '123456') // 一年级，class 1~5
    const r: any = await $fetch('/api/records/batch', {
      method: 'POST',
      body: {
        grade_id: 1, type: 'subtract', score: 2,
        overall_reason: '总理由-仪容专项',
        class_reasons: { '1': '一1班单独理由' },
      },
      ...auth(gdT),
    })
    expect(r.count).toBe(5)
    expect(r.ids.length).toBe(5)

    // 班主任视角验证：一1班拿到单独理由，一2班回退到总理由
    const recs: any = await $fetch('/api/records?class_id=1', auth(gdT))
    const r1 = recs.find((x: any) => x.id === r.ids[0])
    expect(r1.reason).toBe('一1班单独理由')
    const recs2: any = await $fetch('/api/records?class_id=2', auth(gdT))
    const r2 = recs2.find((x: any) => x.id === r.ids[1])
    expect(r2.reason).toBe('总理由-仪容专项')
  })

  it('年级主任跨年级批量 403', async () => {
    const gdT = await login('g1', '123456')
    await expect($fetch('/api/records/batch', { method: 'POST', body: { grade_id: 2, type: 'add', score: 1 }, ...auth(gdT) }))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('班主任无批量录入权限 403', async () => {
    const adminT = await login('admin', 'admin123')
    // 先建一个班主任账号并绑定一1班(class 1)
    await $fetch('/api/admin/users', { method: 'POST', body: { account: 'e2eht', name: 'E2E班主任', role: 'head_teacher', password: 'pw123', class_id: 1 }, ...auth(adminT) })
    const htT = await login('e2eht', 'pw123')
    await expect($fetch('/api/records/batch', { method: 'POST', body: { grade_id: 1, type: 'subtract', score: 1 }, ...auth(htT) }))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('校长无批量录入权限（API 403）', async () => {
    const t = await login('principal', '123456')
    await expect($fetch('/api/records/batch', { method: 'POST', body: { grade_id: 3, type: 'add', score: 1, overall_reason: '校长表扬' }, ...auth(t) }))
      .rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('E2E: 记录日期（默认当天 / 可指定）', () => {
  it('未传日期 => 记录日期为今天', async () => {
    const gdT = await login('g1', '123456')
    const r: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 1, reason: '无日期' }, ...auth(gdT) })
    const recs: any = await $fetch('/api/records?class_id=1', auth(gdT))
    const rec = recs.find((x: any) => x.id === r.id)
    const today = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    const ymd = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`
    expect(rec.created_at.slice(0, 10)).toBe(ymd)
  })

  it('指定过去日期 => 记录按该日期落库', async () => {
    const gdT = await login('g1', '123456')
    const r: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 1, reason: '补录', date: '2026-01-05' }, ...auth(gdT) })
    const recs: any = await $fetch('/api/records?class_id=1', auth(gdT))
    const rec = recs.find((x: any) => x.id === r.id)
    expect(rec.created_at.slice(0, 10)).toBe('2026-01-05')
  })
})

describe('E2E: 后台 CRUD', () => {
  it('管理员增删年级', async () => {
    const adminT = await login('admin', 'admin123')
    const { id }: any = await $fetch('/api/admin/grades', { method: 'POST', body: { name: 'E2E年级' }, ...auth(adminT) })
    expect(id).toBeTruthy()
    await $fetch(`/api/admin/grades/${id}`, { method: 'DELETE', ...auth(adminT) })
  })
  it('重复年级报错 400', async () => {
    const adminT = await login('admin', 'admin123')
    await expect($fetch('/api/admin/grades', { method: 'POST', body: { name: '一年级' }, ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
  })
  it('创建用户并可登录', async () => {
    const adminT = await login('admin', 'admin123')
    await $fetch('/api/admin/users', { method: 'POST', body: { account: 'e2etest', name: 'E2E老师', role: 'grade_director', password: 'pw123', grade_id: 1 }, ...auth(adminT) })
    const t = await login('e2etest', 'pw123')
    expect(t).toBeTruthy()
  })
  it('管理员可修改评分项名称/分值/类型，并可删除（历史记录保留项目名）', async () => {
    const adminT = await login('admin', 'admin123')
    const { id }: any = await $fetch('/api/admin/rules', { method: 'POST', body: { name: 'E2E项目', type: 'subtract', default_score: 1.5, category: '测试' }, ...auth(adminT) })
    await $fetch(`/api/admin/rules/${id}`, { method: 'PUT', body: { name: 'E2E项目改名', type: 'add', default_score: 0.5, category: '测试', enabled: true }, ...auth(adminT) })
    const all: any[] = await $fetch('/api/admin/rules', auth(adminT))
    const updated = all.find((r) => r.id === id)
    expect(updated.name).toBe('E2E项目改名')
    expect(updated.type).toBe('add')
    expect(updated.default_score).toBe(0.5)

    // 造一条引用该项目的记录，删除项目后历史记录仍显示原项目名
    const gdT = await login('g1', '123456')
    const rec: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'add', score: 0.5, rule_item_id: id, reason: 'E2E引用项目' }, ...auth(gdT) })
    await $fetch(`/api/admin/rules/${id}`, { method: 'DELETE', ...auth(adminT) })
    const after: any[] = await $fetch('/api/admin/rules', auth(adminT))
    expect(after.some((r) => r.id === id)).toBe(false)
    const recs: any[] = await $fetch('/api/records?class_id=1', auth(gdT))
    expect(recs.find((x) => x.id === rec.id)?.rule_name).toBe('E2E项目改名')
  })

  it('服务端分值放开：接受任意 >0 分值（如 3），仍拒绝 0 与负数', async () => {
    const gdT = await login('g1', '123456')
    // 任意分值（原白名单外的 3）现在应被接受
    const ok: any = await $fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 3, reason: 'e2e任意分值3' }, ...auth(gdT) })
    expect(ok.id).toBeTruthy()
    // 0 与负数仍被拒绝
    await expect($fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: 0, reason: 'e2e零分' }, ...auth(gdT) })).rejects.toBeTruthy()
    await expect($fetch('/api/records', { method: 'POST', body: { class_id: 1, type: 'subtract', score: -1, reason: 'e2e负分' }, ...auth(gdT) })).rejects.toBeTruthy()
  })
})

describe('E2E: 批量导入', () => {
  const GRADE_A = 'E2E导入年级A'
  const GRADE_B = 'E2E导入年级B'
  const CLASS_A = 'E2EA1班'
  const CLASS_B = 'E2EB1班'

  it('导入 2 个新年级 + 班级（含班主任账号绑定），自动建年级并验证绑定', async () => {
    const adminT = await login('admin', 'admin123')
    // 建一个可被引用的班主任账号（班级导入只校验账号存在，不创建用户）
    await $fetch('/api/admin/users', {
      method: 'POST',
      body: { account: 'e2eimpht', name: 'E2E导入班主任', password: '123456', role: 'head_teacher', class_id: 1 },
      ...auth(adminT),
    })

    const r: any = await $fetch('/api/admin/import/classes', {
      method: 'POST',
      body: {
        rows: [
          { grade: GRADE_A, className: CLASS_A },
          { grade: GRADE_B, className: CLASS_B, headTeacherAccount: 'e2eimpht' },
        ],
      },
      ...auth(adminT),
    })
    expect(r.created).toBe(2)
    expect(r.updated).toBe(0)
    expect(r.warnings).toEqual([])
    expect(r.errors).toEqual([])

    const grades: any[] = await $fetch('/api/admin/grades', auth(adminT))
    expect(grades.some((g) => g.name === GRADE_A)).toBe(true)
    expect(grades.some((g) => g.name === GRADE_B)).toBe(true)

    const classes: any[] = await $fetch('/api/admin/classes', auth(adminT))
    const target = classes.find((c) => c.grade_name === GRADE_B && c.name === CLASS_B)
    expect(target).toBeTruthy()
    expect(target.head_teacher_name).toBe('E2E导入班主任')
  })

  it('重复导入更新班级；未知班主任账号记 warnings 并保留原绑定；非法行记 errors', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/admin/import/classes', {
      method: 'POST',
      body: {
        rows: [
          { grade: GRADE_A, className: CLASS_A, headTeacherAccount: 'admin' },
          { grade: GRADE_B, className: CLASS_B, headTeacherAccount: 'e2e-no-such-account' },
          { grade: '', className: '缺年级班' },
        ],
      },
      ...auth(adminT),
    })
    expect(r.created).toBe(0)
    expect(r.updated).toBe(2)
    expect(r.errors.map((e: any) => e.row)).toEqual([3])
    expect(r.warnings.some((w: string) => w.includes('e2e-no-such-account'))).toBe(true)

    const classes: any[] = await $fetch('/api/admin/classes', auth(adminT))
    expect(classes.find((c) => c.name === CLASS_A)?.head_teacher_name).toBe('系统管理员')
    expect(classes.find((c) => c.name === CLASS_B)?.head_teacher_name).toBe('E2E导入班主任')
  })

  it('导入 2 个老师，其中一人带班主任 + 年级主任两条身份', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/admin/import/users', {
      method: 'POST',
      body: {
        rows: [
          {
            account: 'e2eimpteacher1', name: 'E2E导入老师甲',
            password: '123456',
            roles: [{ role: '班主任', grade: GRADE_A, className: CLASS_A }],
          },
          {
            account: 'e2eimpteacher2', name: 'E2E导入老师乙',
            password: '123456',
            roles: [
              { role: 'head_teacher', grade: GRADE_B, className: CLASS_B },
              { role: 'grade_director', grade: GRADE_B },
            ],
          },
        ],
      },
      ...auth(adminT),
    })
    expect(r.created).toBe(2)
    expect(r.updated).toBe(0)
    expect(r.errors).toEqual([])

    // 显式设置初始密码；中文角色标签与英文 key 均被识别
    const l1: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpteacher1', password: '123456' },
    })
    expect(l1.user.role).toBe('head_teacher')
    expect(l1.roles).toHaveLength(1)
    expect(l1.roles[0]).toMatchObject({ role: 'head_teacher', grade_name: GRADE_A, class_name: CLASS_A })

    const l2: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpteacher2', password: '123456' },
    })
    expect(l2.user.role).toBe('head_teacher')
    expect(l2.roles).toHaveLength(2)
    const gd = l2.roles.find((x: any) => x.role === 'grade_director')
    expect(gd).toMatchObject({ grade_name: GRADE_B, class_name: null, is_primary: false })
    expect(gd.id).not.toBe(l2.currentRoleId)
  })

  it('非法角色与班级不属于年级的行报错，合法行仍入库', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/admin/import/users', {
      method: 'POST',
      body: {
        rows: [
          { account: 'e2eimpbadrole', name: '非法角色', roles: [{ role: 'superuser' }] },
          { account: 'e2eimpbadclass', name: '班级不属于年级', roles: [{ role: '班主任', grade: GRADE_A, className: CLASS_B }] },
          { account: 'e2eimpok', name: '合法老师', password: '123456', roles: [{ role: '年级主任', grade: GRADE_A }] },
          { account: 'e2eimpnopass', name: '缺少初始密码', roles: [{ role: '年级主任', grade: GRADE_A }] },
        ],
      },
      ...auth(adminT),
    })
    expect(r.created).toBe(1)
    expect(r.updated).toBe(0)
    expect(r.errors.map((e: any) => e.row)).toEqual([1, 2, 4])
    expect(r.errors[0].message).toContain('角色非法')
    expect(r.errors[1].message).toContain('班级不属于年级')
    expect(r.errors[2].message).toContain('新账号必须填写初始密码')

    const ok: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpok', password: '123456' },
    })
    expect(ok.user.role).toBe('grade_director')
    await expect($fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpbadrole', password: '123456' },
    })).rejects.toMatchObject({ statusCode: 401 })
  })

  it('重复导入同一账号：updated 增加且身份整体替换（不传密码保持不变，显式传则更新）', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/admin/import/users', {
      method: 'POST',
      body: {
        rows: [{
          account: 'e2eimpteacher1', name: 'E2E导入老师甲改名',
          roles: [{ role: 'grade_director', grade: GRADE_B }],
        }],
      },
      ...auth(adminT),
    })
    expect(r.created).toBe(0)
    expect(r.updated).toBe(1)
    expect(r.errors).toEqual([])

    const l: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpteacher1', password: '123456' },
    })
    expect(l.user.name).toBe('E2E导入老师甲改名')
    expect(l.roles).toHaveLength(1)
    expect(l.roles[0]).toMatchObject({ role: 'grade_director', grade_name: GRADE_B })
    expect(l.roles.some((x: any) => x.role === 'head_teacher')).toBe(false)

    const r2: any = await $fetch('/api/admin/import/users', {
      method: 'POST',
      body: {
        rows: [{
          account: 'e2eimpteacher2', name: 'E2E导入老师乙', password: 'pw-new',
          roles: [{ role: '文明礼仪监督员', grade: GRADE_A }],
        }],
      },
      ...auth(adminT),
    })
    expect(r2.updated).toBe(1)
    const l2: any = await $fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpteacher2', password: 'pw-new' },
    })
    expect(l2.user.role).toBe('student')
    expect(l2.roles).toHaveLength(1)
    await expect($fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2eimpteacher2', password: '123456' },
    })).rejects.toMatchObject({ statusCode: 401 })
  })

  it('非 admin 角色访问两个导入接口均 403', async () => {
    const stuT = await login('s1001', '123456')
    for (const path of ['/api/admin/import/classes', '/api/admin/import/users']) {
      await expect($fetch(path, {
        method: 'POST', body: { rows: [] }, ...auth(stuT),
      })).rejects.toMatchObject({ statusCode: 403 })
    }
  })
})

describe('E2E: 删除用户账号（教师 / 文明礼仪监督员通用）', () => {
  it('管理员可删除新创建的教师账号，之后列表不再出现且无法登录', async () => {
    const adminT = await login('admin', 'admin123')
    const created: any = await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2edelteacher', name: '待删教师', password: 'pw123',
        roles: [{ role: 'head_teacher', class_id: 1, is_primary: true }],
      },
      ...auth(adminT),
    })
    expect(created.id).toBeGreaterThan(0)
    await $fetch(`/api/admin/users/${created.id}`, { method: 'DELETE', ...auth(adminT) })
    const users: any[] = await $fetch('/api/admin/users', auth(adminT))
    expect(users.find((u) => u.id === created.id)).toBeUndefined()
    await expect($fetch('/api/auth/login', {
      method: 'POST', body: { account: 'e2edelteacher', password: 'pw123' },
    })).rejects.toMatchObject({ statusCode: 401 })
  })

  it('管理员可删除新创建的文明礼仪监督员，user_roles 一并清理', async () => {
    const adminT = await login('admin', 'admin123')
    const created: any = await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2edelsup', name: '待删监督员', password: 'pw123',
        roles: [
          { role: 'student', grade_id: 1, is_primary: true },
          { role: 'student', grade_id: 2, is_primary: false },
        ],
      },
      ...auth(adminT),
    })
    await $fetch(`/api/admin/users/${created.id}`, { method: 'DELETE', ...auth(adminT) })
    const users: any[] = await $fetch('/api/admin/users', auth(adminT))
    expect(users.find((u) => u.id === created.id)).toBeUndefined()
    await expect($fetch(`/api/admin/users/${created.id}`, {
      method: 'PUT', body: { password: 'x' }, ...auth(adminT),
    })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('不能删除自己', async () => {
    const adminT = await login('admin', 'admin123')
    const me: any = await $fetch('/api/auth/me', auth(adminT))
    await expect($fetch(`/api/admin/users/${me.id}`, { method: 'DELETE', ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
  })

  it('有评分录入记录的账号不能删除（引导改用停用）', async () => {
    const adminT = await login('admin', 'admin123')
    const created: any = await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        account: 'e2edelrecorder', name: '有记录记录员', password: 'pw123',
        roles: [{ role: 'grade_director', grade_id: 1, is_primary: true }],
      },
      ...auth(adminT),
    })
    // 用该账号登录后录入一条评分，制造录入记录
    const recT = await login('e2edelrecorder', 'pw123')
    await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: 1, type: 'subtract', score: 1, reason: '删除保护测试' },
      ...auth(recT),
    })
    await expect($fetch(`/api/admin/users/${created.id}`, { method: 'DELETE', ...auth(adminT) }))
      .rejects.toMatchObject({ statusCode: 400 })
  })

  it('非管理员删除用户返回 403', async () => {
    const stuT = await login('s1001', '123456')
    await expect($fetch('/api/admin/users/12', { method: 'DELETE', ...auth(stuT) }))
      .rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('E2E: 年级主任加减分落到班级正副班主任头上', () => {
  // 说明：全新 e2e 临时库里 seed 的班级未绑定正副班，故本组用例统一用 admin 建一个
  // 明确的「正班 + 副班」班级，再让年级主任对它加减分，避免依赖演示账号数据。
  const sumTarget = (recs: any[], teacherId: number) =>
    recs.filter((r) => r.target_teacher_user_id === teacherId).reduce((s, r) => s + r.score, 0)

  // 建一个「正班 + 副班」班级：先建班 → 建两位班主任（须绑定该班）→ PUT 班级回填正副班主任。
  async function makeStaffedClass(adminT: string, suffix: string): Promise<{ classId: number; headId: number; deputyId: number; gradeId: number }> {
    const grades: any[] = await $fetch('/api/admin/grades', auth(adminT))
    const grade = grades[0] // 一年级
    const cls: any = await $fetch('/api/admin/classes', {
      method: 'POST', ...auth(adminT),
      body: { name: `E2E教师班${suffix}`, grade_id: grade.id, head_teacher_user_id: null, deputy_head_teacher_user_id: null },
    })
    const head: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: `e2eth${suffix}`, name: `正班${suffix}`, password: 'pw123', role: 'head_teacher', class_id: cls.id },
    })
    const deputy: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: `e2edp${suffix}`, name: `副班${suffix}`, password: 'pw123', role: 'deputy_head_teacher', class_id: cls.id },
    })
    await $fetch(`/api/admin/classes/${cls.id}`, {
      method: 'PUT', ...auth(adminT),
      body: { name: `E2E教师班${suffix}`, grade_id: grade.id, head_teacher_user_id: head.id, deputy_head_teacher_user_id: deputy.id },
    })
    return { classId: cls.id, headId: head.id, deputyId: deputy.id, gradeId: grade.id }
  }

  // 找到该年级主任账号（seed 保证存在一年级主任 g1）
  const gradeDirector = () => login('g1', '123456')

  it('年级主任单条扣分：正、副班各落一条记录，班级合计不重复累加', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const { classId, headId, deputyId } = await makeStaffedClass(adminT, 'a')

    const recsBefore: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    const classBefore = recsBefore.filter((r) => r.class_id === classId).reduce((s, r) => s + r.score, 0)

    const r: any = await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: classId, type: 'subtract', score: 2, reason: '年级主任扣分-正副班' },
      ...auth(gdT),
    })
    expect(r.id).toBeTruthy()
    expect(Array.isArray(r.teacher_record_ids)).toBe(true)
    expect(r.teacher_record_ids.length).toBe(2) // 正副班各一条

    const recsAfter: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    // 班级合计只计入班级记录（target_teacher_user_id 为空）一次，不因拆成教师记录而翻倍
    const classAfter = recsAfter
      .filter((r) => r.class_id === classId && !r.target_teacher_user_id)
      .reduce((s, r) => s + r.score, 0)
    expect(classAfter).toBe(classBefore - 2)
    // 正、副班各增加 2 分负数
    expect(sumTarget(recsAfter, headId)).toBe(-2)
    expect(sumTarget(recsAfter, deputyId)).toBe(-2)
  })

  it('管理员改班级记录日期：派生的正/副班教师记录一并改到同一日期', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const { classId, headId, deputyId } = await makeStaffedClass(adminT, 'dt')

    // 年级主任加减分会同时产生班级记录 + 正/副班教师记录
    const r: any = await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: classId, type: 'subtract', score: 1, reason: '改日期-同源' },
      ...auth(gdT),
    })
    expect(r.teacher_record_ids.length).toBe(2)

    // 通过班级记录改到 2026-03-02
    await $fetch(`/api/records/${r.id}/date`, { method: 'POST', body: { date: '2026-03-02' }, ...auth(adminT) })

    // 班级记录 + 两条教师记录都应落在 2026-03-02
    const onDay: any[] = await $fetch('/api/records?from=2026-03-02&to=2026-03-02&limit=10000', auth(adminT))
    const classRow = onDay.find((x) => x.id === r.id)
    expect(classRow).toBeTruthy()
    expect(classRow.created_at.slice(0, 10)).toBe('2026-03-02')
    const headRow = onDay.find((x) => x.target_teacher_user_id === headId && x.class_id === classId)
    const deputyRow = onDay.find((x) => x.target_teacher_user_id === deputyId && x.class_id === classId)
    expect(headRow?.created_at.slice(0, 10)).toBe('2026-03-02')
    expect(deputyRow?.created_at.slice(0, 10)).toBe('2026-03-02')

    // 从教师记录端改日期，也应同步到班级记录与同源教师记录
    await $fetch(`/api/records/${r.teacher_record_ids[0]}/date`, { method: 'POST', body: { date: '2026-03-03' }, ...auth(adminT) })
    const onDay3: any[] = await $fetch('/api/records?from=2026-03-03&to=2026-03-03&limit=10000', auth(adminT))
    expect(onDay3.find((x) => x.id === r.id)?.created_at.slice(0, 10)).toBe('2026-03-03')
    expect(onDay3.filter((x) => x.target_teacher_user_id && x.class_id === classId).length).toBe(2)
  })

  it('年级主任加分：正副班各 +分值', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const { classId, headId, deputyId } = await makeStaffedClass(adminT, 'b')
    await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: classId, type: 'add', score: 1, reason: '年级主任加分' },
      ...auth(gdT),
    })
    const after: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    expect(sumTarget(after, headId)).toBe(1)
    expect(sumTarget(after, deputyId)).toBe(1)
  })

  it('只有正班无副班：只给正班落一条', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const grades: any[] = await $fetch('/api/admin/grades', auth(adminT))
    const cls: any = await $fetch('/api/admin/classes', {
      method: 'POST', ...auth(adminT),
      body: { name: 'E2E单班主任班', grade_id: grades[0].id, head_teacher_user_id: null, deputy_head_teacher_user_id: null },
    })
    const head: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: 'e2ethonly', name: '只有正班', password: 'pw123', role: 'head_teacher', class_id: cls.id },
    })
    await $fetch(`/api/admin/classes/${cls.id}`, {
      method: 'PUT', ...auth(adminT),
      body: { name: 'E2E单班主任班', grade_id: grades[0].id, head_teacher_user_id: head.id, deputy_head_teacher_user_id: null },
    })
    const r: any = await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: cls.id, type: 'subtract', score: 1, reason: '单班主任班' },
      ...auth(gdT),
    })
    expect(r.teacher_record_ids.length).toBe(1)
    const after: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    expect(sumTarget(after, head.id)).toBe(-1)
  })

  it('批量（整年级逐班）：每班正副班各落一条', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const { classId, headId, deputyId } = await makeStaffedClass(adminT, 'c')
    const r: any = await $fetch('/api/records/batch', {
      method: 'POST', ...auth(gdT),
      body: {
        grade_id: (await $fetch('/api/admin/grades', auth(adminT)) as any)[0].id,
        entries: [
          { class_id: classId, type: 'subtract', score: 1, reason: '整年级-教师班' },
        ],
      },
    })
    expect(r.count).toBe(1) // 一条班级记录
    expect(r.teacher_count).toBe(2) // 正副班各一条
    const after: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    expect(sumTarget(after, headId)).toBe(-1) // 正班
    expect(sumTarget(after, deputyId)).toBe(-1) // 副班
  })

  it('统计：班级排名不因教师记录翻倍；teacher_rows 反映正副班名下加减分', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const { classId, headId } = await makeStaffedClass(adminT, 'f')
    const from = '2026-01-01'
    const to = '2026-12-31'
    // 年级主任给该班扣 3 分
    await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: classId, type: 'subtract', score: 3, reason: '统计验证', date: '2026-12-10' },
      ...auth(gdT),
    })
    const stats: any = await $fetch(`/api/stats/summary?from=${from}&to=${to}`, auth(adminT))
    // 班级行：净分 = -3（只计班级记录，不因拆教师记录变 -9）
    const row = (stats.rows || []).find((r: any) => r.class_id === classId)
    expect(row).toBeTruthy()
    expect(row.net_score).toBe(-3)
    // 教师视角：正班名下 -3
    const tRow = (stats.teacher_rows || []).find((t: any) => t.teacher_id === headId)
    expect(tRow).toBeTruthy()
    expect(tRow.net_score).toBe(-3)
  })

  it('学生监督员加减分：仍只记班级，不落教师归属', async () => {
    const adminT = await login('admin', 'admin123')
    const stuT = await login('s1001', '123456')
    const { classId, headId } = await makeStaffedClass(adminT, 'd')
    // 监督员只能录入其被授权年级的班级；一年级 class_id 属于一年级，s1001 被授权一年级
    const r: any = await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: classId, type: 'subtract', score: 1, reason: '监督员检查' },
      ...auth(stuT),
    })
    expect(r.teacher_record_ids).toEqual([])
    const after: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    expect(sumTarget(after, headId)).toBe(0) // 不增加
  })

  it('撤销年级主任记录：连带撤销其正副班记录', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await gradeDirector()
    const { classId, headId, deputyId } = await makeStaffedClass(adminT, 'e')
    const r: any = await $fetch('/api/records', {
      method: 'POST',
      body: { class_id: classId, type: 'subtract', score: 1, reason: '待撤销' },
      ...auth(gdT),
    })
    const before: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    expect(sumTarget(before, headId)).toBe(-1)
    expect(sumTarget(before, deputyId)).toBe(-1)
    await $fetch(`/api/records/${r.id}/void`, { method: 'POST', ...auth(adminT) })
    const after: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    // 撤销班级记录后，正副班的两条教师记录也应被连带作废
    expect(sumTarget(after, headId)).toBe(0)
    expect(sumTarget(after, deputyId)).toBe(0)
  })
})

describe('E2E: 正副班直接加减分 + 记录/统计的教师视角', () => {
  // 复用：建一个正、副班齐全的班级
  async function makeStaffedClass2(adminT: string, suffix: string) {
    const grades: any[] = await $fetch('/api/admin/grades', auth(adminT))
    const grade = grades[0]
    const cls: any = await $fetch('/api/admin/classes', {
      method: 'POST', ...auth(adminT),
      body: { name: `E2E教师班2-${suffix}`, grade_id: grade.id, head_teacher_user_id: null, deputy_head_teacher_user_id: null },
    })
    const head: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: `e2eth2${suffix}`, name: `正班2${suffix}`, password: 'pw123', role: 'head_teacher', class_id: cls.id },
    })
    const deputy: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: `e2edp2${suffix}`, name: `副班2${suffix}`, password: 'pw123', role: 'deputy_head_teacher', class_id: cls.id },
    })
    await $fetch(`/api/admin/classes/${cls.id}`, {
      method: 'PUT', ...auth(adminT),
      body: { name: `E2E教师班2-${suffix}`, grade_id: grade.id, head_teacher_user_id: head.id, deputy_head_teacher_user_id: deputy.id },
    })
    return { classId: cls.id, headId: head.id, deputyId: deputy.id, gradeId: grade.id, gradeName: grade.name }
  }

  it('年级主任给某班的正班主任单独加分：只落一条教师记录，不入班级分', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await login('g1', '123456')
    const { classId, headId } = await makeStaffedClass2(adminT, 'a')
    const r: any = await $fetch('/api/records/teacher', {
      method: 'POST', ...auth(gdT),
      body: { class_id: classId, target_teacher_user_id: headId, type: 'add', score: 2, reason: '正班专项加分' },
    })
    expect(r.id).toBeTruthy()
    const all: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    const rec = all.find((x) => x.id === r.id)
    expect(rec.target_teacher_user_id).toBe(headId)
    expect(rec.score).toBe(2)
    // 班级记录不受影响：该班无 target 为空的记录新增
    const classRecs = all.filter((x) => x.class_id === classId && !x.target_teacher_user_id)
    expect(classRecs.length).toBe(0)
  })

  it('年级主任给副班主任扣分：可以，且只能操作本年级班级', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await login('g1', '123456')
    const { classId, deputyId } = await makeStaffedClass2(adminT, 'b')
    const r: any = await $fetch('/api/records/teacher', {
      method: 'POST', ...auth(gdT),
      body: { class_id: classId, target_teacher_user_id: deputyId, type: 'subtract', score: 1, reason: '副班扣分' },
    })
    expect(r.id).toBeTruthy()
  })

  it('目标教师不属于该班 400', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await login('g1', '123456')
    const { classId } = await makeStaffedClass2(adminT, 'c')
    const other: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: 'e2eotherteacher', name: '别的老师', password: 'pw123', role: 'head_teacher', class_id: 1 },
    })
    await expect($fetch('/api/records/teacher', {
      method: 'POST', ...auth(gdT),
      body: { class_id: classId, target_teacher_user_id: other.id, type: 'add', score: 1 },
    })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('班主任无权限给正副班加减分 403', async () => {
    const adminT = await login('admin', 'admin123')
    const { classId, headId } = await makeStaffedClass2(adminT, 'd')
    const htT = await login('e2eth2d', 'pw123')
    // 该班主任给自己的班主扣分也不允许（白名单仅年级主任/德育主任）
    await expect($fetch('/api/records/teacher', {
      method: 'POST', ...auth(htT),
      body: { class_id: classId, target_teacher_user_id: headId, type: 'add', score: 1 },
    })).rejects.toMatchObject({ statusCode: 403 })
  })

  it('记录查询：target=teacher 只返回教师记录，并带 target_teacher_name', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await login('g1', '123456')
    const { classId, headId } = await makeStaffedClass2(adminT, 'e')
    await $fetch('/api/records/teacher', {
      method: 'POST', ...auth(gdT),
      body: { class_id: classId, target_teacher_user_id: headId, type: 'add', score: 3, reason: '教师视角' },
    })
    const teacherRecs: any[] = await $fetch('/api/records?target=teacher&limit=10000', auth(adminT))
    expect(teacherRecs.every((r) => r.target_teacher_user_id)).toBe(true)
    const mine = teacherRecs.find((r) => r.class_id === classId)
    expect(mine.target_teacher_name).toBeTruthy()
    // class 视角不含教师记录
    const classRecs: any[] = await $fetch('/api/records?target=class&limit=10000', auth(adminT))
    expect(classRecs.every((r) => !r.target_teacher_user_id)).toBe(true)
  })

  it('记录查询：按 target_teacher_user_id 精确筛选某位老师', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await login('g1', '123456')
    const { classId, headId } = await makeStaffedClass2(adminT, 'f')
    await $fetch('/api/records/teacher', {
      method: 'POST', ...auth(gdT),
      body: { class_id: classId, target_teacher_user_id: headId, type: 'add', score: 1 },
    })
    const recs: any[] = await $fetch(`/api/records?target_teacher_user_id=${headId}&limit=10000`, auth(adminT))
    expect(recs.length).toBeGreaterThan(0)
    expect(recs.every((r) => r.target_teacher_user_id === headId)).toBe(true)
  })
})

describe('E2E: 统计 teacher_rows 按「班级号+正班先副班」排序', () => {
  it('同一班级正班排在副班前；班级按 id 升序', async () => {
    const adminT = await login('admin', 'admin123')
    const gdT = await login('g1', '123456')
    // 建两个班，各自正副班，给正副班各打分，确保 teacher_rows 非空
    async function makeClass(suffix: string) {
      const grades: any[] = await $fetch('/api/admin/grades', auth(adminT))
      const cls: any = await $fetch('/api/admin/classes', {
        method: 'POST', ...auth(adminT),
        body: { name: `E2E排序班${suffix}`, grade_id: grades[0].id, head_teacher_user_id: null, deputy_head_teacher_user_id: null },
      })
      const head: any = await $fetch('/api/admin/users', {
        method: 'POST', ...auth(adminT),
        body: { account: `e2eordh${suffix}`, name: `排正${suffix}`, password: 'pw123', role: 'head_teacher', class_id: cls.id },
      })
      const dep: any = await $fetch('/api/admin/users', {
        method: 'POST', ...auth(adminT),
        body: { account: `e2eordd${suffix}`, name: `排副${suffix}`, password: 'pw123', role: 'deputy_head_teacher', class_id: cls.id },
      })
      await $fetch(`/api/admin/classes/${cls.id}`, {
        method: 'PUT', ...auth(adminT),
        body: { name: `E2E排序班${suffix}`, grade_id: grades[0].id, head_teacher_user_id: head.id, deputy_head_teacher_user_id: dep.id },
      })
      for (const tid of [head.id, dep.id]) {
        await $fetch('/api/records/teacher', {
          method: 'POST', ...auth(gdT),
          body: { class_id: cls.id, target_teacher_user_id: tid, type: 'subtract', score: 1, date: '2026-12-10' },
        })
      }
      return { cls, head, dep }
    }
    const a = await makeClass('a')
    const b = await makeClass('b')
    const stats: any = await $fetch('/api/stats/summary?from=2026-12-01&to=2026-12-31', auth(adminT))
    const rows = (stats.teacher_rows || []).filter((r: any) => r.class_id === a.cls.id || r.class_id === b.cls.id)
    // 先出现的班级 id 更小
    const firstA = rows.findIndex((r: any) => r.class_id === a.cls.id)
    const firstB = rows.findIndex((r: any) => r.class_id === b.cls.id)
    expect(firstA).toBeGreaterThanOrEqual(0)
    expect(firstB).toBeGreaterThanOrEqual(0)
    if (a.cls.id < b.cls.id) expect(firstA).toBeLessThan(firstB)
    // 同班内：正班在副班前
    const clsRows = rows.filter((r: any) => r.class_id === a.cls.id)
    expect(clsRows[0].role_order).toBe(0) // 正班
    expect(clsRows[1].role_order).toBe(1) // 副班
    expect(clsRows[0].teacher_id).toBe(a.head.id)
    expect(clsRows[1].teacher_id).toBe(a.dep.id)
  })
})

describe('E2E: 文明礼仪监督员管理员（supervisor_manager，学生账号·只读）', () => {
  let mgrT = ''

  it('管理员可创建文明礼仪监督员管理员账号（学生账号，不绑定年级/班级）', async () => {
    const adminT = await login('admin', 'admin123')
    await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: 'e2esupmgr', name: 'E2E监督员管理员', role: 'supervisor_manager', password: 'pw123' },
    })
    const res: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'e2esupmgr', password: 'pw123' } })
    expect(res.user.role).toBe('supervisor_manager')
    expect(res.user.grade_id).toBeNull()
    expect(res.user.class_id).toBeNull()
    expect(res.token).toBeTruthy()
    mgrT = res.token
  })

  it('监督员管理员身份不能绑定年级/班级（400）', async () => {
    const adminT = await login('admin', 'admin123')
    await expect($fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: { account: 'e2esupmgrbad', name: 'X', role: 'supervisor_manager', password: 'pw123', grade_id: 1 },
    })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('可「记录查询」：能看到全校全部记录（含监督员的录入）', async () => {
    const recs: any[] = await $fetch('/api/records?limit=10000', auth(mgrT))
    expect(Array.isArray(recs)).toBe(true)
    expect(recs.length).toBeGreaterThan(0)
    // 能看到不同录入人（监督员 + 其他角色）的记录
    const roles = new Set(recs.map((r: any) => r.recorder_role))
    expect(roles.size).toBeGreaterThan(0)
    // 记录查询的筛选也能用：按年级
    const byGrade: any[] = await $fetch('/api/records?grade_id=1&limit=10000', auth(mgrT))
    expect(byGrade.every((r: any) => r.class_id != null)).toBe(true)
  })

  it('可「查看统计」：能读全校周/月统计（与校长/管理员同口径，全部班级）', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/stats/summary?period=week', auth(mgrT))
    const a: any = await $fetch('/api/stats/summary?period=week', auth(adminT))
    expect(r.rows.length).toBeGreaterThan(0)
    expect(r.rows.length).toBe(a.rows.length)
    expect(Array.isArray(r.groups)).toBe(true)
  })

  it('只能查：不能录入、不能批量、不能教师加减分', async () => {
    await expect($fetch('/api/records', { method: 'POST', ...auth(mgrT), body: { class_id: 1, type: 'subtract', score: 1 } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/records/batch', { method: 'POST', ...auth(mgrT), body: { grade_id: 1, type: 'subtract', score: 1 } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/records/teacher', { method: 'POST', ...auth(mgrT), body: { class_id: 1, target_teacher_user_id: 1, type: 'subtract', score: 1 } }))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('只能查：不能撤销记录、不能改记录日期、不能进后台管理', async () => {
    const adminT = await login('admin', 'admin123')
    const recs: any[] = await $fetch('/api/records?limit=1', auth(adminT))
    const recId = recs[0]?.id
    expect(recId).toBeTruthy()
    await expect($fetch(`/api/records/${recId}/void`, { method: 'POST', ...auth(mgrT) }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch(`/api/records/${recId}/date`, { method: 'POST', ...auth(mgrT), body: { date: '2026-01-01' } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/admin/users', auth(mgrT))).rejects.toMatchObject({ statusCode: 403 })
  })

  it('监督员（student）仍然不能看统计（H1 不回退）', async () => {
    const stuT = await login('s1001', '123456')
    await expect($fetch('/api/stats/summary?period=week', auth(stuT))).rejects.toMatchObject({ statusCode: 403 })
  })

  it('记录查询的筛选参数可用：日期区间 / 类型 / 班级', async () => {
    const adminT = await login('admin', 'admin123')
    const all: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    const sample = all[0]
    expect(sample).toBeTruthy()
    const day = String(sample.created_at).slice(0, 10)
    const sameDay: any[] = await $fetch(`/api/records?from=${day}&to=${day}&limit=10000`, auth(mgrT))
    expect(sameDay.every((r: any) => String(r.created_at).slice(0, 10) === day)).toBe(true)
    const byClass: any[] = await $fetch(`/api/records?class_id=${sample.class_id}&limit=10000`, auth(mgrT))
    expect(byClass.every((r: any) => r.class_id === sample.class_id)).toBe(true)
    const byType: any[] = await $fetch('/api/records?type=subtract&limit=10000', auth(mgrT))
    expect(byType.every((r: any) => r.type === 'subtract')).toBe(true)
  })

  it('recorder_role=student：只看文明礼仪监督员录入的记录；叠加 type=subtract 只看其扣分', async () => {
    const adminT = await login('admin', 'admin123')
    // 本块自足：造一条文明礼仪监督员的扣分 + 一条德育主任的扣分作对比
    const stuT = await login('s1001', '123456')
    await $fetch('/api/records', { method: 'POST', ...auth(stuT), body: { class_id: 1, type: 'subtract', score: 1, reason: 'E2E监督员扣分-recorder_role' } })
    const moralT = await login('moral', '123456')
    await $fetch('/api/records', { method: 'POST', ...auth(moralT), body: { class_id: 1, type: 'subtract', score: 1, reason: 'E2E德育主任扣分-recorder_role' } })

    const stuOnly: any[] = await $fetch('/api/records?recorder_role=student&limit=10000', auth(mgrT))
    expect(stuOnly.length).toBeGreaterThan(0)
    expect(stuOnly.every((r: any) => r.recorder_role === 'student')).toBe(true)
    // 对比：全部记录里一定有非 student 录入的（验证过滤器真的过滤了）
    const all: any[] = await $fetch('/api/records?limit=10000', auth(adminT))
    expect(all.some((r: any) => r.recorder_role !== 'student')).toBe(true)

    const stuSub: any[] = await $fetch('/api/records?recorder_role=student&type=subtract&limit=10000', auth(mgrT))
    expect(stuSub.length).toBeGreaterThan(0)
    expect(stuSub.every((r: any) => r.recorder_role === 'student' && r.type === 'subtract')).toBe(true)
    expect(stuSub.every((r: any) => r.score < 0)).toBe(true)
  })

  it('统计可按自定义日期区间查询（与管理员同口径）', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/stats/summary?from=2026-01-01&to=2026-12-31', auth(mgrT))
    const a: any = await $fetch('/api/stats/summary?from=2026-01-01&to=2026-12-31', auth(adminT))
    expect(r.from).toBe('2026-01-01')
    expect(r.to).toBe('2026-12-31')
    expect(r.rows.length).toBe(a.rows.length)
  })

  it('记录查询/统计筛选下拉需要的年级、班级列表可读（只读）', async () => {
    const grades: any[] = await $fetch('/api/admin/grades', auth(mgrT))
    const classes: any[] = await $fetch('/api/admin/classes', auth(mgrT))
    expect(grades.length).toBeGreaterThan(0)
    expect(classes.length).toBeGreaterThan(0)
  })

  it('只读：不能改用户 / 年级 / 班级 / 扣分项等后台写接口（403）', async () => {
    await expect($fetch('/api/admin/users', { method: 'POST', ...auth(mgrT), body: { account: 'x', name: 'x', role: 'student', password: 'x' } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/admin/grades', { method: 'POST', ...auth(mgrT), body: { name: 'x' } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/admin/classes', { method: 'POST', ...auth(mgrT), body: { name: 'x', grade_id: 1 } }))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect($fetch('/api/admin/rules', { method: 'POST', ...auth(mgrT), body: { name: 'x', type: 'subtract', default_score: 1 } }))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('也可以用 roles 数组创建 supervisor_manager 身份（后台学生账号类型切换提交的形态）', async () => {
    const adminT = await login('admin', 'admin123')
    const created: any = await $fetch('/api/admin/users', {
      method: 'POST', ...auth(adminT),
      body: {
        account: 'e2esupmgr2', name: 'E2E监督员管理员2', password: 'pw123',
        roles: [{ role: 'supervisor_manager', grade_id: null, class_id: null, is_primary: true }],
      },
    })
    expect(created.id).toBeTruthy()
    const res: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'e2esupmgr2', password: 'pw123' } })
    expect(res.user.role).toBe('supervisor_manager')
    // 该账号在 admin users 列表里 roles 是 supervisor_manager 且不绑年级班级
    const users: any[] = await $fetch('/api/admin/users', auth(adminT))
    const row = users.find((u: any) => u.account === 'e2esupmgr2')
    expect(row.roles.some((r: any) => r.role === 'supervisor_manager' && r.grade_id == null && r.class_id == null)).toBe(true)
  })

  it('Android 学生端入口（portal=student）也可登录 supervisor_manager 账号', async () => {
    const r: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'e2esupmgr', password: 'pw123', portal: 'student' } })
    expect(r.token).toBeTruthy()
    expect(r.user.role).toBe('supervisor_manager')
    // 该 token 可正常读记录查询 / 统计（只读）
    const recs: any[] = await $fetch('/api/records?limit=1', auth(r.token))
    expect(Array.isArray(recs)).toBe(true)
    const stats: any = await $fetch('/api/stats/summary?period=week', auth(r.token))
    expect(Array.isArray(stats.rows)).toBe(true)
  })

  it('Android 学生端入口仍拒绝班主任/年级主任等非学生身份（403）', async () => {
    await expect($fetch('/api/auth/login', { method: 'POST', body: { account: 'g1', password: '123456', portal: 'student' } }))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('批量导入：中文角色别名「文明礼仪监督员管理员」可建 supervisor_manager 账号', async () => {
    const adminT = await login('admin', 'admin123')
    const r: any = await $fetch('/api/admin/import/users', {
      method: 'POST', ...auth(adminT),
      body: { rows: [{ account: 'e2eimpmgr', name: 'E2E导入监督员管理员', password: '123456', roles: [{ role: '文明礼仪监督员管理员' }] }] },
    })
    expect(r.created).toBe(1)
    expect(r.errors).toEqual([])
    const res: any = await $fetch('/api/auth/login', { method: 'POST', body: { account: 'e2eimpmgr', password: '123456' } })
    expect(res.user.role).toBe('supervisor_manager')
  })
})
