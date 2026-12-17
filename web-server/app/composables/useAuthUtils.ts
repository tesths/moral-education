export type Role =
  | 'admin'
  | 'principal'
  | 'moral_director'
  | 'grade_director'
  | 'head_teacher'
  | 'deputy_head_teacher'
  | 'student'
  | 'supervisor_manager'

/** 一条可切换的身份（对应 user_roles 表的一行），字段名与后端契约一致 */
export interface RoleInfo {
  id: number
  role: Role
  grade_id: number | null
  class_id: number | null
  grade_name: string | null
  class_name: string | null
  is_primary: boolean
}

export interface AuthUser {
  id: number
  account: string
  name: string
  role: Role
  grade_id: number | null
  class_id: number | null
  roleId?: number | null
  allRoles?: RoleInfo[]
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: '超级管理员',
  principal: '校长',
  moral_director: '德育主任',
  grade_director: '年级主任',
  head_teacher: '班主任',
  deputy_head_teacher: '副班主任',
  student: '文明礼仪监督员',
  supervisor_manager: '文明礼仪监督员管理员',
}

/** 全部角色，按管理层级由高到低排列（供后台角色下拉复用） */
export const ROLE_OPTIONS: { label: string; value: Role }[] = [
  { label: '超级管理员', value: 'admin' },
  { label: '校长', value: 'principal' },
  { label: '德育主任', value: 'moral_director' },
  { label: '年级主任', value: 'grade_director' },
  { label: '班主任', value: 'head_teacher' },
  { label: '副班主任', value: 'deputy_head_teacher' },
  { label: '文明礼仪监督员', value: 'student' },
  { label: '文明礼仪监督员管理员', value: 'supervisor_manager' },
]

/** 全校可见（无需按年级/班级收窄）的角色 */
export const SCHOOL_WIDE_ROLES: Role[] = ['admin', 'principal', 'moral_director']

/** 是否全校可见 */
export function isSchoolWide(u: AuthUser | null | undefined): boolean {
  return !!u && SCHOOL_WIDE_ROLES.includes(u.role)
}

/**
 * 文明礼仪监督员管理员：只读查看所有文明礼仪监督员的录入情况。
 * 不能录入、不能撤销、不能看统计、不能进后台。
 */
export function isSupervisorManager(u: AuthUser | null | undefined): boolean {
  return !!u && u.role === 'supervisor_manager'
}

/**
 * 文明礼仪监督员被授权的年级 id 集合。
 * 监督员用多条 student 身份（allRoles 里 role=student 且带 grade_id）表示可检查的年级；
 * 一条都没有 grade_id 时回退到 user.grade_id，再没有则空集合。
 */
export function studentGrades(u: AuthUser | null | undefined): number[] {
  if (!u) return []
  const set = new Set<number>()
  for (const r of u.allRoles || []) {
    if (r.role === 'student' && r.grade_id != null) set.add(Number(r.grade_id))
  }
  if (set.size === 0 && u.grade_id != null) set.add(Number(u.grade_id))
  return [...set]
}

/** 顶部菜单项（同时作为按角色路由白名单的依据） */
export interface MenuItem {
  to: string
  label: string
}

/** 当前身份登录后进入的页面。 */
export function homeForRole(role: Role | null | undefined): string {
  if (role === 'student') return '/record'
  return '/'
}

/** 首屏和页面导航使用同一套登录与角色规则。 */
export function authRedirect(path: string, token: string | null, user: AuthUser | null): string | undefined {
  const page = path.replace(/\/$/, '') || '/'
  const signedIn = !!token && !!user && Object.hasOwn(ROLE_LABEL, user.role)
  if (!signedIn) return page === '/login' ? undefined : '/login'

  if (menuFor(user).some((item) => isMenuActive(page, item.to))) return
  return homeForRole(user.role)
}

