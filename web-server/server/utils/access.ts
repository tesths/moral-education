export type Role =
  | 'admin'
  | 'principal'
  | 'moral_director'
  | 'grade_director'
  | 'head_teacher'
  | 'deputy_head_teacher'
  | 'student'
  | 'supervisor_manager'

export interface UserLike {
  role: Role
  grade_id?: number | null
  class_id?: number | null
  allRoles?: Array<{ role: Role; grade_id?: number | null; class_id?: number | null }>
}

export interface ClassLike {
  id: number
  grade_id: number
}

/** 全部角色枚举（供 API 校验与前端选项复用） */
export const ROLES: Role[] = [
  'admin',
  'principal',
  'moral_director',
  'grade_director',
  'head_teacher',
  'deputy_head_teacher',
  'student',
  'supervisor_manager',
]

/** 全校可见（无需按年级/班级收窄）的角色 */
export const SCHOOL_WIDE_ROLES: Role[] = ['admin', 'principal', 'moral_director']

/** 是否全校可见 */
export function isSchoolWide(user: UserLike): boolean {
  return SCHOOL_WIDE_ROLES.includes(user.role)
}

/**
 * 文明礼仪监督员管理员（supervisor_manager）：
 * 只读查看所有文明礼仪监督员（student）的录入情况，不能录入、不能撤销、不能统计、不能进后台。
 */
export function isSupervisorManager(user: UserLike): boolean {
  return user.role === 'supervisor_manager'
}

/**
 * 文明礼仪监督员（student）被授权的年级 id 集合。
 * 监督员通过多条 student 身份（user_roles，每条带 grade_id）表示「可检查的年级」；
 * 若一条都没有 grade_id，则回退到 user.grade_id；再没有则返回空集合（=无权任何年级）。
 */
export function studentGrades(user: UserLike): number[] {
  const set = new Set<number>()
  for (const r of user.allRoles || []) {
    if (r.role === 'student' && r.grade_id != null) set.add(Number(r.grade_id))
  }
  if (set.size === 0 && user.grade_id != null) set.add(Number(user.grade_id))
  return [...set]
}

/**
 * 返回用户可见的班级 id 列表；全校可见角色返回 null 表示全部。
 * - admin / principal / moral_director：全部（null）
 * - grade_director：本年级
 * - head_teacher：本班
 * - student（文明礼仪监督员）：全部（null），录入页可检查任意班级，查询页可查看所有班级的提交记录
 *
 * 本函数同时用于「记录查询」与「统计」。student 的 null 仅服务于监督员查看所有提交记录，
 * 不可外溢到统计：统计接口已在 stats/summary 用 requireRole 排除 student（H1）。
 */
export function classScopeFor(user: UserLike, classes: ClassLike[]): number[] | null {
  if (isSchoolWide(user)) return null
  // 文明礼仪监督员管理员：只读查看所有监督员的录入情况，需要看到全校班级（筛选/列表）。
  // 其可读的数据仅限「监督员录入的记录」——普通 /api/records 已对其 403，
  // 统计接口 requireRole 也不含该角色，故不会外溢到「全部记录」或统计。
  if (isSupervisorManager(user)) return null
  // 监督员：只能查看/录入其被授权年级的班级（可跨多个年级）
  if (user.role === 'student') {
    const grades = studentGrades(user)
    return classes.filter((c) => grades.includes(c.grade_id)).map((c) => c.id)
  }
  if (user.role === 'grade_director') {
    return classes.filter((c) => c.grade_id === user.grade_id).map((c) => c.id)
  }
  // head_teacher / deputy_head_teacher：本班
  return user.class_id ? classes.filter((c) => c.id === user.class_id).map((c) => c.id) : []
}

/** 允许录入评分的角色白名单：监督员、年级主任、德育主任；admin/principal/head_teacher 不录入 */
const RECORD_ROLES: Role[] = ['student', 'grade_director', 'moral_director']

/**
 * 是否允许对该班级录入评分（加分/扣分）。
 */
export function canRecordClass(user: UserLike, cls: ClassLike): boolean {
  if (!RECORD_ROLES.includes(user.role)) return false
  // 年级主任仅本年级；德育主任可录入任意班级
  if (user.role === 'grade_director') return cls.grade_id === user.grade_id
  // 监督员：仅被授权年级的班级
  if (user.role === 'student') return studentGrades(user).includes(cls.grade_id)
  return true
}

/** 可对班级正/副班主任直接加减分的角色：仅年级主任（本年级）与德育主任（任意班级） */
const TEACHER_SCORE_ROLES: Role[] = ['grade_director', 'moral_director']

/**
 * 是否允许给该班级的正/副班主任直接加减分：
 * - 年级主任：仅本年级班级
 * - 德育主任：任意班级
 * - 其他角色（含学生监督员、班主任）：不允许
 */
export function canScoreTeachers(user: UserLike, cls: ClassLike): boolean {
  if (!TEACHER_SCORE_ROLES.includes(user.role)) return false
  if (user.role === 'grade_director') return cls.grade_id === user.grade_id
  return true
}

/** 是否可进入后台管理（配置类页面） */
export function canManageAdmin(user: UserLike): boolean {
  return user.role === 'admin'
}

/**
 * 是否可无条件作废任意记录：仅 admin。
 * 其他角色的「只能撤销自己提交的记录」由 void.post.ts 结合记录提交人判断。
 */
export function canVoidRecord(user: UserLike): boolean {
  return user.role === 'admin'
}
