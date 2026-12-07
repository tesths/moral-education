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
  if (!roles.some((r) => r.is_primary)) roles[0].is_primary = true
  return roles
}

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const id = Number(getRouterParam(event, 'id'))
  const b = await readBody(event)
  const db = await getDb(event)
  const u = await db.prepare('SELECT * FROM users WHERE id=?').get(id) as any
  if (!u) throw createError({ statusCode: 404, statusMessage: '用户不存在' })
  if (b.role !== undefined && !ROLES.includes(b.role)) {
    throw createError({ statusCode: 400, statusMessage: '角色非法' })
  }

  // roles 存在时先做整体校验，保证「至少一条身份」且写入失败时整批回滚
  const roles = b.roles !== undefined ? await validateRoles(db, b.roles) : null
  const primary = roles ? (roles.find((r) => r.is_primary) || roles[0]) : null
  const grade_id = b.grade_id !== undefined
    ? (b.grade_id ? Number(b.grade_id) : null)
    : (primary ? primary.grade_id : u.grade_id)
  const class_id = b.class_id !== undefined
    ? (b.class_id ? Number(b.class_id) : null)
    : (primary ? primary.class_id : u.class_id)
  const queries: Array<{ text: string; params: any[] }> = [{
    text: 'UPDATE users SET name=?, role=?, grade_id=?, class_id=?, active=? WHERE id=?',
    params: [
      b.name ?? u.name,
      b.role ?? (primary ? primary.role : u.role),
      grade_id,
      class_id,
      b.active === undefined ? u.active : (b.active ? 1 : 0),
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
