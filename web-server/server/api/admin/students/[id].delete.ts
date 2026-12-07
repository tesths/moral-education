import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const db = await getDb(event)
  const r = (await db.prepare('SELECT COUNT(*) c FROM records WHERE student_id=?').get(id) as any).c
  if (r > 0) throw createError({ statusCode: 400, statusMessage: '该学生已有记录，无法删除' })
  await db.prepare('DELETE FROM students WHERE id=?').run(id)
  return { ok: true }
})
