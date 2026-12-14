import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { normalizeRecordDateKeepingTime } from '~~/server/utils/recordDate'

/**
 * 管理员修改某条记录的「日期」（用于纠正文具监督员填写错误的日期）。
 * - 仅 admin 可调用；保留原时分秒，只替换日期，保证同日排序不乱。
 * - 若该记录是由班级记录派生出的教师记录（source_record_id 非空），
 *   或本身是班级记录且带派生教师记录，则连同其「同源」记录（班级记录 + 正/副班教师记录）
 *   一并改为同一日期，保证统计口径一致、不出现跨日期拆分的分数。
 */
export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: '记录 ID 非法' })
  }

  const body = await readBody(event)
  const db = await getDb(event)

  const record = await db.prepare(
    'SELECT id, created_at, status, source_record_id FROM records WHERE id=?',
  ).get(id) as any
  if (!record) throw createError({ statusCode: 404, statusMessage: '记录不存在' })
  if (record.status !== 'active') throw createError({ statusCode: 400, statusMessage: '记录已作废，无法修改日期' })

  const nextCreatedAt = normalizeRecordDateKeepingTime(body?.date, record.created_at)
  if (!nextCreatedAt) {
    throw createError({ statusCode: 400, statusMessage: '日期非法或晚于今天' })
  }

  // 同源记录：班级记录 root + 其派生的教师记录（source_record_id = root）
  const rootId = record.source_record_id ?? record.id
  const update = db.prepare(
    "UPDATE records SET created_at=? WHERE status='active' AND (id=? OR source_record_id=?)",
  )
  const result = await update.run(nextCreatedAt, rootId, rootId)

  return { ok: true, updated: Number(result.changes ?? 0), date: nextCreatedAt }
})
