import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const b = await readBody(event)
  if (!b?.name || !b?.grade_id) throw createError({ statusCode: 400, statusMessage: '班级名称和年级必填' })
  const r = await (await getDb(event))
    .prepare('INSERT INTO classes(name,grade_id,head_teacher_user_id,deputy_head_teacher_user_id) VALUES(?,?,?,?)')
    .run(
      b.name.trim(),
      Number(b.grade_id),
      b.head_teacher_user_id ? Number(b.head_teacher_user_id) : null,
      b.deputy_head_teacher_user_id ? Number(b.deputy_head_teacher_user_id) : null,
    )
  return { id: Number(r.lastInsertRowid) }
})
