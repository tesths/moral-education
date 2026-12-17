import { describe, it, expect } from 'vitest'
import { authRedirect, formatScore, filterClassesForRole, ROLE_LABEL, ROLE_OPTIONS, isMenuActive, menuFor, canRecord, canVoidRecord, isSchoolWide, isSupervisorManager, type AuthUser } from '~~/app/composables/useAuthUtils'

describe('formatScore', () => {
  it('加分带 +', () => {
    expect(formatScore('add', 3)).toBe('+3')
    expect(formatScore('add', -3)).toBe('+3') // 取绝对值
  })
  it('扣分为负', () => {
    expect(formatScore('subtract', 2)).toBe('-2')
    expect(formatScore('subtract', -2)).toBe('-2')
  })
})

describe('filterClassesForRole', () => {
  const classes = [
    { id: 1, grade_id: 1, name: '高一1班' },
    { id: 2, grade_id: 1, name: '高一2班' },
    { id: 3, grade_id: 2, name: '高二1班' },
  ]
  it('未登录返回空', () => {
    expect(filterClassesForRole(classes, null)).toEqual([])
  })
  it('admin 返回全部', () => {
    const u: any = { role: 'admin' }
    expect(filterClassesForRole(classes, u).length).toBe(3)
  })
  it('校长 / 德育主任返回全部', () => {
    expect(filterClassesForRole(classes, { role: 'principal' } as any).length).toBe(3)
    expect(filterClassesForRole(classes, { role: 'moral_director' } as any).length).toBe(3)
  })
  it('年级主任只返回本年级', () => {
    const u: any = { role: 'grade_director', grade_id: 1 }
    expect(filterClassesForRole(classes, u).map((c) => c.id)).toEqual([1, 2])
  })
  it('班主任只返回本班；文明礼仪监督员返回被授权年级的班级', () => {
    const u: any = { role: 'head_teacher', class_id: 2 }
    expect(filterClassesForRole(classes, u).map((c) => c.id)).toEqual([2])
    // 监督员：被授权年级 1 → 只看到年级 1 的班级（1、2）
    const s: any = { role: 'student', allRoles: [{ role: 'student', grade_id: 1 }] }
    expect(filterClassesForRole(classes, s).map((c) => c.id)).toEqual([1, 2])
  })
})

describe('ROLE_LABEL', () => {
  it('角色中文标签齐全', () => {
    expect(ROLE_LABEL.admin).toBe('超级管理员')
    expect(ROLE_LABEL.principal).toBe('校长')
    expect(ROLE_LABEL.moral_director).toBe('德育主任')
    expect(ROLE_LABEL.grade_director).toBe('年级主任')
    expect(ROLE_LABEL.head_teacher).toBe('班主任')
    expect(ROLE_LABEL.student).toBe('文明礼仪监督员')
    expect(ROLE_LABEL.supervisor_manager).toBe('文明礼仪监督员管理员')
  })
  it('ROLE_OPTIONS 覆盖全部角色', () => {
    const values = ROLE_OPTIONS.map((o) => o.value).sort()
    expect(values).toEqual(['admin', 'deputy_head_teacher', 'grade_director', 'head_teacher', 'moral_director', 'principal', 'student', 'supervisor_manager'])
  })
})


describe('isMenuActive（导航高亮）', () => {
  it('精确路径匹配', () => {
    expect(isMenuActive('/records', '/records')).toBe(true)
    expect(isMenuActive('/stats', '/stats')).toBe(true)
  })
  it('不再误匹配前缀：/records 不应激活 /record', () => {
    expect(isMenuActive('/records', '/record')).toBe(false)
    expect(isMenuActive('/record', '/records')).toBe(false)
  })
  it('工作台 / 仅精确匹配', () => {
    expect(isMenuActive('/', '/')).toBe(true)
    expect(isMenuActive('/records', '/')).toBe(false)
  })
  it('支持子路径（to + / 前缀）', () => {
    expect(isMenuActive('/records/123', '/records')).toBe(true)
  })
  it('不同菜单互不激活', () => {
    const paths = ['/records', '/record', '/stats', '/admin']
    const active = paths.filter(t => isMenuActive('/records', t))
    expect(active).toEqual(['/records'])
  })
})

