import { describe, expect, it } from 'vitest'
import { ANDROID_STUDENT_LOGIN, retiredStudentRedirect } from '../../app/utils/studentPortal'

describe('retired student web portal redirects', () => {
  it('sends every old student route to the Android notice', () => {
    expect(retiredStudentRedirect('/student', null)).toBe(ANDROID_STUDENT_LOGIN)
    expect(retiredStudentRedirect('/student/login', null)).toBe(ANDROID_STUDENT_LOGIN)
    expect(retiredStudentRedirect('/student/record', null)).toBe(ANDROID_STUDENT_LOGIN)
  })

  it('sends stale browser student sessions to the notice and stops after clearing', () => {
    expect(retiredStudentRedirect('/records', 'student')).toBe(ANDROID_STUDENT_LOGIN)
    expect(retiredStudentRedirect('/login', null)).toBeNull()
  })

  it('leaves teacher routes alone', () => {
    expect(retiredStudentRedirect('/login', 'head_teacher')).toBeNull()
    expect(retiredStudentRedirect('/', 'admin')).toBeNull()
  })
})
