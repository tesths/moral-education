import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const db = await getDb(event)
  // grade 与 class 查询互不依赖，并行执行减少 Neon HTTP 串行往返
  const [grade, cls] = await Promise.all([
    user.grade_id ? db.prepare('SELECT id,name FROM grades WHERE id=?').get(user.grade_id) as Promise<any> : Promise.resolve(undefined),
    user.class_id ? db.prepare('SELECT id,name FROM classes WHERE id=?').get(user.class_id) as Promise<any> : Promise.resolve(undefined),
  ])
  const extra: any = {}
  if (grade) extra.grade = grade
  if (cls) extra.class = cls
  return { user, roles: user.allRoles, ...extra }
})
