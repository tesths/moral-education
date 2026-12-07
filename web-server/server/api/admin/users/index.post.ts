import { requireRole } from '~~/server/utils/session'
import { getDb, type DbAdapter } from '~~/server/utils/db'
import { hashPassword } from '~~/server/utils/password'
import { ROLES } from '~~/server/utils/access'

interface RoleInput {
  role: string
  grade_id: number | null
  class_id: number | null
  is_primary: boolean
}

function parseId(v: any, label: string): number | null {
  if (v === undefined || v === null || v === '' || v === 'none') return null
  const n = Number(v)
  if (!Number.isInteger(n) || n <= 0) throw createError({ statusCode: 400, statusMessage: `${label}非法` })
  return n
}

/** 校验前端提交的多身份数据，并确认年级/班级存在 */
async function validateRoles(db: DbAdapter, raw: any[]): Promise<RoleInput[]> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '至少保留一条身份' })
  }
  const roles = await Promise.all(raw.map(async (r) => {
    if (!r || !ROLES.includes(r.role)) {
      throw createError({ statusCode: 400, statusMessage: '角色非法' })
    }
    const grade_id = parseId(r.grade_id, '年级')
    const class_id = parseId(r.class_id, '班级')
    if (grade_id && !(await db.prepare('SELECT 1 FROM grades WHERE id=?').get(grade_id))) {
      throw createError({ statusCode: 400, statusMessage: '年级不存在' })
    }
    if (class_id) {
      const cls = await db.prepare('SELECT id, grade_id FROM classes WHERE id=?').get(class_id) as any
      if (!cls) throw createError({ statusCode: 400, statusMessage: '班级不存在' })
      if (grade_id && Number(cls.grade_id) !== grade_id) {
        throw createError({ statusCode: 400, statusMessage: '班级与年级不匹配' })
      }
    }
    return { role: r.role, grade_id, class_id, is_primary: !!r.is_primary }
  }))
  // 至少有一个主身份，供旧 token/默认身份解析使用
  if (!roles.some((r) => r.is_primary)) roles[0].is_primary = true
  return roles
}

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const b = await readBody(event)
  if (!b?.account || !b?.name || !b?.password || (b.roles === undefined && !b.role)) {
    throw createError({ statusCode: 400, statusMessage: '账号、姓名、角色、密码必填' })
  }
  if (b.role !== undefined && !ROLES.includes(b.role)) {
    throw createError({ statusCode: 400, statusMessage: '角色非法' })
  }
  const db = await getDb(event)
  const account = String(b.account).trim()
  const roles = b.roles !== undefined
    ? await validateRoles(db, b.roles)
    : [{
        role: b.role,
        grade_id: parseId(b.grade_id, '年级'),
        class_id: parseId(b.class_id, '班级'),
        is_primary: true,
      }]

  // 用户表与身份表在同一事务中写入；身份通过账号子查询取新用户 id，兼容 SQLite/Postgres
  const primary = roles.find((r) => r.is_primary) || roles[0]
  const passwordHash = await hashPassword(b.password)
  const queries = [
    {
      text: 'INSERT INTO users(account,password_hash,name,role,grade_id,class_id) VALUES(?,?,?,?,?,?)',
      params: [account, passwordHash, String(b.name).trim(), b.role || primary.role, primary.grade_id, primary.class_id],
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
