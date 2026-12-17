import { requireUser } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { canVoidRecord, isSupervisorManager } from '~~/server/utils/access'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  // 文明礼仪监督员管理员为只读角色：不能撤销任何记录（包括碰巧同一 user id 的记录）
  if (isSupervisorManager(user)) {
    throw createError({ statusCode: 403, statusMessage: '无权限：只读账号不能撤销记录' })
  }
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: '记录 ID 非法' })
  }

  const db = await getDb(event)
  const record = await db.prepare('SELECT id, recorder_user_id, status FROM records WHERE id=?').get(id) as any
  if (!record) throw createError({ statusCode: 404, statusMessage: '记录不存在' })

  // admin 可作废任意记录；其他角色只能撤销本人提交的记录
  if (!canVoidRecord(user) && record.recorder_user_id !== user.id) {
    throw createError({ statusCode: 403, statusMessage: '无权限撤销该记录' })
  }

  // 已作废的记录重复撤销按幂等成功处理
  if (record.status !== 'void') {
    await db.prepare("UPDATE records SET status='void' WHERE id=? AND status='active'").run(id)
    // 连带作废该班级记录派生的教师记录（正/副班归属），避免教师名下分数残留
    await db.prepare("UPDATE records SET status='void' WHERE source_record_id=? AND status='active'").run(id)
  }
  return { ok: true }
})
