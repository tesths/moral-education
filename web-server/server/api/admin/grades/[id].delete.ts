import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const db = await getDb(event)
  const c = (await db.prepare('SELECT COUNT(*) c FROM classes WHERE grade_id=?').get(id) as any).c
  if (c > 0) throw createError({ statusCode: 400, statusMessage: '该年级下还有班级，无法删除' })
  await db.prepare('DELETE FROM grades WHERE id=?').run(id)
  return { ok: true }
})
