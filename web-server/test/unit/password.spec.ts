import { describe, it, expect } from 'vitest'
import { hashPassword, verifyPassword, isBcryptHash, needsRehash } from '~~/server/utils/password'

describe('password', () => {
  it('hashPassword 生成可验证的哈希', async () => {
    const hash = await hashPassword('123456')
    expect(hash).not.toBe('123456')
    expect(hash.length).toBeGreaterThan(20)
    expect(await verifyPassword('123456', hash)).toBe(true)
  })

  it('错误密码验证失败', async () => {
    const hash = await hashPassword('123456')
    expect(await verifyPassword('wrong', hash)).toBe(false)
  })

  it('相同密码两次哈希不同（加盐）', async () => {
    const a = await hashPassword('abc')
    const b = await hashPassword('abc')
    expect(a).not.toBe(b)
    expect(await verifyPassword('abc', a)).toBe(true)
    expect(await verifyPassword('abc', b)).toBe(true)
  })

  it('生成的哈希为 PBKDF2 格式', async () => {
    const hash = await hashPassword('123456')
    expect(hash.startsWith('pbkdf2$')).toBe(true)
    expect(isBcryptHash(hash)).toBe(false)
    expect(needsRehash(hash)).toBe(false)
  })

  it('兼容校验历史 bcrypt 哈希并标记需升级', async () => {
    // 一个已知的 bcrypt 哈希（明文 123456，cost 10）
    const bcryptHash = '$2a$10$aaIMzHxKNdlIBBEY9wtJbe3SusyW1dPucw6qcWSVwHC2zXfPUp43i'
    expect(isBcryptHash(bcryptHash)).toBe(true)
    expect(needsRehash(bcryptHash)).toBe(true)
    expect(await verifyPassword('123456', bcryptHash)).toBe(true)
    expect(await verifyPassword('wrong', bcryptHash)).toBe(false)
  })
})
