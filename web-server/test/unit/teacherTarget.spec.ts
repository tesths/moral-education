import { describe, it, expect } from 'vitest'
import {
  resolveTeacherTargets,
  computeRecordSignedScore,
  isTeacherScopedRole,
  type ClassTeachers,
} from '~~/server/utils/teacherTarget'

/**
 * 需求：年级主任（及德育主任）加减分不再只加到「班级」，而应同时挂到该班的正、副班主任头上。
 * 本文件对纯函数逻辑做 TDD：班级 -> 正副班主任用户 id 集合；每一条记录的正负分值。
 */

describe('resolveTeacherTargets - 班级正副班主任归属', () => {
  it('正、副班都有 => 返回两个教师 id（正班在前）', () => {
    const cls: ClassTeachers = { head_teacher_user_id: 12, deputy_head_teacher_user_id: 13 }
    expect(resolveTeacherTargets(cls)).toEqual([12, 13])
  })

  it('只有正班 => 只返回正班', () => {
    const cls: ClassTeachers = { head_teacher_user_id: 12, deputy_head_teacher_user_id: null }
    expect(resolveTeacherTargets(cls)).toEqual([12])
  })

  it('只有副班 => 只返回副班', () => {
    const cls: ClassTeachers = { head_teacher_user_id: null, deputy_head_teacher_user_id: 13 }
    expect(resolveTeacherTargets(cls)).toEqual([13])
  })

  it('正副班都为空 => 返回空数组', () => {
    const cls: ClassTeachers = { head_teacher_user_id: null, deputy_head_teacher_user_id: null }
    expect(resolveTeacherTargets(cls)).toEqual([])
  })

  it('正副班同一个人 => 去重只记一次', () => {
    const cls: ClassTeachers = { head_teacher_user_id: 12, deputy_head_teacher_user_id: 12 }
    expect(resolveTeacherTargets(cls)).toEqual([12])
  })

  it('非法/缺失 id 被忽略', () => {
    const cls: ClassTeachers = { head_teacher_user_id: 0 as any, deputy_head_teacher_user_id: undefined }
    expect(resolveTeacherTargets(cls)).toEqual([])
  })
})

describe('computeRecordSignedScore - 记录正负分值', () => {
  it('加分 => 正数', () => {
    expect(computeRecordSignedScore('add', 1.5)).toBe(1.5)
  })
  it('扣分 => 负数', () => {
    expect(computeRecordSignedScore('subtract', 2)).toBe(-2)
  })
  it('非法类型回退为原值（防御，不产生 NaN）', () => {
    expect(computeRecordSignedScore('subtract', 0.5)).toBe(-0.5)
    expect(computeRecordSignedScore('add', 0.5)).toBe(0.5)
  })
})

describe('isTeacherScopedRole - 需要落教师归属的角色', () => {
  it('年级主任、德育主任 => true', () => {
    expect(isTeacherScopedRole('grade_director')).toBe(true)
    expect(isTeacherScopedRole('moral_director')).toBe(true)
  })
  it('学生监督员以外的其它角色 => false', () => {
    expect(isTeacherScopedRole('admin')).toBe(false)
    expect(isTeacherScopedRole('principal')).toBe(false)
    expect(isTeacherScopedRole('head_teacher')).toBe(false)
    expect(isTeacherScopedRole('student')).toBe(false)
  })
})
