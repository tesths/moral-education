import { requireRole } from '~~/server/utils/session'
import { getDb, type DbAdapter } from '~~/server/utils/db'
import { hashPassword } from '~~/server/utils/password'
import { parseRoleScopeId, validateRoleAssignments } from '~~/server/utils/roleValidation'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const b = await readBody(event)
  if (!String(b?.account ?? '').trim() || !String(b?.name ?? '').trim() || !String(b?.password ?? '').trim() || (b.roles === undefined && !b.role)) {
    throw createError({ statusCode: 400, statusMessage: '账号、姓名、角色、密码必填' })
  }
  const db = await getDb(event)
  const account = String(b.account).trim()
  const roles = await validateRoleAssignments(db, b.roles ?? [{
    role: b.role,
    grade_id: parseRoleScopeId(b.grade_id, '年级'),
    class_id: parseRoleScopeId(b.class_id, '班级'),
    is_primary: true,
  }])

  // 用户表与身份表在同一事务中写入；身份通过账号子查询取新用户 id，兼容 SQLite/Postgres
  const primary = roles.find((r) => r.is_primary)!
  if (b.role !== undefined && b.role !== primary.role) {
    throw createError({ statusCode: 400, statusMessage: '用户角色必须与主身份一致' })
  }
  const passwordHash = await hashPassword(String(b.password))
  const queries = [
    {
      text: 'INSERT INTO users(account,password_hash,name,role,grade_id,class_id) VALUES(?,?,?,?,?,?)',
      params: [account, passwordHash, String(b.name).trim(), primary.role, primary.grade_id, primary.class_id],
    },
    ...roles.map((r) => ({
      text: 'INSERT INTO user_roles(user_id,role,grade_id,class_id,is_primary) VALUES((SELECT id FROM users WHERE account=?),?,?,?,?)',
      params: [account, r.role, r.grade_id, r.class_id, r.is_primary ? 1 : 0],
    })),
  ]
  try {
    const results = await db.transaction(queries)
    return { id: Number(results[0]?.lastInsertRowid) }
  } catch {
    throw createError({ statusCode: 400, statusMessage: '账号已存在' })
  }
})
