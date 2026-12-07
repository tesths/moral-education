import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) throw createError({ statusCode: 400, statusMessage: '项目 ID 非法' })

  const db = await getDb(event)
  const rule = await db.prepare('SELECT name FROM rule_items WHERE id=?').get(id) as any
  if (!rule) throw createError({ statusCode: 404, statusMessage: '项目不存在' })

  // 已有记录可能引用该项目：先解除外键引用，并把项目名落到 custom_rule_name 保留历史记录的项目名
  await db.transaction([
    {
      text: 'UPDATE records SET rule_item_id = NULL, custom_rule_name = COALESCE(custom_rule_name, ?) WHERE rule_item_id = ?',
      params: [rule.name, id],
    },
    {
      text: 'DELETE FROM rule_items WHERE id=?',
      params: [id],
    },
  ])
  return { ok: true }
})
