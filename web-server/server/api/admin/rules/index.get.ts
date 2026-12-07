import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const q = getQuery(event)
  let sql = 'SELECT * FROM rule_items'
  if (q.enabled === '1') sql += ' WHERE enabled=1'
  sql += ' ORDER BY type, category, id'
  return await (await getDb(event)).prepare(sql).all()
})
