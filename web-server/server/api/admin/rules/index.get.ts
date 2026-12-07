import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const q = getQuery(event)
  let sql = 'SELECT id,name,type,default_score,category,enabled FROM rule_items'
  if (user.role !== 'admin' || q.enabled === '1') sql += ' WHERE enabled=1'
  sql += ' ORDER BY type, category, id'
  return await (await getDb(event)).prepare(sql).all()
})
