import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const b = await readBody(event)
  if (!b?.student_no || !b?.name || !b?.class_id) throw createError({ statusCode: 400, statusMessage: '学号、姓名、班级必填' })
  try {
    const r = await (await getDb(event)).prepare('INSERT INTO students(student_no,name,class_id) VALUES(?,?,?)')
      .run(String(b.student_no).trim(), b.name.trim(), Number(b.class_id))
    return { id: Number(r.lastInsertRowid) }
  } catch {
    throw createError({ statusCode: 400, statusMessage: '学号已存在' })
  }
})
