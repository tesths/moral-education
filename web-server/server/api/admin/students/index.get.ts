import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const q = getQuery(event)
  const db = await getDb(event)
  let sql = 'SELECT s.*, c.name AS class_name FROM students s JOIN classes c ON c.id=s.class_id'
  const params: any[] = []
  if (q.class_id) { sql += ' WHERE s.class_id=?'; params.push(Number(q.class_id)) }
  sql += ' ORDER BY s.class_id, s.student_no'
  return await db.prepare(sql).all(...params)
})
