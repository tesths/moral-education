import type { DbAdapter } from './db'
import { ROLES, type Role } from './access'

export interface RoleAssignment {
  role: Role
  grade_id: number | null
  class_id: number | null
  is_primary: boolean
}

function parseId(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === '' || value === 'none') return null
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: `${label}非法` })
  }
  return id
}

/**
 * Validate and canonicalize role scope before it is written to user_roles.
 * Class based roles inherit their grade from the selected class so the same
 * assignment cannot carry contradictory or incomplete scope values.
 */
export async function validateRoleAssignments(db: DbAdapter, raw: unknown): Promise<RoleAssignment[]> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '至少保留一条身份' })
  }

  const assignments = await Promise.all(raw.map(async (item: any) => {
    if (!item || !ROLES.includes(item.role)) {
      throw createError({ statusCode: 400, statusMessage: '角色非法' })
    }

    let grade_id = parseId(item.grade_id, '年级')
    const class_id = parseId(item.class_id, '班级')
    const is_primary = item.is_primary === true || Number(item.is_primary) === 1

    if (grade_id && !(await db.prepare('SELECT 1 FROM grades WHERE id=?').get(grade_id))) {
      throw createError({ statusCode: 400, statusMessage: '年级不存在' })
    }

    let classGradeId: number | null = null
    if (class_id) {
      const cls = await db.prepare('SELECT id, grade_id FROM classes WHERE id=?').get(class_id) as any
      if (!cls) throw createError({ statusCode: 400, statusMessage: '班级不存在' })
      classGradeId = Number(cls.grade_id)
      if (grade_id != null && classGradeId !== grade_id) {
        throw createError({ statusCode: 400, statusMessage: '班级与年级不匹配' })
      }
    }

    switch (item.role as Role) {
      case 'admin':
      case 'principal':
      case 'moral_director':
      case 'supervisor_manager':
        if (grade_id != null || class_id != null) {
          throw createError({ statusCode: 400, statusMessage: '校级身份不能绑定年级或班级' })
        }
        break
      case 'grade_director':
        if (grade_id == null || class_id != null) {
          throw createError({ statusCode: 400, statusMessage: '年级主任必须绑定一个年级，不能绑定班级' })
        }
        break
      case 'head_teacher':
      case 'deputy_head_teacher':
        if (class_id == null) {
          throw createError({ statusCode: 400, statusMessage: '班主任身份必须绑定一个班级' })
        }
        grade_id = classGradeId
        break
      case 'student':
        if (grade_id == null && classGradeId != null) grade_id = classGradeId
        if (grade_id == null) {
          throw createError({ statusCode: 400, statusMessage: '监督员身份必须绑定一个授权年级' })
        }
        break
    }

    return {
      role: item.role as Role,
      grade_id,
      class_id,
      is_primary,
    }
  }))

  const primaryCount = assignments.filter((assignment) => assignment.is_primary).length
  if (primaryCount !== 1) {
    throw createError({ statusCode: 400, statusMessage: '必须且只能设置一个主身份' })
  }

  const seen = new Set<string>()
  for (const assignment of assignments) {
    const key = `${assignment.role}:${assignment.grade_id ?? 0}:${assignment.class_id ?? 0}`
    if (seen.has(key)) {
      throw createError({ statusCode: 400, statusMessage: '不能重复添加相同身份' })
    }
    seen.add(key)
  }

  return assignments
}

export function parseRoleScopeId(value: unknown, label: string): number | null {
  return parseId(value, label)
}
