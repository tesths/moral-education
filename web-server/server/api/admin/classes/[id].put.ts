import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const b = await readBody(event)
  await (await getDb(event))
    .prepare('UPDATE classes SET name=?, grade_id=?, head_teacher_user_id=?, deputy_head_teacher_user_id=? WHERE id=?')
    .run(
      b.name,
      Number(b.grade_id),
      b.head_teacher_user_id ? Number(b.head_teacher_user_id) : null,
      b.deputy_head_teacher_user_id ? Number(b.deputy_head_teacher_user_id) : null,
      id,
    )
  return { ok: true }
})