describe('menuFor（按角色菜单 / 路由白名单同源）', () => {
  const tos = (role: any) => menuFor({ id: 1, account: 'x', name: 'x', role, grade_id: null, class_id: null } as any).map((m) => m.to)

  it('未登录返回空菜单', () => {
    expect(menuFor(null)).toEqual([])
    expect(menuFor(undefined)).toEqual([])
  })

  it('教职角色都含工作台', () => {
    for (const role of ROLE_OPTIONS.map((o) => o.value).filter((role) => role !== 'student' && role !== 'supervisor_manager')) {
      expect(tos(role)[0]).toBe('/')
    }
  })

  it('supervisor_manager：与校长同样的只读查看菜单（工作台/记录查询/统计），不录入', () => {
    expect(tos('supervisor_manager')).toEqual(['/', '/records', '/stats'])
  })

  it('admin：工作台/记录查询/统计/后台，不录入、不整年级', () => {
    expect(tos('admin')).toEqual(['/', '/records', '/stats', '/admin'])
  })

  it('principal：工作台/记录查询/统计，不录入', () => {
    expect(tos('principal')).toEqual(['/', '/records', '/stats'])
  })

  it('moral_director：工作台/评分录入/整年级加减分/记录查询/统计', () => {
    expect(tos('moral_director')).toEqual(['/', '/record', '/grade-record', '/records', '/stats'])
  })

  it('grade_director：工作台/整年级加减分/记录查询/统计', () => {
    expect(tos('grade_director')).toEqual(['/', '/grade-record', '/records', '/stats'])
  })

  it('head_teacher：工作台/记录查询/统计', () => {
    expect(tos('head_teacher')).toEqual(['/', '/records', '/stats'])
  })

  it('student：评分录入/本人记录', () => {
    expect(tos('student')).toEqual(['/record', '/mine'])
  })
})

describe('统一登录与页面访问', () => {
  const student = { id: 1, account: 's1', name: '监督员', role: 'student', grade_id: 1, class_id: null } satisfies AuthUser
  const staff = { ...student, id: 2, account: 't1', name: '教师', role: 'moral_director' } satisfies AuthUser

  it('未登录或只有令牌时，可以停在登录页，受保护页面跳回登录', () => {
    expect(authRedirect('/login/', null, null)).toBeUndefined()
    expect(authRedirect('/login', 'token', null)).toBeUndefined()
    expect(authRedirect('/record', 'token', null)).toBe('/login')
  })

  it('监督员从统一入口进入录入，只能访问录入和本人记录', () => {
    expect(authRedirect('/login', 'token', student)).toBe('/record')
    expect(authRedirect('/', 'token', student)).toBe('/record')
    expect(authRedirect('/admin', 'token', student)).toBe('/record')
    expect(authRedirect('/record/', 'token', student)).toBeUndefined()
    expect(authRedirect('/mine', 'token', student)).toBeUndefined()
  })

  it('教师从同一入口进入工作台，可按角色访问原有录入页面', () => {
    expect(authRedirect('/login', 'token', staff)).toBe('/')
    expect(authRedirect('/mine', 'token', staff)).toBe('/')
    expect(authRedirect('/record', 'token', staff)).toBeUndefined()
  })
})

describe('canRecord（录入白名单）', () => {
  it('监督员、年级主任、德育主任可录入', () => {
    expect(canRecord({ role: 'student' } as any)).toBe(true)
    expect(canRecord({ role: 'grade_director' } as any)).toBe(true)
    expect(canRecord({ role: 'moral_director' } as any)).toBe(true)
  })
  it('管理员、校长、班主任不可录入', () => {
    expect(canRecord({ role: 'admin' } as any)).toBe(false)
    expect(canRecord({ role: 'principal' } as any)).toBe(false)
    expect(canRecord({ role: 'head_teacher' } as any)).toBe(false)
  })
  it('未登录不可录入', () => {
    expect(canRecord(null)).toBe(false)
    expect(canRecord(undefined)).toBe(false)
  })
})

