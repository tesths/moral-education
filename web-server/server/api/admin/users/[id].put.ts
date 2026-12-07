import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { hashPassword } from '~~/server/utils/password'
import { parseRoleScopeId, validateRoleAssignments } from '~~/server/utils/roleValidation'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const b = await readBody(event)
  const db = await getDb(event)
  const u = await db.prepare('SELECT * FROM users WHERE id=?').get(id) as any
  if (!u) throw createError({ statusCode: 404, statusMessage: '用户不存在' })

  let roles = b.roles !== undefined ? await validateRoleAssignments(db, b.roles) : null
  const roleFieldsChanged = b.role !== undefined || b.grade_id !== undefined || b.class_id !== undefined
  if (roles && b.role !== undefined && b.role !== roles.find((r) => r.is_primary)?.role) {
    throw createError({ statusCode: 400, statusMessage: '用户角色必须与主身份一致' })
  }
  if (roles) {
    const primary = roles.find((r) => r.is_primary)!
    if (b.grade_id !== undefined && parseRoleScopeId(b.grade_id, '年级') !== primary.grade_id) {
      throw createError({ statusCode: 400, statusMessage: '年级必须与主身份一致' })
    }
    if (b.class_id !== undefined && parseRoleScopeId(b.class_id, '班级') !== primary.class_id) {
      throw createError({ statusCode: 400, statusMessage: '班级必须与主身份一致' })
    }
  }
  if (!roles && roleFieldsChanged) {
    const existingRoles = await db.prepare(`
      SELECT role, grade_id, class_id, is_primary
      FROM user_roles
      WHERE user_id=? AND enabled=1
      ORDER BY is_primary DESC, id ASC`).all(id) as any[]
    const primaryIndex = existingRoles.findIndex((r) => Number(r.is_primary) === 1)
    if (primaryIndex < 0) {
      throw createError({ statusCode: 400, statusMessage: '请先为该账号配置有效主身份' })
    }
    const edited = existingRoles.map((r, index) => ({
      role: index === primaryIndex && b.role !== undefined ? b.role : r.role,
      grade_id: index === primaryIndex && b.grade_id !== undefined ? parseRoleScopeId(b.grade_id, '年级') : r.grade_id,
      class_id: index === primaryIndex && b.class_id !== undefined ? parseRoleScopeId(b.class_id, '班级') : r.class_id,
      is_primary: index === primaryIndex,
    }))
    roles = await validateRoleAssignments(db, edited)
  }

  const primary = roles?.find((r) => r.is_primary) ?? null
  const grade_id = primary ? primary.grade_id : u.grade_id
  const class_id = primary ? primary.class_id : u.class_id
  const nextRole = primary ? primary.role : u.role
  const nextActive = b.active === undefined ? Number(u.active) === 1 : !!b.active
  const currentRoles = await db.prepare(`
    SELECT role FROM user_roles WHERE user_id=? AND enabled=1`).all(id) as any[]
  const wasAdmin = Number(u.active) === 1 && currentRoles.some((r: any) => r.role === 'admin')
  const remainsAdmin = nextActive && (roles ? roles.some((r) => r.role === 'admin') : wasAdmin)
  if (wasAdmin && !remainsAdmin) {
    const activeAdminCount = Number((await db.prepare(`
      SELECT COUNT(DISTINCT u.id) AS count
      FROM users u
      JOIN user_roles ur ON ur.user_id=u.id
      WHERE u.active=1 AND ur.enabled=1 AND ur.role='admin'`).get() as any)?.count ?? 0)
    if (activeAdminCount <= 1) {
      throw createError({ statusCode: 400, statusMessage: '不能停用或移除最后一个启用的管理员' })
    }
  }

  const queries: Array<{ text: string; params: any[] }> = [{
    text: 'UPDATE users SET name=?, role=?, grade_id=?, class_id=?, active=? WHERE id=?',
    params: [
      b.name ?? u.name,
      nextRole,
      grade_id,
      class_id,
      nextActive ? 1 : 0,
      id,
    ],
  }]
  if (b.password) {
    const passwordHash = await hashPassword(b.password)
    queries.push({
      text: 'UPDATE users SET password_hash=? WHERE id=?',
      params: [passwordHash, id],
    })
  }
  if (roles) {
    // 整体替换：先删后插，与用户表更新在同一事务
    queries.push({ text: 'DELETE FROM user_roles WHERE user_id=?', params: [id] })
    for (const r of roles) {
      queries.push({
        text: 'INSERT INTO user_roles(user_id,role,grade_id,class_id,is_primary) VALUES(?,?,?,?,?)',
        params: [id, r.role, r.grade_id, r.class_id, r.is_primary ? 1 : 0],
      })
    }
  }
  await db.transaction(queries)
  return { ok: true }
})
