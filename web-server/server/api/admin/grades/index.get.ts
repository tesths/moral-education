import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  return await (await getDb(event)).prepare('SELECT * FROM grades ORDER BY id').all()
})
