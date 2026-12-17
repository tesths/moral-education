import { requireRole } from '~~/server/utils/session'
import { getDb, type DbAdapter } from '~~/server/utils/db'
import { hashPassword } from '~~/server/utils/password'
import { ROLES, type Role } from '~~/server/utils/access'
import { validateRoleAssignments } from '~~/server/utils/roleValidation'

/** 中文角色标签 → 英文 key，英文 key 原样接受 */
const ROLE_ALIASES: Record<string, Role> = {
  班主任: 'head_teacher',
  副班主任: 'deputy_head_teacher',
  德育主任: 'moral_director',
  年级主任: 'grade_director',
  校长: 'principal',
  超级管理员: 'admin',
  文明礼仪监督员: 'student',
  文明礼仪监督员管理员: 'supervisor_manager',
}

function text(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

function normalizeRole(v: unknown): Role | null {
  const raw = text(v)
  if (!raw) return null
  return ROLE_ALIASES[raw] || (ROLES.includes(raw as Role) ? (raw as Role) : null)
}

interface Identity {
  role: Role
  grade_id: number | null
  class_id: number | null
  is_primary: boolean
}

interface ImportError {
  row: number
  message: string
}

/**
 * POST /api/admin/import/users
 * 账号/姓名必填，至少一条合法身份；年级/班级按名称解析，班级必须属于所选年级。
 * 账号已存在时更新姓名并整体替换身份列表；密码仅在显式提供时更新。
 * 每行单独走一次事务，非法行只记 errors，合法行照常入库。
 */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin')
  const body = await readBody(event)
  if (!body || !Array.isArray(body.rows)) {
    throw createError({ statusCode: 400, statusMessage: 'rows 必须是数组' })
  }

  const db: DbAdapter = await getDb(event)
  const result = {
    created: 0,
    updated: 0,
    errors: [] as ImportError[],
  }

  for (let i = 0; i < body.rows.length; i++) {
    const row = i + 1
    const raw = body.rows[i] || {}
    const account = text(raw.account)
    const name = text(raw.name)

    if (!account) {
      result.errors.push({ row, message: '账号必填' })
      continue
    }
    if (!name) {
      result.errors.push({ row, message: '姓名必填' })
      continue
    }
    if (!Array.isArray(raw.roles) || raw.roles.length === 0) {
      result.errors.push({ row, message: '至少一条有效身份' })
      continue
    }

    try {
      const rawIdentities: Identity[] = []
      for (const item of raw.roles) {
        const role = normalizeRole(item?.role)
        if (!role) throw new Error(`角色非法：${text(item?.role)}`)

        const gradeName = text(item?.grade)
        const className = text(item?.className)
        let grade_id: number | null = null
        let class_id: number | null = null

        if (gradeName) {
          const grade = await db.prepare('SELECT id FROM grades WHERE name=?').get(gradeName) as any
          if (!grade) throw new Error(`年级不存在：${gradeName}`)
          grade_id = Number(grade.id)
        }
        if (className) {
          const cls = await db.prepare('SELECT id, grade_id FROM classes WHERE name=?').get(className) as any
          if (!cls) throw new Error(`班级不存在：${className}`)
          if (grade_id != null && Number(cls.grade_id) !== grade_id) {
            throw new Error(`班级不属于年级：${className}`)
          }
          class_id = Number(cls.id)
          // 只填班级时按班级所属年级推导，保证身份内部一致
          if (grade_id == null) grade_id = Number(cls.grade_id)
        }

        rawIdentities.push({ role, grade_id, class_id, is_primary: rawIdentities.length === 0 })
      }

      const existing = await db.prepare('SELECT id FROM users WHERE account=?').get(account) as any
      const rowPassword = raw.password == null ? '' : text(raw.password)
      const identities = await validateRoleAssignments(db, rawIdentities)
      const primary = identities.find((identity) => identity.is_primary)!
      if (!existing && !rowPassword) throw new Error('新账号必须填写初始密码')
      if (existing) {
        const adminIdentity = await db.prepare(`
          SELECT 1 FROM user_roles WHERE user_id=? AND role='admin' AND enabled=1 LIMIT 1
        `).get(existing.id)
        if (adminIdentity) throw new Error('管理员账号不能通过批量导入修改身份')
      }

      const queries: Array<{ text: string; params: any[] }> = []
      if (existing) {
        const userId = Number(existing.id)
        queries.push({
          text: 'UPDATE users SET name=?, role=?, grade_id=?, class_id=? WHERE id=?',
          params: [name, primary.role, primary.grade_id, primary.class_id, userId],
        })
        if (rowPassword) {
          queries.push({
            text: 'UPDATE users SET password_hash=? WHERE id=?',
            params: [await hashPassword(rowPassword), userId],
          })
        }
        // 整体替换身份列表，与用户表更新处于同一事务
        queries.push({ text: 'DELETE FROM user_roles WHERE user_id=?', params: [userId] })
      } else {
        queries.push({
          text: 'INSERT INTO users(account,password_hash,name,role,grade_id,class_id) VALUES(?,?,?,?,?,?)',
          params: [account, await hashPassword(rowPassword), name, primary.role, primary.grade_id, primary.class_id],
        })
      }

      identities.forEach((identity, idx) => {
        // 子查询取 user id，新建用户与身份可在同一事务内写入（SQLite/Postgres 通用）
        queries.push({
          text: 'INSERT INTO user_roles(user_id,role,grade_id,class_id,is_primary) VALUES((SELECT id FROM users WHERE account=?),?,?,?,?)',
          params: [account, identity.role, identity.grade_id, identity.class_id, idx === 0 ? 1 : 0],
        })
      })

      await db.transaction(queries)
      if (existing) result.updated++
      else result.created++
    } catch (e: any) {
      result.errors.push({ row, message: e?.message || String(e) })
    }
  }

  return result
})
