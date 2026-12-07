import { describe, it, expect } from 'vitest'
import { hashPassword, verifyPassword } from '~~/server/utils/password'

describe('password', () => {
  it('hashPassword 生成可验证的哈希', () => {
    const hash = hashPassword('123456')
    expect(hash).not.toBe('123456')
    expect(hash.length).toBeGreaterThan(20)
    expect(verifyPassword('123456', hash)).toBe(true)
  })

  it('错误密码验证失败', () => {
    const hash = hashPassword('123456')
    expect(verifyPassword('wrong', hash)).toBe(false)
  })

  it('相同密码两次哈希不同（加盐）', () => {
    const a = hashPassword('abc')
    const b = hashPassword('abc')
    expect(a).not.toBe(b)
    expect(verifyPassword('abc', a)).toBe(true)
    expect(verifyPassword('abc', b)).toBe(true)
  })
})
