import bcrypt from 'bcryptjs'

/**
 * 密码哈希（生产稳定版）
 *
 * 背景：bcryptjs 是纯 JS 实现，在 Cloudflare Workers 上单次校验（cost=10）CPU 开销很大
 * （实测 ~80ms），并发登录时部分请求会因「Worker exceeded resource limits（CPU 超限）」直接 503。
 *
 * 方案：
 * - 新密码统一用 **PBKDF2-HMAC-SHA256**（Web Crypto 原生实现，Workers 内置，单次 <1ms），
 *   存储格式 `pbkdf2$<iterations>$<saltB64>$<hashB64>`。
 * - 为兼容历史 bcrypt 哈希（`$2a$/$2b$/$2y$` 开头），校验时自动识别：
 *   - bcrypt 哈希仍用 bcryptjs 校验（仅未迁移的老用户，登录时一次性使用）；
 *   - 登录成功后由调用方 `needsRehash()` 判断并透明升级为 PBKDF2，此后永久走快路径。
 * - 导出的 `verifyPassword` / `hashPassword` 均为 **async**，调用方需 await。
 */

const PBKDF2_ITERATIONS = 100_000
const PBKDF2_PREFIX = 'pbkdf2$'

function toB64(bytes: Uint8Array | ArrayBuffer): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s)
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function pbkdf2(plain: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    key,
    256,
  )
  return new Uint8Array(bits)
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

/** 是否为历史 bcrypt 哈希（需要慢速校验 / 待迁移） */
export function isBcryptHash(hash: string): boolean {
  return /^\$2[aby]\$/.test(hash || '')
}

/** 判断某个哈希是否应升级为 PBKDF2（bcrypt 老哈希 → true） */
export function needsRehash(hash: string): boolean {
  return isBcryptHash(hash)
}

/** 生成密码哈希（PBKDF2，异步） */
export async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const dk = await pbkdf2(plain, salt, PBKDF2_ITERATIONS)
  return `${PBKDF2_PREFIX}${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(dk)}`
}

/**
 * 校验密码（异步）。
 * - `pbkdf2$...` → 走 Web Crypto，极快；
 * - `$2a/$2b/$2y$...` → 回退 bcryptjs（仅历史未迁移用户）。
 */
export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!hash) return false
  if (hash.startsWith(PBKDF2_PREFIX)) {
    const parts = hash.split('$') // ['pbkdf2','<iter>','<salt>','<hash>']
    if (parts.length !== 4) return false
    const iterations = Number(parts[1])
    const salt = fromB64(parts[2])
    const expected = fromB64(parts[3])
    const actual = await pbkdf2(plain, salt, iterations)
    return timingSafeEqual(actual, expected)
  }
  if (isBcryptHash(hash)) {
    // bcryptjs 同步实现包在 Promise 里；仅在老哈希首次登录时用到
    return bcrypt.compareSync(plain, hash)
  }
  return false
}
