import { describe, it, expect } from 'vitest'
import { classScopeFor, canRecordClass, canManageAdmin, canVoidRecord, isSchoolWide, canScoreTeachers, isSupervisorManager } from '~~/server/utils/access'

const classes = [
  { id: 1, grade_id: 1 },
  { id: 2, grade_id: 1 },
  { id: 3, grade_id: 2 },
]

describe('classScopeFor', () => {
  it('admin 返回 null（全部）', () => {
    expect(classScopeFor({ role: 'admin' }, classes)).toBeNull()
  })
  it('校长 / 德育主任返回 null（全校）', () => {
    expect(classScopeFor({ role: 'principal' }, classes)).toBeNull()
    expect(classScopeFor({ role: 'moral_director' }, classes)).toBeNull()
  })
  it('年级主任只返回本年级班级 id', () => {
    expect(classScopeFor({ role: 'grade_director', grade_id: 1 }, classes)).toEqual([1, 2])
  })
  it('班主任只返回本班', () => {
    expect(classScopeFor({ role: 'head_teacher', class_id: 2 }, classes)).toEqual([2])
  })
  it('文明礼仪监督员（student）只返回被授权年级的班级', () => {
    // 监督员通过 allRoles 中 role=student 且带 grade_id 的条目表示可检查年级
    const stu = { role: 'student', allRoles: [{ role: 'student', grade_id: 1 }, { role: 'student', grade_id: 2 }] } as any
    expect(classScopeFor(stu, classes)).toEqual([1, 2, 3])
    // 仅授权年级 1 → 只看到年级 1 的班级
    const stu1 = { role: 'student', allRoles: [{ role: 'student', grade_id: 1 }] } as any
    expect(classScopeFor(stu1, classes)).toEqual([1, 2])
    // 无任何授权年级 → 空
    const stuNone = { role: 'student' } as any
    expect(classScopeFor(stuNone, classes)).toEqual([])
  })
  it('无班级关联时返回空数组', () => {
    expect(classScopeFor({ role: 'head_teacher', class_id: null }, classes)).toEqual([])
  })
})

describe('canRecordClass（能否对该班级录入评分）', () => {
  it('admin / 校长不可录入', () => {
    expect(canRecordClass({ role: 'admin' }, { id: 3, grade_id: 2 })).toBe(false)
    expect(canRecordClass({ role: 'principal' }, { id: 3, grade_id: 2 })).toBe(false)
  })
  it('德育主任可录任意班级', () => {
    expect(canRecordClass({ role: 'moral_director' }, { id: 1, grade_id: 1 })).toBe(true)
    expect(canRecordClass({ role: 'moral_director' }, { id: 3, grade_id: 2 })).toBe(true)
  })
  it('年级主任只能录本年级', () => {
    expect(canRecordClass({ role: 'grade_director', grade_id: 1 }, { id: 1, grade_id: 1 })).toBe(true)
    expect(canRecordClass({ role: 'grade_director', grade_id: 1 }, { id: 3, grade_id: 2 })).toBe(false)
  })
  it('文明礼仪监督员只能录被授权年级的班级', () => {
    const stu = { role: 'student', allRoles: [{ role: 'student', grade_id: 1 }] } as any
    expect(canRecordClass(stu, { id: 1, grade_id: 1 })).toBe(true)
    expect(canRecordClass(stu, { id: 2, grade_id: 1 })).toBe(true)
    // 年级 2 未授权 → 不可录
    expect(canRecordClass(stu, { id: 3, grade_id: 2 })).toBe(false)
  })
  it('班主任不可录入', () => {
    expect(canRecordClass({ role: 'head_teacher', class_id: 1 }, { id: 1, grade_id: 1 })).toBe(false)
  })
})

describe('isSchoolWide', () => {
  it('admin / principal / moral_director 为全校', () => {
    expect(isSchoolWide({ role: 'admin' })).toBe(true)
    expect(isSchoolWide({ role: 'principal' })).toBe(true)
    expect(isSchoolWide({ role: 'moral_director' })).toBe(true)
  })
  it('其余角色非全校', () => {
    expect(isSchoolWide({ role: 'grade_director' })).toBe(false)
    expect(isSchoolWide({ role: 'head_teacher' })).toBe(false)
    expect(isSchoolWide({ role: 'student' })).toBe(false)
  })
})

describe('canManageAdmin', () => {
  it('仅 admin 可管理后台', () => {
    expect(canManageAdmin({ role: 'admin' })).toBe(true)
    expect(canManageAdmin({ role: 'principal' })).toBe(false)
    expect(canManageAdmin({ role: 'moral_director' })).toBe(false)
    expect(canManageAdmin({ role: 'grade_director' })).toBe(false)
    expect(canManageAdmin({ role: 'head_teacher' })).toBe(false)
    expect(canManageAdmin({ role: 'student' })).toBe(false)
  })
})

describe('canVoidRecord', () => {
  it('仅 admin 可作废', () => {
    expect(canVoidRecord({ role: 'admin' })).toBe(true)
    expect(canVoidRecord({ role: 'principal' })).toBe(false)
    expect(canVoidRecord({ role: 'moral_director' })).toBe(false)
  })
})

describe('canScoreTeachers - 正副班主任直接加减分权限', () => {
  const cls = { id: 1, grade_id: 2 }
  it('年级主任仅本年级', () => {
    expect(canScoreTeachers({ role: 'grade_director', grade_id: 2 }, cls)).toBe(true)
    expect(canScoreTeachers({ role: 'grade_director', grade_id: 3 }, cls)).toBe(false)
  })
  it('德育主任任意班级', () => {
    expect(canScoreTeachers({ role: 'moral_director' }, cls)).toBe(true)
  })
  it('学生监督员 / 班主任 / 管理员 / 校长 不允许', () => {
    expect(canScoreTeachers({ role: 'student' }, cls)).toBe(false)
    expect(canScoreTeachers({ role: 'head_teacher', class_id: 1 }, cls)).toBe(false)
    expect(canScoreTeachers({ role: 'deputy_head_teacher', class_id: 1 }, cls)).toBe(false)
    expect(canScoreTeachers({ role: 'admin' }, cls)).toBe(false)
    expect(canScoreTeachers({ role: 'principal' }, cls)).toBe(false)
  })
})

describe('文明礼仪监督员管理员（supervisor_manager）', () => {
  it('isSupervisorManager 只认 supervisor_manager', () => {
    expect(isSupervisorManager({ role: 'supervisor_manager' })).toBe(true)
    expect(isSupervisorManager({ role: 'student' })).toBe(false)
    expect(isSupervisorManager({ role: 'admin' })).toBe(false)
  })
  it('可见全部班级（记录查询/统计为全校口径）', () => {
    expect(classScopeFor({ role: 'supervisor_manager' }, classes)).toBeNull()
  })
  it('不能录入任何班级', () => {
    expect(canRecordClass({ role: 'supervisor_manager' }, { id: 1, grade_id: 1 })).toBe(false)
  })
  it('不能作废、不能管后台、不能给教师加减分、非「全校可见」统计角色', () => {
    expect(canVoidRecord({ role: 'supervisor_manager' })).toBe(false)
    expect(canManageAdmin({ role: 'supervisor_manager' })).toBe(false)
    expect(canScoreTeachers({ role: 'supervisor_manager' }, { id: 1, grade_id: 1 })).toBe(false)
    expect(isSchoolWide({ role: 'supervisor_manager' })).toBe(false)
  })
})
