import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { classScopeFor } from '~~/server/utils/access'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const q = getQuery(event)
  const db = await getDb(event)
  const where: string[] = ["r.status='active'"]
  const params: any[] = []

  const allClasses = await db.prepare('SELECT id,grade_id FROM classes').all() as any[]
  const scope = classScopeFor(user, allClasses)
  if (scope !== null) {
    if (scope.length === 0) return []
    where.push(`r.class_id IN (${scope.map(() => '?').join(',')})`)
    params.push(...scope)
  }
  if (q.mine === '1') {
    where.push('r.recorder_user_id=?')
    params.push(user.id)
  }
  // 分析对象视角：
  // - target=class：只看班级记录（教师归属为空），用于班级维度展示
  // - target=teacher：只看教师记录（教师归属非空），用于正副班主任维度展示
  // 不传则两种都返回（兼容旧调用）。
  const target = q.target as string | undefined
  if (target === 'class') where.push('r.target_teacher_user_id IS NULL')
  else if (target === 'teacher') where.push('r.target_teacher_user_id IS NOT NULL')
  const target_teacher_user_id = q.target_teacher_user_id as string | undefined
  if (target_teacher_user_id) { where.push('r.target_teacher_user_id=?'); params.push(Number(target_teacher_user_id)) }
  const from = q.from as string | undefined
  const to = q.to as string | undefined
  const grade_id = q.grade_id as string | undefined
  const class_id = q.class_id as string | undefined
  const student_id = q.student_id as string | undefined
  const type = q.type as string | undefined
  // 按录入人角色过滤（如 recorder_role=student = 只看文明礼仪监督员录入的记录）；安卓端只读查询使用
  const recorder_role = q.recorder_role as string | undefined
  if (from) { where.push('date(r.created_at) >= date(?)'); params.push(from) }
  if (to) { where.push('date(r.created_at) <= date(?)'); params.push(to) }
  if (grade_id && grade_id !== 'all') { where.push('c.grade_id=?'); params.push(Number(grade_id)) }
  if (class_id) { where.push('r.class_id=?'); params.push(Number(class_id)) }
  if (student_id) { where.push('r.student_id=?'); params.push(Number(student_id)) }
  if (type) { where.push('r.type=?'); params.push(type) }
  if (recorder_role && recorder_role !== 'all') { where.push('u.role=?'); params.push(recorder_role) }

  // 分页：默认 500 条；前端「加载更多」可逐页取更早记录，防止历史记录无法撤销
  const rawLimit = Number(q.limit)
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 10000) : 500
  const rawOffset = Number(q.offset)
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0

  // 排序方式：
  // - 默认（不传 / sort=class）：按年级→班级升序，同班内按时间倒序（保持原有大量调用方与翻页口径不变）
  // - sort=time_asc：先按「日期」从远到近（旧→新）排序（只比日期、不比时分秒）；
  //   同一天内不看到录入时分秒，一律按年级（一年级→六年级）→班级升序；最后再用时分秒/ id 兜底保证稳定
  const sortMode = q.sort === 'time_asc' ? 'time_asc' : 'class'
  const orderBy = sortMode === 'time_asc'
    ? 'date(r.created_at) ASC, c.grade_id ASC, c.id ASC, r.created_at ASC, r.id ASC'
    : 'c.grade_id, c.id, r.created_at DESC, r.id DESC'

  const rows = await db.prepare(`
    SELECT r.*, c.name AS class_name,
           COALESCE(ri.name, r.custom_rule_name) AS rule_name, ri.category,
           u.name AS recorder_name, u.role AS recorder_role,
           t.name AS target_teacher_name, t.role AS target_teacher_role
    FROM records r
    JOIN classes c ON c.id=r.class_id
    LEFT JOIN rule_items ri ON ri.id=r.rule_item_id
    JOIN users u ON u.id=r.recorder_user_id
    LEFT JOIN users t ON t.id=r.target_teacher_user_id
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?`).all(...params, limit, offset)

  // 班主任 / 副班主任：查询扣分时看不到录入人（来源），避免暴露检查员身份。
  // 前端已隐藏该列，这里再兜底清空字段，防止接口直接返回录入人信息。
  const isHeadTeacher = user.role === 'head_teacher' || user.role === 'deputy_head_teacher'
  if (isHeadTeacher) {
    return rows.map((r: any) => ({ ...r, recorder_name: null, recorder_role: null }))
  }
  return rows
})
