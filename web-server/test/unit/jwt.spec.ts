import { describe, it, expect } from 'vitest'
import { signToken, verifyToken } from '~~/server/utils/jwt'

const SECRET = 'test-secret'

describe('jwt', () => {
  it('签发并验证 token 得到原始 payload', async () => {
    const token = await signToken({ id: 1, account: 'admin', role: 'admin', name: '管理员' }, SECRET)
    expect(typeof token).toBe('string')
    const payload = await verifyToken(token, SECRET)
    expect(payload).toMatchObject({ id: 1, account: 'admin', role: 'admin' })
  })

  it('旧 payload 无 roleId 仍能验证（向后兼容）', async () => {
    const legacy = { id: 1, account: 'admin', role: 'admin', name: '管理员' }
    const token = await signToken(legacy, SECRET)
    const payload = await verifyToken(token, SECRET)
    expect(payload).toMatchObject(legacy)
    expect((payload as any).roleId).toBeUndefined()
  })

  it('签发并验证带 roleId 的 token（多身份往返）', async () => {
    const payloadWithRole = { id: 7, account: 'g1', role: 'grade_director', name: '一年级主任', roleId: 42 }
    const token = await signToken(payloadWithRole, SECRET)
    const payload = await verifyToken(token, SECRET)
    expect(payload).toMatchObject(payloadWithRole)
    expect((payload as any).roleId).toBe(42)
  })

  it('使用错误 secret 验证失败', async () => {
    const token = await signToken({ id: 1, account: 'a', role: 'admin', name: 'x' }, SECRET)
    await expect(verifyToken(token, 'other-secret')).rejects.toThrow()
  })

  it('篡改 token 验证失败', async () => {
    const token = await signToken({ id: 1, account: 'a', role: 'admin', name: 'x' }, SECRET)
    await expect(verifyToken(token + 'x', SECRET)).rejects.toThrow()
  })
})