/**
 * 按角色返回可见菜单，顺序即导航顺序。
 * - admin：工作台、记录查询、周/月统计、后台管理（不录入）
 * - principal：工作台、记录查询、周/月统计（不录入）
 * - moral_director：工作台、评分录入、整年级加减分、记录查询、周/月统计（可录任意年级/班级）
 * - grade_director：工作台、整年级加减分、记录查询、周/月统计（仅本年级）
 * - head_teacher：工作台、记录查询、周/月统计
 * - student：评分录入、本人记录（只可检查获授权的班级）
 * - supervisor_manager：工作台、记录查询、周/月统计（只读，只能查）
 */
export function menuFor(user: AuthUser | null | undefined): MenuItem[] {
  if (!user) return []
  if (user.role === 'student') return [
    { to: '/record', label: '录入' },
    { to: '/mine', label: '我的' },
  ]
  const items: MenuItem[] = [{ to: '/', label: '工作台' }]
  switch (user.role) {
    case 'grade_director':
      items.push({ to: '/grade-record', label: '整年级加减分' })
      items.push({ to: '/records', label: '记录查询' })
      items.push({ to: '/stats', label: '周/月统计' })
      break
    case 'moral_director':
      items.push({ to: '/record', label: '评分录入' })
      items.push({ to: '/grade-record', label: '整年级加减分' })
      items.push({ to: '/records', label: '记录查询' })
      items.push({ to: '/stats', label: '周/月统计' })
      break
    case 'head_teacher':
    case 'deputy_head_teacher':
      items.push({ to: '/records', label: '记录查询' })
      items.push({ to: '/stats', label: '周/月统计' })
      break
    case 'admin':
      items.push({ to: '/records', label: '记录查询' })
      items.push({ to: '/stats', label: '周/月统计' })
      items.push({ to: '/admin', label: '后台管理' })
      break
    case 'principal':
      items.push({ to: '/records', label: '记录查询' })
      items.push({ to: '/stats', label: '周/月统计' })
      break
    case 'supervisor_manager':
      // 文明礼仪监督员管理员：只读，只可查（工作台 / 记录查询 / 周月统计）
      items.push({ to: '/records', label: '记录查询' })
      items.push({ to: '/stats', label: '周/月统计' })
      break
  }
  return items
}

/** 可录入评分的角色：监督员、年级主任、德育主任（管理员与校长不录入） */
export function canRecord(u: AuthUser | null | undefined): boolean {
  return !!u && (u.role === 'student' || u.role === 'grade_director' || u.role === 'moral_director')
}

/**
 * 前端页面判断某条记录能否撤销/作废：
 * - 超级管理员可作废任意记录
 * - 其他角色只能撤销本人提交的记录
 * 与后端 void.post.ts 的口径保持一致。
 */
export function canVoidRecord(record: { recorder_user_id?: number | null } | null | undefined, user: AuthUser | null | undefined): boolean {
  if (!record || !user) return false
  if (user.role === 'supervisor_manager') return false
  if (user.role === 'admin') return true
  return record.recorder_user_id != null && record.recorder_user_id === user.id
}

/** 表单/显示用的分数字符串：加分带 +，扣分为负 */
export function formatScore(type: 'add' | 'subtract', score: number): string {
  if (type === 'add') return `+${Math.abs(score)}`
  return `-${Math.abs(score)}`
}

/** 班级是否对某角色可见（下拉过滤用） */
export function filterClassesForRole(classes: any[], user: AuthUser | null): any[] {
  if (!user) return []
  if (isSchoolWide(user)) return classes
  // 文明礼仪监督员管理员：可查看所有监督员录入情况 → 可见全部班级（用于筛选）
  if (user.role === 'supervisor_manager') return classes
  // 文明礼仪监督员：只能看到/检查被授权年级的班级
  if (user.role === 'student') {
    const grades = studentGrades(user)
    return classes.filter((c) => grades.includes(Number(c.grade_id)))
  }
  if (user.role === 'grade_director') return classes.filter((c) => c.grade_id === user.grade_id)
  return classes.filter((c) => c.id === user.class_id)
}

/**
 * 判断顶部导航菜单项是否为当前激活项。
 * 修复：/record 不应误匹配 /records（前缀问题）。
 */
export function isMenuActive(currentPath: string, to: string): boolean {
  if (to === '/') return currentPath === '/'
  return currentPath === to || currentPath.startsWith(to + '/')
}
