import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { classScopeFor } from '~~/server/utils/access'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const db = await getDb(event)
  const classes = await db.prepare('SELECT id, grade_id FROM classes').all() as any[]
  const scope = classScopeFor(user, classes)
  if (scope !== null && scope.length === 0) return []
  const where = scope === null ? '' : `WHERE c.id IN (${scope.map(() => '?').join(',')})`
  return await db.prepare(`
    SELECT c.id, c.name, c.grade_id, g.name AS grade_name,
           c.head_teacher_user_id, c.deputy_head_teacher_user_id,
           u.name AS head_teacher_name,
           d.name AS deputy_head_teacher_name
    FROM classes c JOIN grades g ON g.id=c.grade_id
    LEFT JOIN users u ON u.id=c.head_teacher_user_id
    LEFT JOIN users d ON d.id=c.deputy_head_teacher_user_id
    ${where}
    ORDER BY g.id, c.id`).all(...(scope ?? []))
})
