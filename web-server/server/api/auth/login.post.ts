import { getDb } from '~~/server/utils/db'
import { verifyPassword, hashPassword, needsRehash } from '~~/server/utils/password'
import { signToken } from '~~/server/utils/jwt'
import { loadUserRoles, pickCurrentRole } from '~~/server/utils/session'
import type { Role } from '~~/server/utils/access'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const account = (body?.account || '').toString().trim()
  const password = (body?.password || '').toString()
  // 登录入口：'student'=学生端入口（仅允许文明礼仪监督员）; 'teacher'/空=教师端（允许除 student 外的角色）
  const portal = (body?.portal || '').toString().trim()
  if (!account || !password) {
    throw createError({ statusCode: 400, statusMessage: '请输入账号和密码' })
  }
  const db = await getDb(event)
  const user = await db.prepare('SELECT * FROM users WHERE account=?').get(account) as any
  if (!user) throw createError({ statusCode: 401, statusMessage: '账号或密码错误' })
  if (!user.active) throw createError({ statusCode: 403, statusMessage: '账号已停用' })
  if (!(await verifyPassword(password, user.password_hash))) {
    throw createError({ statusCode: 401, statusMessage: '账号或密码错误' })
  }
  // 历史 bcrypt 哈希：登录成功后透明升级为 PBKDF2（此后走 Web Crypto 快路径，避免 CPU 超限 503）
  if (needsRehash(user.password_hash)) {
    try {
      const newHash = await hashPassword(password)
      await db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(newHash, user.id)
    } catch { /* 升级失败不影响本次登录 */ }
  }

  const roles = await loadUserRoles(db, Number(user.id))
  if (roles.length === 0) {
    throw createError({ statusCode: 403, statusMessage: '账号没有启用的身份，请联系管理员' })
  }
  if (roles.filter((r) => r.is_primary).length !== 1) {
    throw createError({ statusCode: 403, statusMessage: '账号身份配置异常，请联系管理员' })
  }
  const current = pickCurrentRole(roles, null, {
    role: user.role as Role,
    grade_id: user.grade_id ?? null,
    class_id: user.class_id ?? null,
  })

  // 入口角色白名单：仅当明确从「学生端入口」登录（portal=student）时校验——
  // 该入口只允许 student 登录，其它账号一律拒绝且不签发 token。
  // 不传 portal（教师端 / 旧客户端 / API 直连）时保持原有行为（允许任意角色），保证向后兼容。
  if (portal === 'student' && current.role !== 'student') {
    throw createError({ statusCode: 403, statusMessage: '本入口仅限文明礼仪监督员账号登录' })
  }
  if (portal === 'teacher' && current.role === 'student') {
    throw createError({ statusCode: 403, statusMessage: '监督员请使用「德育监督」Android 客户端登录' })
  }

  const cfg = useRuntimeConfig(event)
  const token = await signToken(
    { id: user.id, account: user.account, role: current.role, name: user.name, roleId: current.roleId },
    cfg.jwtSecret as string,
  )
  return {
    token,
    user: {
      id: user.id,
      account: user.account,
      name: user.name,
      role: current.role,
      grade_id: current.grade_id,
      class_id: current.class_id,
      roleId: current.roleId,
      allRoles: roles,
    },
    roles,
    currentRoleId: current.roleId,
  }
})
