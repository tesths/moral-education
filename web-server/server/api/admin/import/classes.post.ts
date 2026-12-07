import { requireRole } from '~~/server/utils/session'
import { getDb, type DbAdapter } from '~~/server/utils/db'

/** 文本字段归一：空单元格按缺失处理 */
function text(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

interface ImportError {
  row: number
  message: string
}

/** 按账号解析教师 id；返回 { id } 或 { warning }（账号不存在时跳过绑定，不阻断导入） */
async function resolveTeacher(
  db: DbAdapter,
  account: string,
  row: number,
  label: string,
): Promise<{ id: number | null; warning: string | null; provided: boolean }> {
  if (!account) return { id: null, warning: null, provided: false }
  const teacher = await db.prepare('SELECT id FROM users WHERE account=?').get(account) as any
  if (!teacher) return { id: null, warning: `第 ${row} 行：${label}账号 ${account} 不存在，跳过绑定`, provided: true }
  return { id: Number(teacher.id), warning: null, provided: true }
}

/**
 * POST /api/admin/import/classes
 * 年级按名称匹配，不存在则创建；班级按「年级 + 班级名」匹配，存在则更新班主任/副班主任。
 * 每行单独走一次事务：单行失败只记 errors，不回滚其它已成功的行。
 * 支持字段：grade / className / headTeacherAccount / deputyTeacherAccount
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
    warnings: [] as string[],
    errors: [] as ImportError[],
  }

  for (let i = 0; i < body.rows.length; i++) {
    const row = i + 1
    const raw = body.rows[i] || {}
    const gradeName = text(raw.grade)
    const className = text(raw.className)

    if (!gradeName) {
      result.errors.push({ row, message: '年级名称必填' })
      continue
    }
    if (!className) {
      result.errors.push({ row, message: '班级名称必填' })
      continue
    }

    const head = await resolveTeacher(db, text(raw.headTeacherAccount), row, '班主任')
    const deputy = await resolveTeacher(db, text(raw.deputyTeacherAccount), row, '副班主任')

    try {
      const grade = await db.prepare('SELECT id FROM grades WHERE name=?').get(gradeName) as any
      const gradeId = grade == null ? null : Number(grade.id)
      const existing = gradeId == null
        ? undefined
        : await db.prepare('SELECT id, head_teacher_user_id, deputy_head_teacher_user_id FROM classes WHERE name=? AND grade_id=?')
          .get(className, gradeId) as any

      const queries: Array<{ text: string; params: any[] }> = []
      if (!grade) {
        // 年级与班级在同一事务内写入，避免只建出其中一半
        queries.push({ text: 'INSERT INTO grades(name) VALUES(?)', params: [gradeName] })
      }
      // 未提供的字段不覆盖原值；提供了但账号缺失（warning）时同样保留原值
      const nextHead = head.provided ? (head.warning ? (existing?.head_teacher_user_id ?? null) : head.id) : undefined
      const nextDeputy = deputy.provided ? (deputy.warning ? (existing?.deputy_head_teacher_user_id ?? null) : deputy.id) : undefined

      if (existing) {
        const sets: string[] = []
        const params: any[] = []
        if (nextHead !== undefined) { sets.push('head_teacher_user_id=?'); params.push(nextHead) }
        if (nextDeputy !== undefined) { sets.push('deputy_head_teacher_user_id=?'); params.push(nextDeputy) }
        if (sets.length) {
          params.push(Number(existing.id))
          queries.push({ text: `UPDATE classes SET ${sets.join(', ')} WHERE id=?`, params })
        }
      } else {
        // 用子查询取年级 id，新建的年级在同一事务内也能被引用（SQLite/Postgres 通用）
        queries.push({
          text: 'INSERT INTO classes(name,grade_id,head_teacher_user_id,deputy_head_teacher_user_id) VALUES(?,(SELECT id FROM grades WHERE name=?),?,?)',
          params: [className, gradeName, head.id ?? null, deputy.id ?? null],
        })
      }

      await db.transaction(queries)
      if (head.warning) result.warnings.push(head.warning)
      if (deputy.warning) result.warnings.push(deputy.warning)
      if (existing) result.updated++
      else result.created++
    } catch (e: any) {
      result.errors.push({ row, message: `写入失败：${e?.message || String(e)}` })
    }
  }

  return result
})
