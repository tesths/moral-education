import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { classScopeFor } from '~~/server/utils/access'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const db = await getDb(event)
  const classes = await db.prepare('SELECT id, grade_id FROM classes').all() as any[]
  const scope = classScopeFor(user, classes)
  if (scope === null) return await db.prepare('SELECT * FROM grades ORDER BY id').all()
  if (scope.length === 0) return []
  const visibleGrades = [...new Set(classes
    .filter((c: any) => scope.includes(Number(c.id)))
    .map((c: any) => Number(c.grade_id)))]
  return await db.prepare(`
    SELECT * FROM grades
    WHERE id IN (${visibleGrades.map(() => '?').join(',')})
    ORDER BY id`).all(...visibleGrades)
})
