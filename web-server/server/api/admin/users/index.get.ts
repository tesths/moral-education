import { requireRole } from '~~/server/utils/session'
import type { RoleInfo } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const db = await getDb(event)
  const users = await db.prepare(`
    SELECT u.id,u.account,u.name,u.role,u.grade_id,u.class_id,u.active,u.created_at,
           g.name AS grade_name, c.name AS class_name
    FROM users u LEFT JOIN grades g ON g.id=u.grade_id LEFT JOIN classes c ON c.id=u.class_id
    ORDER BY u.role, u.id`).all() as any[]
  if (!users.length) return []

  // 按用户聚合全部身份，主身份优先；LEFT JOIN 补出年级/班级名称
  const roleRows = await db.prepare(`
    SELECT ur.id, ur.user_id, ur.role, ur.grade_id, ur.class_id, ur.is_primary,
           g.name AS grade_name, c.name AS class_name
    FROM user_roles ur
    LEFT JOIN grades g ON g.id=ur.grade_id
    LEFT JOIN classes c ON c.id=ur.class_id
    ORDER BY ur.user_id, ur.is_primary DESC, ur.id ASC`).all() as any[]

  const rolesByUser = new Map<number, RoleInfo[]>()
  for (const r of roleRows) {
    const list = rolesByUser.get(r.user_id) || []
    list.push({
      id: Number(r.id),
      role: r.role,
      grade_id: r.grade_id == null ? null : Number(r.grade_id),
      class_id: r.class_id == null ? null : Number(r.class_id),
      grade_name: r.grade_name ?? null,
      class_name: r.class_name ?? null,
      is_primary: Number(r.is_primary) === 1,
    })
    rolesByUser.set(r.user_id, list)
  }

  return users.map((u) => ({ ...u, roles: rolesByUser.get(Number(u.id)) || [] }))
})
