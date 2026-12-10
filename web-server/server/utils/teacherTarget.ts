/**
 * 教师归属（年级主任 / 德育主任加减分 → 落到班级正副班主任头上）通用逻辑。
 *
 * 背景：需求要求年级主任（及德育主任）的加减分不再仅挂在「班级」，而应同时挂到
 * 该班的正班主任、副班主任头上。这样每位教师都能看到并累计落到自己名下的加减分。
 *
 * 设计取舍：
 * - 一次提交仍写入**一条班级记录**（records.target_teacher_user_id = null），保持班级统计口径不变；
 * - 同时为班级每位正/副班各写一条**教师记录**（records.target_teacher_user_id = 教师 id）；
 * - 班级统计 / 排名只统计教师归属为空的班级记录，避免拆条后班级分数翻倍；
 * - 教师视角统计只统计有教师归属的记录，得到每位教师名下的加减分。
 */

/** 与班级正副班主任归属相关的字段子集 */
export interface ClassTeachers {
  head_teacher_user_id?: number | null
  deputy_head_teacher_user_id?: number | null
}

/** 记录类型：加分 / 扣分 */
export type RecordType = 'add' | 'subtract'

/** 需要落教师归属的角色：年级主任、德育主任（学生监督员仍只记班级） */
const TEACHER_SCOPED_ROLES = new Set(['grade_director', 'moral_director'])

/** 当前角色是否需要把加减分落到班级正副班主任头上 */
export function isTeacherScopedRole(role: string | null | undefined): boolean {
  return !!role && TEACHER_SCOPED_ROLES.has(role)
}

/**
 * 解析班级对应的教师用户 id 列表（正班在前、副班在后），去重并过滤非法值。
 * 正副班都没有时返回空数组（调用方据此跳过教师归属写入）。
 */
export function resolveTeacherTargets(cls: ClassTeachers | null | undefined): number[] {
  if (!cls) return []
  const out: number[] = []
  const push = (v: unknown) => {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0 && !out.includes(n)) out.push(n)
  }
  push(cls.head_teacher_user_id)
  push(cls.deputy_head_teacher_user_id)
  return out
}

/** 记录正负分值：加分取正、扣分取负 */
export function computeRecordSignedScore(type: RecordType, score: number): number {
  return type === 'subtract' ? -score : score
}
