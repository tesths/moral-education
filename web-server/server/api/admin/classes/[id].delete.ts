import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const db = await getDb(event)
  const s = (await db.prepare('SELECT COUNT(*) c FROM students WHERE class_id=?').get(id) as any).c
  const r = (await db.prepare('SELECT COUNT(*) c FROM records WHERE class_id=?').get(id) as any).c
  if (s > 0 || r > 0) throw createError({ statusCode: 400, statusMessage: '该班级下还有学生或记录，无法删除' })
  await db.prepare('DELETE FROM classes WHERE id=?').run(id)
  return { ok: true }
})
