import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const { name } = await readBody(event)
  if (!name) throw createError({ statusCode: 400, statusMessage: '名称必填' })
  try {
    const r = await (await getDb(event)).prepare('INSERT INTO grades(name) VALUES(?)').run(name.trim())
    return { id: Number(r.lastInsertRowid) }
  } catch {
    throw createError({ statusCode: 400, statusMessage: '年级已存在' })
  }
})
