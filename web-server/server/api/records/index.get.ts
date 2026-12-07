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
  const from = q.from as string | undefined
  const to = q.to as string | undefined
  const grade_id = q.grade_id as string | undefined
  const class_id = q.class_id as string | undefined
  const student_id = q.student_id as string | undefined
  const type = q.type as string | undefined
  if (from) { where.push('date(r.created_at) >= date(?)'); params.push(from) }
  if (to) { where.push('date(r.created_at) <= date(?)'); params.push(to) }
  if (grade_id && grade_id !== 'all') { where.push('c.grade_id=?'); params.push(Number(grade_id)) }
  if (class_id) { where.push('r.class_id=?'); params.push(Number(class_id)) }
  if (student_id) { where.push('r.student_id=?'); params.push(Number(student_id)) }
  if (type) { where.push('r.type=?'); params.push(type) }

  // 分页：默认 500 条；前端「加载更多」可逐页取更早记录，防止历史记录无法撤销
  const rawLimit = Number(q.limit)
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 10000) : 500
  const rawOffset = Number(q.offset)
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0

  return await db.prepare(`
    SELECT r.*, c.name AS class_name,
           COALESCE(ri.name, r.custom_rule_name) AS rule_name, ri.category,
           u.name AS recorder_name, u.role AS recorder_role
    FROM records r
    JOIN classes c ON c.id=r.class_id
    LEFT JOIN rule_items ri ON ri.id=r.rule_item_id
    JOIN users u ON u.id=r.recorder_user_id
    WHERE ${where.join(' AND ')}
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT ? OFFSET ?`).all(...params, limit, offset)
})
