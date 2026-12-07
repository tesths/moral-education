import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { parseScore, scoreError } from '~~/server/utils/score'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) throw createError({ statusCode: 400, statusMessage: '项目 ID 非法' })
  const b = await readBody(event)
  if (!b?.name || !String(b.name).trim()) throw createError({ statusCode: 400, statusMessage: '名称必填' })
  if (!['add', 'subtract'].includes(b?.type)) throw createError({ statusCode: 400, statusMessage: '类型非法' })
  const err = scoreError(b?.default_score, { required: true })
  if (err) throw createError({ statusCode: 400, statusMessage: err })
  const score = parseScore(b.default_score) as number

  const db = await getDb(event)
  const exists = await db.prepare('SELECT 1 FROM rule_items WHERE id=?').get(id)
  if (!exists) throw createError({ statusCode: 404, statusMessage: '项目不存在' })

  await db.prepare('UPDATE rule_items SET name=?, type=?, default_score=?, category=?, enabled=? WHERE id=?')
    .run(String(b.name).trim(), b.type, score, b.category ? String(b.category).trim() : null, b.enabled ? 1 : 0, id)
  return { ok: true }
})
