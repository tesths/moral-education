import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { parseScore, scoreError } from '~~/server/utils/score'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const b = await readBody(event)
  if (!b?.name || !['add', 'subtract'].includes(b?.type)) throw createError({ statusCode: 400, statusMessage: '名称和类型必填' })
  // 默认分值未传时取 1；传入则必须是合法四档
  const hasScore = b?.default_score !== undefined && b?.default_score !== null && b?.default_score !== ''
  const err = hasScore ? scoreError(b.default_score, { required: true }) : null
  if (err) throw createError({ statusCode: 400, statusMessage: err })
  const defaultScore = hasScore ? (parseScore(b.default_score) as number) : 1
  const r = await (await getDb(event))
    .prepare('INSERT INTO rule_items(name,type,default_score,category,enabled) VALUES(?,?,?,?,?)')
    .run(String(b.name).trim(), b.type, defaultScore, b.category || null, b.enabled === false ? 0 : 1)
  return { id: Number(r.lastInsertRowid) }
})
