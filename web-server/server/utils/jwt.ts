export interface TokenPayload {
  id: number
  account: string
  role: string
  name: string
  /** 当前身份 user_roles.id；旧 token 无此字段，按主身份回退 */
  roleId?: number | null
}

/** 30 天免登录 */
const JWT_EXPIRES_SECONDS = 30 * 24 * 60 * 60

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function base64url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof input === 'string'
    ? encoder.encode(input)
    : input instanceof Uint8Array ? input : new Uint8Array(input)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(value: string): Uint8Array {
  const base = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base + '='.repeat((4 - (base.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

/**
 * 使用 Web Crypto 实现 JWT（Workers 与 Node 24 均原生支持）。
 * 不依赖 jsonwebtoken：其 jws 依赖 node:util.inherits，无法在 Workers 运行。
 */
export async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const body = { ...payload, iat: now, exp: now + JWT_EXPIRES_SECONDS }
  const data = `${base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64url(JSON.stringify(body))}`
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(data))
  return `${data}.${base64url(signature)}`
}

export async function verifyToken(token: string, secret: string): Promise<TokenPayload> {
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('invalid token')
  const [header, body, signature] = parts
  const valid = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(secret),
    fromBase64url(signature),
    encoder.encode(`${header}.${body}`),
  )
  if (!valid) throw new Error('invalid signature')
  const payload = JSON.parse(decoder.decode(fromBase64url(body)))
  if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('token expired')
  }
  return payload as TokenPayload
}