describe('canVoidRecord（记录撤销/作废入口权限）', () => {
  const record = { recorder_user_id: 7 }
  it('录入人可撤销本人记录', () => {
    expect(canVoidRecord(record, { id: 7, role: 'student' } as any)).toBe(true)
    expect(canVoidRecord(record, { id: 7, role: 'grade_director' } as any)).toBe(true)
    expect(canVoidRecord(record, { id: 7, role: 'moral_director' } as any)).toBe(true)
  })
  it('超级管理员可作废任意记录', () => {
    expect(canVoidRecord(record, { id: 1, role: 'admin' } as any)).toBe(true)
  })
  it('其他用户不能撤销他人记录，校长/班主任也不能', () => {
    expect(canVoidRecord(record, { id: 8, role: 'student' } as any)).toBe(false)
    expect(canVoidRecord(record, { id: 8, role: 'principal' } as any)).toBe(false)
    expect(canVoidRecord(record, { id: 8, role: 'head_teacher' } as any)).toBe(false)
  })
  it('无记录或未登录时不可撤销', () => {
    expect(canVoidRecord(null, { id: 7, role: 'student' } as any)).toBe(false)
    expect(canVoidRecord(record, null)).toBe(false)
    expect(canVoidRecord({ recorder_user_id: null }, { id: 7, role: 'student' } as any)).toBe(false)
  })
})

describe('isSchoolWide（全校可见角色）', () => {
  it('admin / principal / moral_director 为全校', () => {
    expect(isSchoolWide({ role: 'admin' } as any)).toBe(true)
    expect(isSchoolWide({ role: 'principal' } as any)).toBe(true)
    expect(isSchoolWide({ role: 'moral_director' } as any)).toBe(true)
  })
  it('其余角色非全校，未登录非全校', () => {
    expect(isSchoolWide({ role: 'grade_director' } as any)).toBe(false)
    expect(isSchoolWide({ role: 'head_teacher' } as any)).toBe(false)
    expect(isSchoolWide({ role: 'student' } as any)).toBe(false)
    expect(isSchoolWide(null)).toBe(false)
    expect(isSchoolWide(undefined)).toBe(false)
  })
})

describe('文明礼仪监督员管理员（supervisor_manager）', () => {
  const mgr = { id: 9, account: 'supmgr', name: '监督员管理员', role: 'supervisor_manager', grade_id: null, class_id: null } satisfies AuthUser

  it('登录后进入工作台，可访问记录查询与周/月统计，其他路由回工作台', () => {
    expect(authRedirect('/login', 'token', mgr)).toBe('/')
    expect(authRedirect('/', 'token', mgr)).toBeUndefined()
    expect(authRedirect('/records', 'token', mgr)).toBeUndefined()
    expect(authRedirect('/stats', 'token', mgr)).toBeUndefined()
    expect(authRedirect('/admin', 'token', mgr)).toBe('/')
    expect(authRedirect('/record', 'token', mgr)).toBe('/')
    expect(authRedirect('/grade-record', 'token', mgr)).toBe('/')
  })
  it('不是录入角色、不能撤销记录、isSchoolWide 不含它', () => {
    expect(canRecord(mgr)).toBe(false)
    expect(canVoidRecord({ recorder_user_id: 9 }, mgr)).toBe(false)
    expect(isSchoolWide(mgr)).toBe(false)
    expect(isSupervisorManager(mgr)).toBe(true)
    expect(isSupervisorManager({ ...mgr, role: 'admin' })).toBe(false)
  })
  it('可筛选全部班级（只读查看所有监督员录入情况）', () => {
    const classes = [
      { id: 1, grade_id: 1 },
      { id: 2, grade_id: 2 },
    ]
    expect(filterClassesForRole(classes, mgr).map((c) => c.id)).toEqual([1, 2])
  })
})
