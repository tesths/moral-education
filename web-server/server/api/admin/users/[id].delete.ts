import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  const me = await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: '用户 ID 无效' })
  }

  const db = await getDb(event)
  const u = await db.prepare('SELECT id, account, name, role, active FROM users WHERE id=?').get(id) as any
  if (!u) throw createError({ statusCode: 404, statusMessage: '用户不存在' })

  // 1) 不能删除自己
  if (Number(me.id) === id) {
    throw createError({ statusCode: 400, statusMessage: '不能删除当前登录的账号' })
  }

  // 2) 不能删除最后一个启用的管理员
  const roles = await db.prepare(
    'SELECT role FROM user_roles WHERE user_id=? AND enabled=1'
  ).all(id) as any[]
  const isActiveAdmin = Number(u.active) === 1 && roles.some((r: any) => r.role === 'admin')
  if (isActiveAdmin) {
    const activeAdminCount = Number((await db.prepare(`
      SELECT COUNT(DISTINCT u.id) AS count
      FROM users u
      JOIN user_roles ur ON ur.user_id=u.id
      WHERE u.active=1 AND ur.enabled=1 AND ur.role='admin'`).get() as any)?.count ?? 0)
    if (activeAdminCount <= 1) {
      throw createError({ statusCode: 400, statusMessage: '不能删除最后一个启用的管理员' })
    }
  }

  // 3) 有评分录入记录时禁止删除（保护历史数据），引导改用停用
  const recCount = Number((await db.prepare(
    'SELECT COUNT(*) AS c FROM records WHERE recorder_user_id=?'
  ).get(id) as any)?.c ?? 0)
  if (recCount > 0) {
    throw createError({
      statusCode: 400,
      statusMessage: `该账号已有 ${recCount} 条评分录入记录，为保护历史数据不能删除，请改用「停用」`,
    })
  }

  // 4) 若该用户是某班级的班主任/副班主任，删除前解除关联，避免悬空引用
  const queries: Array<{ text: string; params: any[] }> = [
    { text: 'UPDATE classes SET head_teacher_user_id=NULL WHERE head_teacher_user_id=?', params: [id] },
    { text: 'UPDATE classes SET deputy_head_teacher_user_id=NULL WHERE deputy_head_teacher_user_id=?', params: [id] },
    // 5) 先删身份再删用户（两库 user_roles.user_id 均为外键，显式顺序确保无冲突）
    { text: 'DELETE FROM user_roles WHERE user_id=?', params: [id] },
    { text: 'DELETE FROM users WHERE id=?', params: [id] },
  ]
  await db.transaction(queries)

  return { ok: true, id, account: u.account, name: u.name }
})
