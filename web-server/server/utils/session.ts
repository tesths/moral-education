import type { H3Event } from 'h3'
import { getDb, type DbAdapter } from './db'
import { verifyToken } from './jwt'
import type { Role } from './access'

/** 用户身份（user_roles 一条记录 + 年级/班级名） */
export interface RoleInfo {
  id: number
  role: Role
  grade_id: number | null
  class_id: number | null
  grade_name: string | null
  class_name: string | null
  is_primary: boolean
}

/** 当前登录用户（role/grade_id/class_id 一律为当前身份） */
export interface AuthUser {
  id: number
  account: string
  name: string
  role: Role
  grade_id: number | null
  class_id: number | null
  roleId: number | null
  allRoles: RoleInfo[]
}

/** 取用户全部启用身份，LEFT JOIN 年级/班级取名称，按 user_roles.id 升序 */
export async function loadUserRoles(db: DbAdapter, userId: number): Promise<RoleInfo[]> {
  const rows = await db.prepare(`
    SELECT ur.id, ur.role, ur.grade_id, ur.class_id, ur.is_primary,
           g.name AS grade_name, c.name AS class_name
    FROM user_roles ur
    LEFT JOIN grades g ON g.id = ur.grade_id
    LEFT JOIN classes c ON c.id = ur.class_id
    WHERE ur.user_id = ? AND ur.enabled = 1
    ORDER BY ur.id ASC
  `).all(userId) as any[]
  return (rows || []).map((r: any) => ({
    id: Number(r.id),
    role: r.role as Role,
    grade_id: r.grade_id == null ? null : Number(r.grade_id),
    class_id: r.class_id == null ? null : Number(r.class_id),
    grade_name: r.grade_name ?? null,
    class_name: r.class_name ?? null,
    is_primary: Number(r.is_primary) === 1,
  }))
}

/**
 * 选择当前身份：payload.roleId 命中 → is_primary=1 → 第一条。
 * 旧 token 无 roleId 时自动走主身份，保证向后兼容。
 * user_roles 为空时用 users 表字段构造虚拟身份（roleId=null，不在 allRoles 中）。
 */
export function pickCurrentRole(
  roles: RoleInfo[],
  roleId: number | null | undefined,
  fallback: { role: Role; grade_id: number | null; class_id: number | null },
): { role: Role; grade_id: number | null; class_id: number | null; roleId: number | null } {
  const wanted = roleId == null ? null : Number(roleId)
  const current = (wanted != null && roles.find((r) => r.id === wanted))
    || roles.find((r) => r.is_primary)
    || roles[0]
  if (!current) {
    return {
      role: fallback.role,
      grade_id: fallback.grade_id ?? null,
      class_id: fallback.class_id ?? null,
      roleId: null,
    }
  }
  return {
    role: current.role,
    grade_id: current.grade_id,
    class_id: current.class_id,
    roleId: current.id,
  }
}

/** 从 Authorization 头解析当前用户，失败抛 401 */
export async function requireUser(event: H3Event): Promise<AuthUser> {
  const cfg = useRuntimeConfig(event)
  const secret = cfg.jwtSecret as string
  const h = getHeader(event, 'authorization') || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!token) throw createError({ statusCode: 401, statusMessage: '未登录' })
  let payload: any
  try {
    payload = await verifyToken(token, secret)
  } catch {
    throw createError({ statusCode: 401, statusMessage: '登录已过期，请重新登录' })
  }
  const db = await getDb(event)
  // 合并 users + user_roles 为一次 JOIN 查询（每次鉴权少 1 次跨洋 DB 往返）。
  // 无身份行的用户（旧数据）LEFT JOIN 后 user_id 为 null，按下文用 users 字段构造虚拟身份。
  const rows = await db.prepare(`
    SELECT u.id, u.account, u.name, u.role, u.grade_id, u.class_id, u.active,
           ur.id AS role_id, ur.role AS ur_role, ur.grade_id AS ur_grade_id,
           ur.class_id AS ur_class_id, ur.is_primary, ur.enabled AS ur_enabled,
           g.name AS grade_name, c.name AS class_name
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.enabled = 1
    LEFT JOIN grades g ON g.id = ur.grade_id
    LEFT JOIN classes c ON c.id = ur.class_id
    WHERE u.id = ?
    ORDER BY ur.id ASC`).all(payload.id) as any[]
  const user = rows[0]
  if (!user || !user.active) throw createError({ statusCode: 401, statusMessage: '账号不存在或已停用' })

  const roles: RoleInfo[] = rows
    .filter((r: any) => r.role_id != null)
    .map((r: any) => ({
      id: Number(r.role_id),
      role: r.ur_role as Role,
      grade_id: r.ur_grade_id == null ? null : Number(r.ur_grade_id),
      class_id: r.ur_class_id == null ? null : Number(r.ur_class_id),
      grade_name: r.grade_name ?? null,
      class_name: r.class_name ?? null,
      is_primary: Number(r.is_primary) === 1,
    }))
  if (roles.length === 0) {
    throw createError({ statusCode: 403, statusMessage: '账号没有启用的身份，请联系管理员' })
  }
  if (roles.filter((r) => r.is_primary).length !== 1) {
    throw createError({ statusCode: 403, statusMessage: '账号身份配置异常，请联系管理员' })
  }
  if (payload.roleId != null && !roles.some((r) => r.id === Number(payload.roleId))) {
    throw createError({ statusCode: 401, statusMessage: '当前身份已停用，请重新登录' })
  }
  const current = pickCurrentRole(roles, payload.roleId, {
    role: user.role as Role,
    grade_id: user.grade_id ?? null,
    class_id: user.class_id ?? null,
  })
  return {
    id: Number(user.id),
    account: user.account,
    name: user.name,
    role: current.role,
    grade_id: current.grade_id,
    class_id: current.class_id,
    roleId: current.roleId,
    allRoles: roles,
  }
}

/** 要求当前用户属于指定角色，否则 403 */
export async function requireRole(event: H3Event, ...roles: Role[]): Promise<AuthUser> {
  const user = await requireUser(event)
  if (!roles.includes(user.role)) throw createError({ statusCode: 403, statusMessage: '无权限' })
  return user
}
