import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const b = await readBody(event)
  try {
    await (await getDb(event)).prepare('UPDATE students SET student_no=?, name=?, class_id=? WHERE id=?')
      .run(String(b.student_no).trim(), b.name.trim(), Number(b.class_id), id)
    return { ok: true }
  } catch {
    throw createError({ statusCode: 400, statusMessage: '学号已存在' })
  }
})
