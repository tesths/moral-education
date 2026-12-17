import { describe, expect, it, vi } from 'vitest'
import type { DbAdapter } from '../../server/utils/db'
import { parseRoleScopeId, validateRoleAssignments } from '../../server/utils/roleValidation'

vi.stubGlobal('createError', ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) =>
  Object.assign(new Error(statusMessage), { statusCode, statusMessage }),
)

const grades = new Set([1, 2])
const classes = new Map([
  [11, { id: 11, grade_id: 1 }],
  [21, { id: 21, grade_id: 2 }],
])

const db = {
  prepare(text: string) {
    return {
      async get(id: number) {
        if (text.includes('FROM grades')) return grades.has(id) ? { id } : undefined
        if (text.includes('FROM classes')) return classes.get(id)
        return undefined
      },
      async all() { return [] },
      async run() { return { rows: [], lastInsertRowid: 0, changes: 0 } },
    }
  },
  async exec() {},
  async transaction() { return [] },
  mode: 'sqlite' as const,
} as unknown as DbAdapter

async function rejectsStatusCode(promise: Promise<unknown>, statusCode: number) {
  await expect(promise).rejects.toMatchObject({ statusCode })
}

describe('validateRoleAssignments', () => {
  it('requires a non-empty assignment list and valid roles', async () => {
    await rejectsStatusCode(validateRoleAssignments(db, []), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [{ role: 'superuser', is_primary: true }]), 400)
  })

  it('parses optional scope IDs and rejects malformed or unknown IDs', async () => {
    expect(parseRoleScopeId(undefined, '年级')).toBeNull()
    expect(parseRoleScopeId('none', '年级')).toBeNull()
    expect(parseRoleScopeId('2', '年级')).toBe(2)
    expect(() => parseRoleScopeId('1.2', '年级')).toThrow()
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'grade_director', grade_id: 99, is_primary: true },
    ]), 400)
  })

  it('requires valid, matching class and grade references', async () => {
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'head_teacher', class_id: 99, is_primary: true },
    ]), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'head_teacher', grade_id: 2, class_id: 11, is_primary: true },
    ]), 400)
  })

  it('keeps school-wide roles unscoped and requires grade directors to have one grade only', async () => {
    await expect(validateRoleAssignments(db, [
      { role: 'principal', is_primary: true },
    ])).resolves.toMatchObject([{ role: 'principal', grade_id: null, class_id: null, is_primary: true }])

    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'admin', grade_id: 1, is_primary: true },
    ]), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'grade_director', is_primary: true },
    ]), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'grade_director', grade_id: 1, class_id: 11, is_primary: true },
    ]), 400)
  })

  it('derives class roles from their class and requires a student authorization grade', async () => {
    await expect(validateRoleAssignments(db, [
      { role: 'head_teacher', class_id: 11, is_primary: true },
      { role: 'deputy_head_teacher', grade_id: 1, class_id: 21, is_primary: false },
    ])).rejects.toMatchObject({ statusCode: 400 })

    await expect(validateRoleAssignments(db, [
      { role: 'head_teacher', class_id: 11, is_primary: true },
    ])).resolves.toMatchObject([{ role: 'head_teacher', grade_id: 1, class_id: 11 }])

    await expect(validateRoleAssignments(db, [
      { role: 'student', class_id: 21, is_primary: true },
    ])).resolves.toMatchObject([{ role: 'student', grade_id: 2, class_id: 21 }])

    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'student', is_primary: true },
    ]), 400)
  })

  it('supervisor_manager（文明礼仪监督员管理员）是校级只读身份：不绑年级/班级，绑了就 400', async () => {
    await expect(validateRoleAssignments(db, [
      { role: 'supervisor_manager', is_primary: true },
    ])).resolves.toMatchObject([{ role: 'supervisor_manager', grade_id: null, class_id: null, is_primary: true }])

    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'supervisor_manager', grade_id: 1, is_primary: true },
    ]), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'supervisor_manager', class_id: 11, is_primary: true },
    ]), 400)
  })

  it('requires exactly one primary role and rejects duplicate assignments', async () => {
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'grade_director', grade_id: 1, is_primary: false },
    ]), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'grade_director', grade_id: 1, is_primary: true },
      { role: 'head_teacher', class_id: 11, is_primary: true },
    ]), 400)
    await rejectsStatusCode(validateRoleAssignments(db, [
      { role: 'grade_director', grade_id: 1, is_primary: true },
      { role: 'grade_director', grade_id: 1, is_primary: false },
    ]), 400)
  })
})
