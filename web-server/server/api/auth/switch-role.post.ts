import { getDb } from '~~/server/utils/db'
import { requireUser, loadUserRoles } from '~~/server/utils/session'
import { signToken } from '~~/server/utils/jwt'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)
  const raw = body?.roleId
  const roleId = typeof raw === 'number'
    ? raw
    : (typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN)
  if (!Number.isInteger(roleId) || roleId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'roleId 无效' })
  }

  const db = await getDb(event)
  // loadUserRoles 只取 enabled=1：不属于本人或已禁用的身份都按无权处理（403）
  const roles = await loadUserRoles(db, user.id)
  const target = roles.find((r) => r.id === roleId)
  if (!target) throw createError({ statusCode: 403, statusMessage: '无权使用该身份' })

  // 主身份为监督员（学生端账号）时，禁止切换到非学生身份，避免学生越权到教师功能。
  const primary = roles.find((r) => r.is_primary) || roles[0]
  if (primary?.role === 'student' && target.role !== 'student') {
    throw createError({ statusCode: 403, statusMessage: '监督员账号不能切换到管理身份' })
  }

  const cfg = useRuntimeConfig(event)
  const token = await signToken(
    { id: user.id, account: user.account, role: target.role, name: user.name, roleId: target.id },
    cfg.jwtSecret as string,
  )
  return {
    token,
    user: {
      id: user.id,
      account: user.account,
      name: user.name,
      role: target.role,
      grade_id: target.grade_id,
      class_id: target.class_id,
      roleId: target.id,
      allRoles: roles,
    },
    roles,
    currentRoleId: target.id,
  }
})
