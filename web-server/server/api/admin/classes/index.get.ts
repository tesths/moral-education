import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  return await (await getDb(event)).prepare(`
    SELECT c.*, g.name AS grade_name,
           u.name AS head_teacher_name,
           d.name AS deputy_head_teacher_name
    FROM classes c JOIN grades g ON g.id=c.grade_id
    LEFT JOIN users u ON u.id=c.head_teacher_user_id
    LEFT JOIN users d ON d.id=c.deputy_head_teacher_user_id
    ORDER BY g.id, c.id`).all()
})
