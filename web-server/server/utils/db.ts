import { shanghaiNow } from './time'
import type { H3Event } from 'h3'
import { neon } from '@neondatabase/serverless'
import { Client } from 'pg'
import { hashPassword } from './password'

export interface RunResult {
  rows: any[]
  lastInsertRowid: number
  changes: number
}

export interface DbAdapter {
  prepare(text: string): {
    get(...params: any[]): Promise<any | undefined>
    all(...params: any[]): Promise<any[]>
    run(...params: any[]): Promise<RunResult>
  }
  exec(text: string): Promise<void>
  transaction(queries: Array<{ text: string; params: any[] }>): Promise<RunResult[]>
  mode: 'sqlite' | 'postgres'
}

let _sqlite: any = null
let _pgSql: any = null
let _adapter: DbAdapter | null = null
let _seedDone: Promise<void> | null = null
let _seeding = false

async function ready() {
  if (_seedDone && !_seeding) await _seedDone
}

/** 线上（Workers）使用 Neon；本地 Node/vitest 无 DATABASE_URL 时使用 SQLite */
function usePostgres(event?: H3Event): boolean {
  if ((globalThis as any).__DEYU_FORCE_PG__) return true
  if (!event) return !!(globalThis as any).__DEYU_DATABASE_URL__ || !!process.env.DATABASE_URL
  const cfEnv = (event.context as any)?.cloudflare?.env
  if (cfEnv?.DATABASE_URL) return true
  try {
    const cfg = useRuntimeConfig(event) as any
    return !!(cfg.databaseUrl || process.env.DATABASE_URL)
  } catch {
    return !!process.env.DATABASE_URL
  }
}

function pgUrl(event?: H3Event): string {
  const cfEnv = event ? (event.context as any)?.cloudflare?.env : undefined
  return (
    cfEnv?.DATABASE_URL ||
    (event ? ((useRuntimeConfig(event) as any).databaseUrl || '') : '') ||
    (globalThis as any).__DEYU_DATABASE_URL__ ||
    process.env.DATABASE_URL ||
    ''
  )
}

/**
 * 取 Hyperdrive 连接串（若配置了 HYPERDRIVE binding 且本环境支持 pg TCP）。
 * Hyperdrive 会在靠近 Neon 的区域维持连接池，消除「每次查询重新建连」的跨国抖动。
 * 返回 null 表示未启用 Hyperdrive，调用方回退到 Neon HTTP 驱动。
 */
function hyperdriveUrl(event?: H3Event): string | null {
  const cfEnv = event ? (event.context as any)?.cloudflare?.env : undefined
  const hd = cfEnv?.HYPERDRIVE || (globalThis as any).__DEYU_HYPERDRIVE_URL__obj
  const cs = hd?.connectionString || (globalThis as any).__DEYU_HYPERDRIVE_URL__
  return typeof cs === 'string' && cs ? cs : null
}

/** 将 SQLite 的 ? 占位符转换为 Postgres 的 $1..$n，跳过引号内的内容 */
function toPg(text: string, params: any[]): string {
  let out = ''
  let i = 0
  let quote: string | null = null
  for (let p = 0; p < text.length; p++) {
    const ch = text[p]
    if (quote) {
      out += ch
      if (ch === quote) {
        if (text[p + 1] === quote) { out += text[p + 1]; p++ }
        else quote = null
      }
      continue
    }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue }
    if (ch === '?') { out += `$${++i}`; continue }
    out += ch
  }
  return out
}

function withReturning(text: string): string {
  return /^\s*INSERT\b/i.test(text) && !/\bRETURNING\b/i.test(text)
    ? `${text.trimEnd()} RETURNING id`
    : text
}


const NUMERIC_COLUMNS = new Set([
  'id', 'grade_id', 'class_id', 'student_id', 'rule_item_id', 'recorder_user_id',
  'head_teacher_user_id', 'active', 'score', 'default_score', 'enabled',
  'is_primary', 'user_id', 'target_teacher_user_id', 'source_record_id',
  'c', 'record_count', 'add_total', 'sub_total', 'net_score', 'rank',
])

function normalizeRows(rows: any): any[] {
  if (!Array.isArray(rows)) return []
  return rows.map((row: any) => {
    if (!row || typeof row !== 'object') return row
    const out: any = { ...row }
    for (const key of NUMERIC_COLUMNS) {
      const v = out[key]
      // 兼容整数与小数分值（0.5 / 1.5）；只保留数值，挡掉非数值字符串
      if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) out[key] = Number(v)
    }
    return out
  })
}

function normalize(rows: any): RunResult {
  const list = normalizeRows(rows)
  return {
    rows: list,
    lastInsertRowid: Number(list[0]?.id ?? 0),
    changes: list.length || 1,
  }
}

/** Postgres 适配器：优先 Hyperdrive + pg（连接池复用，消除跨国建连抖动），否则回退 Neon HTTP 直连 */
function makePgAdapter(event?: H3Event): DbAdapter {
  const hdUrl = hyperdriveUrl(event)
  const url = pgUrl(event)
  if (!hdUrl && !url) throw createError({ statusCode: 500, statusMessage: 'DATABASE_URL / HYPERDRIVE 未配置' })

  let runQuery: (text: string, params: any[]) => Promise<any[]>
  let runTx: (queries: Array<{ text: string; params: any[] }>) => Promise<any[]>
  let client: any = null

  if (hdUrl) {
    // Hyperdrive：pg.Client（底层连接池由 Hyperdrive 维护）。懒连接，失效自动重建一次。
    // 跨国 Hyperdrive→Neon 偶发建连超时：这里带 connect_timeout 快速失败 + 最多 3 次重试，
    // 避免偶发 ETIMEDOUT 直接抛成 500「Server Error」。
    const connect = async () => {
      if (client) return client
      const opts: any = { connectionString: hdUrl, connectionTimeoutMillis: 8000, query_timeout: 12000 }
      let lastErr: any
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          client = new Client(opts)
          await client.connect()
          return client
        } catch (e) {
          lastErr = e
          try { await client?.end?.() } catch {}
          client = null
          // 短暂退避后重试（150ms、400ms）
          if (attempt < 2) await new Promise((r) => setTimeout(r, attempt === 0 ? 150 : 400))
        }
      }
      throw lastErr
    }
    runQuery = async (text, params) => {
      const pgText = toPg(text, params)
      try { const c = await connect(); return (await c.query(pgText, params)).rows as any[] }
      catch { try { await client?.end?.() } catch {} ; client = null; const c = await connect(); return (await c.query(pgText, params)).rows as any[] }
    }
    runTx = async (queries) => {
      const c = await connect()
      await c.query('BEGIN')
      try {
        const out: any[] = []
        for (const q of queries) out.push((await c.query(toPg(withReturning(q.text), q.params), q.params)).rows as any[])
        await c.query('COMMIT'); return out
      } catch (e) { try { await c.query('ROLLBACK') } catch {} ; throw e }
    }
  } else {
    // Neon serverless HTTP 直连（无连接复用，回退/本地用）
    if (!_pgSql) _pgSql = neon(url)
    const sql = _pgSql as any
    // Neon HTTP 每次查询都是独立的跨国 fetch，偶发 fetch failed / 建连超时会直接抛错。
    // 这里对「瞬时网络类」错误做最多 3 次退避重试，避免一次抖动就返回 500。
    const isTransient = (e: any) => {
      const msg = String(e?.message || e || '')
      return /fetch failed|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|network|timeout|terminated|aborted/i.test(msg)
        // Neon 自身的 "control plane is not running"/冷启动类错误也重试
        || /control plane is not running|starting up|too many connections/i.test(msg)
    }
    const withRetry = async <T>(fn: () => Promise<T>): Promise<T> => {
      let lastErr: any
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await fn()
        } catch (e) {
          lastErr = e
          if (!isTransient(e) || attempt === 2) throw e
          await new Promise((r) => setTimeout(r, attempt === 0 ? 120 : 350))
        }
      }
      throw lastErr
    }
    runQuery = async (text, params) => {
      const pgText = toPg(text, params)
      return await withRetry(async () => (sql.query ? await sql.query(pgText, params) : await sql(pgText, params))) as any
    }
    runTx = async (queries) => {
      // Keep NeonQueryPromise objects intact. Wrapping sql.query() in the async
      // runQuery helper turns them into native Promises, which transaction()
      // rejects before sending any SQL.
      return await withRetry(async () => {
        const prepared = queries.map((q) => sql.query(
          toPg(withReturning(q.text), q.params),
          q.params,
        ))
        return (await sql.transaction(prepared as any)) as any[]
      })
    }
  }

  return {
    mode: 'postgres',
    prepare(text: string) {
      return {
        async get(...params: any[]) { await ready(); const rows = await runQuery(text, params); return normalizeRows(rows)[0] },
        async all(...params: any[]) { await ready(); const rows = await runQuery(text, params); return normalizeRows(rows) },
        async run(...params: any[]) { await ready(); const rows = await runQuery(withReturning(text), params); return normalize(rows) },
      }
    },
    async exec(text: string) {
      await ready()
      if (/^\s*(BEGIN|COMMIT|ROLLBACK)\b/i.test(text.trim())) return
      await runQuery(text, [])
    },
    async transaction(queries) {
      await ready()
      const results = await runTx(queries)
      return (results as any[]).map((rows: any) => normalize(rows))
    },
  }
}

/** SQLite 适配器（本地开发 / vitest） */
async function makeSqliteAdapter(): Promise<DbAdapter> {
  if (_sqlite) return sqliteAdapter(_sqlite)
  // 用变量形式的 specifier，避免 Workers 打包器静态解析 node:sqlite / node:fs
  const pathSpec = ['node', 'path'].join(':')
  const fsSpec = ['node', 'fs'].join(':')
  const sqliteSpec = ['node', 'sqlite'].join(':')
  const { join } = await import(/* @vite-ignore */ pathSpec) as any
  const { mkdirSync } = await import(/* @vite-ignore */ fsSpec) as any
  const { DatabaseSync } = await import(/* @vite-ignore */ sqliteSpec) as any
  const dbPath = process.env.DEYU_DB || join(process.cwd(), 'data', 'deyu.db')
  mkdirSync(join(dbPath, '..'), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  initSqliteSchema(db)
  _sqlite = db
  return sqliteAdapter(db)
}

function sqliteAdapter(db: any): DbAdapter {
  return {
    mode: 'sqlite',
    prepare(text: string) {
      return {
        async get(...params: any[]) {
          await ready()
          return db.prepare(text).get(...params)
        },
        async all(...params: any[]) {
          await ready()
          return db.prepare(text).all(...params)
        },
        async run(...params: any[]) {
          await ready()
          const r = db.prepare(text).run(...params)
          return {
            rows: [],
            lastInsertRowid: Number(r.lastInsertRowid ?? 0),
            changes: Number(r.changes ?? 0),
          }
        },
      }
    },
    async exec(text: string) {
      await ready()
      db.exec(text)
    },
    async transaction(queries) {
      await ready()
      db.exec('BEGIN')
      try {
        const results: RunResult[] = []
        for (const q of queries) {
          const r = db.prepare(q.text).run(...q.params)
          results.push({
            rows: [],
            lastInsertRowid: Number(r.lastInsertRowid ?? 0),
            changes: Number(r.changes ?? 0),
          })
        }
        db.exec('COMMIT')
        return results
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}

export async function getDb(event?: H3Event): Promise<DbAdapter> {
  if (usePostgres(event)) {
    // Hyperdrive 路径：Workers 的 pg 连接不能跨请求复用（会 "Worker threw exception"）。
    // 每次请求创建新的适配器与 pg.Client；底层真实连接池由 Hyperdrive 维护，新建 Client 成本极低。
    if (hyperdriveUrl(event)) {
      const adapter = makePgAdapter(event)
      // seed 只需执行一次（进程级），这里仍复用全局 _seedDone
      if (!_seedDone) {
        _seedDone = runSeedWithRetry(adapter)
      }
      await _seedDone
      return adapter
    }
    if (!_adapter || _adapter.mode !== 'postgres') _adapter = makePgAdapter(event)
  } else {
    // SQLite 适配器异步初始化，用占位对象承载 prepare；实际连接就绪后再转发
    if (!_adapter || _adapter.mode !== 'sqlite') {
      _adapter = {
        mode: 'sqlite',
        prepare: (text: string) => ({
          get: async (...params: any[]) => (await (await makeSqliteAdapter()).prepare(text)).get(...params),
          all: async (...params: any[]) => (await (await makeSqliteAdapter()).prepare(text)).all(...params),
          run: async (...params: any[]) => (await (await makeSqliteAdapter()).prepare(text)).run(...params),
        }),
        exec: async (text: string) => (await makeSqliteAdapter()).exec(text),
        transaction: async (queries) => (await makeSqliteAdapter()).transaction(queries),
      }
    }
  }
  const adapter = _adapter!
  if (!_seedDone) {
    _seedDone = runSeedWithRetry(adapter)
  }
  await _seedDone
  return adapter
}

/**
 * 冷启动 seed 带重试：Neon/跨国连接偶发 fetch 失败时重试最多 3 次，
 * 避免一次瞬时抖动就把共享的 _seedDone Promise 打成 rejected，
 * 进而让同期所有并发请求一起 500。最终仍失败才清空全局以便下次重来。
 */
async function runSeedWithRetry(adapter: DbAdapter): Promise<void> {
  let lastErr: any
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await ensureSeed(adapter)
      return
    } catch (e) {
      lastErr = e
      if (attempt < 2) await new Promise((r) => setTimeout(r, attempt === 0 ? 150 : 400))
    }
  }
  _seedDone = null
  throw lastErr
}

/** 供脚本或测试显式指定 Neon 连接串 */
export function __setNeonUrl(url: string) {
  ;(globalThis as any).__DEYU_DATABASE_URL__ = url
  ;(globalThis as any).__DEYU_FORCE_PG__ = true
  _adapter = null
  _pgSql = null
  _seedDone = null
}

/** 供测试重置连接 */
export function _resetDb() {
  if (_sqlite) { try { _sqlite.close() } catch {} }
  _sqlite = null
  _adapter = null
  _pgSql = null
  _seedDone = null
}

function initSqliteSchema(db: any) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
  );
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    grade_id INTEGER NOT NULL REFERENCES grades(id),
    head_teacher_user_id INTEGER,
    deputy_head_teacher_user_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_no TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    class_id INTEGER NOT NULL REFERENCES classes(id)
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
    grade_id INTEGER REFERENCES grades(id),
    class_id INTEGER REFERENCES classes(id),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS user_roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
    grade_id INTEGER REFERENCES grades(id),
    class_id INTEGER REFERENCES classes(id),
    enabled INTEGER NOT NULL DEFAULT 1,
    is_primary INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_enabled_primary
    ON user_roles(user_id) WHERE enabled=1 AND is_primary=1;
  CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_enabled_identity
    ON user_roles(user_id, role, COALESCE(grade_id, 0), COALESCE(class_id, 0))
    WHERE enabled=1;
  CREATE TABLE IF NOT EXISTS rule_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('add','subtract')),
    default_score REAL NOT NULL DEFAULT 1,
    category TEXT,
    enabled INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER NOT NULL REFERENCES classes(id),
    student_id INTEGER REFERENCES students(id),
    rule_item_id INTEGER REFERENCES rule_items(id),
    custom_rule_name TEXT,
    type TEXT NOT NULL CHECK(type IN ('add','subtract')),
    score REAL NOT NULL,
    reason TEXT,
    recorder_user_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','void')),
    target_teacher_user_id INTEGER,
    source_record_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_records_class ON records(class_id);
  CREATE INDEX IF NOT EXISTS idx_records_created ON records(created_at);
  CREATE INDEX IF NOT EXISTS idx_records_teacher ON records(target_teacher_user_id);
  CREATE INDEX IF NOT EXISTS idx_records_source ON records(source_record_id);
  `)
}

// 真实数据：蚌埠博雅培文实验学校 2026-2027 班级量化考核维度
const RULE_DEFS: { name: string; score: number; category: string }[] = [
  { name: '四子教育', score: 1, category: '量化考核' },
  { name: '四会教育', score: 1, category: '量化考核' },
  { name: '三操', score: 1, category: '量化考核' },
  { name: '课间', score: 1, category: '量化考核' },
  { name: '卫生', score: 1, category: '量化考核' },
  { name: '三餐', score: 1, category: '量化考核' },
  { name: '仪容仪表', score: 1, category: '量化考核' },
  { name: '两休', score: 1, category: '量化考核' },
  { name: '十条禁令', score: 1, category: '量化考核' },
  { name: '其它', score: 1, category: '量化考核' },
]

const CLASS_DEFS: { grade: string; name: string; teacher: string }[] = [
  { grade: '一年级', name: '一1班', teacher: '柳子悦' },
  { grade: '一年级', name: '一2班', teacher: '郝思嘉' },
  { grade: '一年级', name: '一3班', teacher: '王玉' },
  { grade: '一年级', name: '一4班', teacher: '于美丽' },
  { grade: '一年级', name: '一5班', teacher: '王玥' },
  { grade: '二年级', name: '二1班', teacher: '阮素兰' },
  { grade: '二年级', name: '二2班', teacher: '周璇' },
  { grade: '二年级', name: '二3班', teacher: '方学芹' },
  { grade: '二年级', name: '二4班', teacher: '李梅' },
  { grade: '二年级', name: '二5班', teacher: '王丹' },
  { grade: '二年级', name: '二6班', teacher: '王秀萍' },
  { grade: '三年级', name: '三1班', teacher: '汪亦可' },
  { grade: '三年级', name: '三2班', teacher: '黄欣格' },
  { grade: '三年级', name: '三3班', teacher: '王丽' },
  { grade: '三年级', name: '三4班', teacher: '康倩' },
  { grade: '三年级', name: '三5班', teacher: '姬紫莹' },
  { grade: '四年级', name: '四1班', teacher: '王楠' },
  { grade: '四年级', name: '四2班', teacher: '代紫薇' },
  { grade: '四年级', name: '四3班', teacher: '沈崇珺' },
  { grade: '四年级', name: '四4班', teacher: '田丽' },
  { grade: '四年级', name: '四5班', teacher: '胡晨晨' },
  { grade: '五年级', name: '五1班', teacher: '张枫' },
  { grade: '五年级', name: '五2班', teacher: '朱孝方' },
  { grade: '五年级', name: '五3班', teacher: '张玉玉' },
  { grade: '五年级', name: '五4班', teacher: '高星琦' },
  { grade: '五年级', name: '五5班', teacher: '彭春久' },
  { grade: '六年级', name: '六1班', teacher: '杨玉霜' },
  { grade: '六年级', name: '六2班', teacher: '张俊礼' },
  { grade: '六年级', name: '六3班', teacher: '阮鹂' },
  { grade: '六年级', name: '六4班', teacher: '杨朵朵' },
  { grade: '六年级', name: '六5班', teacher: '戴卉' },
  { grade: '六年级', name: '六6班', teacher: '耿全福' },
  { grade: '六年级', name: '六7班', teacher: '王梅' },
  { grade: '六年级', name: '六8班', teacher: '鲁晓芳' },
]

const GRADE_ORDER = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']
const SURNAMES = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜'
const GIVEN = ['子轩', '雨桐', '浩然', '欣怡', '宇轩', '梓涵', '思远', '若曦', '俊杰', '梦琪', '嘉豪', '诗涵']

/** 读取 settings 键值（表缺失时返回 undefined） */
async function getSetting(db: DbAdapter, key: string): Promise<string | undefined> {
  try {
    const r = await db.prepare('SELECT value FROM settings WHERE key=?').get(key) as any
    return r?.value
  } catch {
    return undefined
  }
}

/** 写入 settings 键值（幂等 UPSERT，兼容 SQLite / Postgres） */
async function setSetting(db: DbAdapter, key: string, value: string): Promise<void> {
  try {
    await db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value)
  } catch {
    // 迁移标记写入失败不阻断主流程；下次冷启动会重跑迁移（仍幂等）
  }
}

/**
 * 副班主任岗位迁移的完成标记。Postgres 下 ensureDeputySupport 每次冷启动都会执行
 * 多条 ALTER TABLE（DROP/ADD CONSTRAINT，持 ACCESS EXCLUSIVE 锁）；并发冷启动会互相锁等待，
 * 导致部分请求 500/503。用 settings 标记记录迁移已完成，之后冷启动直接跳过 DDL。
 */
const MIGRATION_DEPUTY_KEY = 'mig_deputy_support_v1'
/** 数据库已完成初始化/迁移的全局标记（settings 键）。存在即跳过 ensureSeed 全部开销。 */
const SEEDED_KEY = 'db_seeded_v1'
/** 角色身份唯一索引迁移标记。 */
const ROLE_INDEX_KEY = 'role_assignment_indexes_v1'
/** 教师归属（records.target_teacher_user_id / source_record_id）迁移标记。 */
const TEACHER_TARGET_KEY = '{{SECRET_zhcnfgnp}}'
/** 文明礼仪监督员管理员（supervisor_manager）角色枚举迁移标记。 */
const SUPERVISOR_MANAGER_KEY = '{{SECRET_kbflj7ep}}'

/**
 * 文明礼仪监督员管理员（supervisor_manager）角色迁移（幂等）：
 * users.role / user_roles.role 的 CHECK 约束里加入 'supervisor_manager'。
 * 旧库的 CHECK 不含该值时写入会失败，所以必须跑一次（用 settings 标记控制，只执行一次）。
 * 兼容 SQLite 与 Postgres。
 */
async function ensureSupervisorManagerRole(db: DbAdapter) {
  if (await getSetting(db, SUPERVISOR_MANAGER_KEY) === '1') return
  try {
    if (db.mode === 'postgres') {
      // 约束名固定为 <table>_role_check（见 ensureDeputySupport）
      for (const [table, cname] of [['users', 'users_role_check'], ['user_roles', 'user_roles_role_check']] as const) {
        await db.exec(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${cname}`)
        await db.exec(`ALTER TABLE ${table} ADD CONSTRAINT ${cname} CHECK (role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager'))`)
      }
    } else {
      const tblSql = async (name: string): Promise<string> => {
        const r = await db.prepare('SELECT sql FROM sqlite_master WHERE type=? AND name=?').get('table', name) as any
        return r?.sql || ''
      }
      if (!(await tblSql('users')).includes('supervisor_manager')) {
        await db.exec('PRAGMA foreign_keys=OFF')
        try {
          await db.exec(`CREATE TABLE users__new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
            grade_id INTEGER REFERENCES grades(id),
            class_id INTEGER REFERENCES classes(id),
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
          )`)
          await db.exec(`INSERT INTO users__new(id,account,password_hash,name,role,grade_id,class_id,active,created_at)
            SELECT id,account,password_hash,name,role,grade_id,class_id,active,created_at FROM users`)
          await db.exec('DROP TABLE users')
          await db.exec('ALTER TABLE users__new RENAME TO users')
        } finally {
          await db.exec('PRAGMA foreign_keys=ON')
        }
      }
      if (!(await tblSql('user_roles')).includes('supervisor_manager')) {
        await db.exec('PRAGMA foreign_keys=OFF')
        try {
          await db.exec(`CREATE TABLE user_roles__new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
            grade_id INTEGER REFERENCES grades(id),
            class_id INTEGER REFERENCES classes(id),
            enabled INTEGER NOT NULL DEFAULT 1,
            is_primary INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
          )`)
          await db.exec(`INSERT INTO user_roles__new(id,user_id,role,grade_id,class_id,enabled,is_primary,created_at)
            SELECT id,user_id,role,grade_id,class_id,enabled,is_primary,created_at FROM user_roles`)
          await db.exec('DROP TABLE user_roles')
          await db.exec('ALTER TABLE user_roles__new RENAME TO user_roles')
          await db.exec('CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id)')
        } finally {
          await db.exec('PRAGMA foreign_keys=ON')
        }
      }
    }
    await setSetting(db, SUPERVISOR_MANAGER_KEY, '1')
  } catch {
    // 瞬时失败忽略：DDL 幂等，下次冷启动重试；不阻断本次请求。
  }
}

async function ensureRoleAssignmentIndexes(db: DbAdapter) {
  if (await getSetting(db, ROLE_INDEX_KEY) === '1') return
  // 注意：getSetting 会吞掉瞬时错误返回 undefined；若因此误判「未建索引」而在抖动期跑 DDL，
  // 容易再次抛错并把 _seedDone 打成 rejected、成批 500。这里 DDL 全部带 IF NOT EXISTS 幂等，
  // 且失败不向上抛（下次冷启动重试即可），避免污染并发请求。
  try {
    await db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_enabled_primary
        ON user_roles(user_id) WHERE enabled=1 AND is_primary=1
    `)
    await db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_enabled_identity
        ON user_roles(user_id, role, COALESCE(grade_id, 0), COALESCE(class_id, 0))
        WHERE enabled=1
    `)
    await setSetting(db, ROLE_INDEX_KEY, '1')
  } catch {
    // 瞬时失败忽略：索引 DDL 幂等，下次冷启动会重试；不阻断本次请求。
  }
}

async function ensureSeed(db: DbAdapter) {
  _seeding = true
  try {
  // 教师归属列（records.target_teacher_user_id / source_record_id）迁移：即便库已 seed 完成，
  // 已有历史库也需要补列，故放在 seeded 短路之前，单独用标记控制。
  await ensureTeacherTargetColumns(db)
  // 文明礼仪监督员管理员角色（users/user_roles 的 role CHECK 加入 supervisor_manager）：
  // 同样放在 seeded 短路之前，旧库也要跑一次（幂等，settings 标记控制）。
  await ensureSupervisorManagerRole(db)
  // 快速短路：数据库已初始化/迁移完成（settings 标记存在）时，直接返回，
  // 不再执行任何 DDL 或初始化查询。这使每次冷启动的开销降到「一次 settings 查询」以内，
  // 避免并发冷启动时重复 DDL 持锁 / 大量初始查询导致的 500/503（Worker CPU 超限、行锁竞争）。
  const seeded = await getSetting(db, SEEDED_KEY)
  if (seeded === '1') {
    await ensureRoleAssignmentIndexes(db)
    return
  }

  // 兼容性迁移：副班主任岗位（新增 classes.deputy_head_teacher_user_id 与角色枚举），幂等
  const deputyDone = await getSetting(db, MIGRATION_DEPUTY_KEY)
  if (deputyDone !== '1') {
    await ensureDeputySupport(db)
    await setSetting(db, MIGRATION_DEPUTY_KEY, '1')
  }
  const c = (await db.prepare('SELECT COUNT(*) c FROM grades').get() as any)?.c
  if (Number(c) > 0) {
    await ensureDemoStaff(db)
    await ensureUserRoles(db)
    await ensureRoleAssignmentIndexes(db)
    await setSetting(db, SEEDED_KEY, '1')
    return
  }
  if (db.mode === 'postgres') {
    throw createError({
      statusCode: 503,
      statusMessage: '生产数据库尚未初始化，请先执行受控数据迁移',
    })
  }

  const gradeIdMap: Record<string, number> = {}
  for (const g of GRADE_ORDER) {
    const r = await db.prepare('INSERT INTO grades(name) VALUES(?)').run(g)
    gradeIdMap[g] = r.lastInsertRowid
  }

  const classIdMap: Record<string, number> = {}
  for (const c of CLASS_DEFS) {
    const r = await db.prepare('INSERT INTO classes(name, grade_id) VALUES(?,?)').run(c.name, gradeIdMap[c.grade])
    classIdMap[c.name] = r.lastInsertRowid
  }

  const gradeCode: Record<string, string> = { 一年级: '1', 二年级: '2', 三年级: '3', 四年级: '4', 五年级: '5', 六年级: '6' }
  let seedIdx = 0
  for (const c of CLASS_DEFS) {
    const gcode = gradeCode[c.grade]
    const bnum = String(parseInt(c.name.match(/(\d+)班/)![1], 10)).padStart(2, '0')
    for (let i = 1; i <= 3; i++) {
      const sno = `${gcode}${bnum}${String(i).padStart(2, '0')}`
      const sname = SURNAMES[seedIdx % SURNAMES.length] + GIVEN[(seedIdx * 7 + i) % GIVEN.length]
      await db.prepare('INSERT INTO students(student_no,name,class_id) VALUES(?,?,?)').run(sno, sname, classIdMap[c.name])
      seedIdx++
    }
  }

  const insUser = 'INSERT INTO users(account,password_hash,name,role,grade_id,class_id) VALUES(?,?,?,?,?,?)'
  await db.prepare(insUser).run('admin', await hashPassword('admin123'), '系统管理员', 'admin', null, null)
  await db.prepare(insUser).run('principal', await hashPassword('123456'), '校长', 'principal', null, null)
  await db.prepare(insUser).run('moral', await hashPassword('123456'), '德育主任', 'moral_director', null, null)
  for (let i = 0; i < GRADE_ORDER.length; i++) {
    await db.prepare(insUser).run(`g${i + 1}`, await hashPassword('123456'), `${GRADE_ORDER[i]}年级主任`, 'grade_director', gradeIdMap[GRADE_ORDER[i]], null)
  }
  await db.prepare(insUser).run('s1001', await hashPassword('123456'), '学生检查员-示例', 'student', gradeIdMap['一年级'], classIdMap['一1班'])
  await ensureDemoStaff(db)

  for (const r of RULE_DEFS) {
    await db.prepare('INSERT INTO rule_items(name,type,default_score,category) VALUES(?,?,?,?)').run(r.name, 'subtract', r.score, r.category)
  }

  const rules = await db.prepare('SELECT id,name,default_score FROM rule_items').all() as any[]
  const byName = (n: string) => rules.find((r) => r.name === n)
  const gdIds = await db.prepare("SELECT id, grade_id FROM users WHERE role='grade_director'").all() as any[]
  const gdOfGrade = (gid: number) => (gdIds.find((u) => u.grade_id === gid) || gdIds[0]).id
  const demoClasses = ['一1班', '一2班', '二1班', '三1班', '四1班', '五1班', '六1班']
  const demoDims = ['卫生', '三操', '课间', '仪容仪表', '两休']
  for (let ci = 0; ci < demoClasses.length; ci++) {
    const cn = demoClasses[ci]
    const cls = CLASS_DEFS.find((x) => x.name === cn)!
    const dim = byName(demoDims[ci % demoDims.length])!
    const deduct = (ci % 3) + 1
    await db.prepare('INSERT INTO records(class_id,student_id,rule_item_id,type,score,reason,recorder_user_id,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(classIdMap[cn], null, dim.id, 'subtract', -deduct, `${dim.name}扣${deduct}分`, gdOfGrade(gradeIdMap[cls.grade]), shanghaiNow(new Date(Date.now() - (ci % 4) * 86400000)))
  }
  await ensureUserRoles(db)
  await setSetting(db, SEEDED_KEY, '1')
  } finally {
    _seeding = false
  }
}
/**
 * 副班主任岗位兼容迁移（幂等）：
 * - classes 表新增 deputy_head_teacher_user_id 列（若不存在）
 * - users.role / user_roles.role 的 CHECK 约束放开到包含 deputy_head_teacher
 * 兼容 SQLite 与 Postgres。
 */
/**
 * 教师归属兼容迁移（幂等）：
 * - records 表新增 target_teacher_user_id 列（该记录归属的教师；空=班级记录）
 * - records 表新增 source_record_id 列（教师记录指向其来源班级记录，用于撤销连带）
 * - 建索引以便按教师聚合与按来源查找
 * 兼容 SQLite 与 Postgres。用 settings 标记避免每次冷启动重复 DDL。
 */
async function ensureTeacherTargetColumns(db: DbAdapter) {
  if (await getSetting(db, TEACHER_TARGET_KEY) === '1') return
  try {
    if (db.mode === 'postgres') {
      await db.exec('ALTER TABLE records ADD COLUMN IF NOT EXISTS target_teacher_user_id INTEGER')
      await db.exec('ALTER TABLE records ADD COLUMN IF NOT EXISTS source_record_id INTEGER')
    } else {
      const cols = await db.prepare('PRAGMA table_info(records)').all() as any[]
      const has = (name: string) => (cols || []).some((c: any) => c.name === name)
      if (!has('target_teacher_user_id')) {
        await db.exec('ALTER TABLE records ADD COLUMN target_teacher_user_id INTEGER')
      }
      if (!has('source_record_id')) {
        await db.exec('ALTER TABLE records ADD COLUMN source_record_id INTEGER')
      }
    }
    await db.exec('CREATE INDEX IF NOT EXISTS idx_records_teacher ON records(target_teacher_user_id)')
    await db.exec('CREATE INDEX IF NOT EXISTS idx_records_source ON records(source_record_id)')
    await setSetting(db, TEACHER_TARGET_KEY, '1')
  } catch {
    // 瞬时失败忽略：DDL 幂等，下次冷启动重试；不阻断本次请求。
  }
}

async function ensureDeputySupport(db: DbAdapter) {
  if (db.mode === 'postgres') {
    await db.exec('ALTER TABLE classes ADD COLUMN IF NOT EXISTS deputy_head_teacher_user_id INTEGER')
    // 重建两条 CHECK 约束，加入 deputy_head_teacher（约束名固定为 <table>_role_check）
    for (const [table, cname] of [['users', 'users_role_check'], ['user_roles', 'user_roles_role_check']] as const) {
      await db.exec(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${cname}`)
      await db.exec(`ALTER TABLE ${table} ADD CONSTRAINT ${cname} CHECK (role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager'))`)
    }
    return
  }
  // SQLite：检查列是否存在，不存在则 ALTER TABLE ADD COLUMN
  const cols = await db.prepare('PRAGMA table_info(classes)').all() as any[]
  const hasCol = (cols || []).some((c: any) => c.name === 'deputy_head_teacher_user_id')
  if (!hasCol) {
    await db.exec('ALTER TABLE classes ADD COLUMN deputy_head_teacher_user_id INTEGER')
  }
  // SQLite 无法直接修改 CHECK 约束。旧库的 CHECK 若不含新角色，写入 deputy_head_teacher 会失败。
  // 采用标准做法：新建放开了 CHECK 的表 → 拷贝数据 → 删旧表 → 改名（幂等，仅当旧 CHECK 缺少新角色时执行）。
  const tblSql = async (name: string): Promise<string> => {
    const r = await db.prepare('SELECT sql FROM sqlite_master WHERE type=? AND name=?').get('table', name) as any
    return r?.sql || ''
  }
  const usersSql = await tblSql('users')
  if (usersSql && usersSql.includes('head_teacher') && !usersSql.includes('deputy_head_teacher')) {
    await db.exec('PRAGMA foreign_keys=OFF')
    try {
      await db.exec(`CREATE TABLE users__new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
        grade_id INTEGER REFERENCES grades(id),
        class_id INTEGER REFERENCES classes(id),
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`)
      await db.exec(`INSERT INTO users__new(id,account,password_hash,name,role,grade_id,class_id,active,created_at)
        SELECT id,account,password_hash,name,role,grade_id,class_id,active,created_at FROM users`)
      await db.exec('DROP TABLE users')
      await db.exec('ALTER TABLE users__new RENAME TO users')
    } finally {
      await db.exec('PRAGMA foreign_keys=ON')
    }
  }
  const urSql = await tblSql('user_roles')
  if (urSql && urSql.includes('head_teacher') && !urSql.includes('deputy_head_teacher')) {
    await db.exec('PRAGMA foreign_keys=OFF')
    try {
      await db.exec(`CREATE TABLE user_roles__new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
        grade_id INTEGER REFERENCES grades(id),
        class_id INTEGER REFERENCES classes(id),
        enabled INTEGER NOT NULL DEFAULT 1,
        is_primary INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`)
      await db.exec(`INSERT INTO user_roles__new(id,user_id,role,grade_id,class_id,enabled,is_primary,created_at)
        SELECT id,user_id,role,grade_id,class_id,enabled,is_primary,created_at FROM user_roles`)
      await db.exec('DROP TABLE user_roles')
      await db.exec('ALTER TABLE user_roles__new RENAME TO user_roles')
      await db.exec('CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id)')
    } finally {
      await db.exec('PRAGMA foreign_keys=ON')
    }
  }
}

/**
 * 多身份迁移（幂等）：确保 user_roles 表存在；空表且 users 有数据时按 users 字段导入主身份。
 * - 兼容已有库：表已存在或已有身份数据则完全跳过导入，不覆盖用户手工维护的身份。
 * - 不删除 users.role，保留旧字段用于兼容与回退。
 */
async function ensureUserRoles(db: DbAdapter) {
  const ddl = db.mode === 'postgres'
    ? `CREATE TABLE IF NOT EXISTS user_roles (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
        grade_id INTEGER REFERENCES grades(id),
        class_id INTEGER REFERENCES classes(id),
        enabled INTEGER NOT NULL DEFAULT 1,
        is_primary INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'))
      )`
    : `CREATE TABLE IF NOT EXISTS user_roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
        grade_id INTEGER REFERENCES grades(id),
        class_id INTEGER REFERENCES classes(id),
        enabled INTEGER NOT NULL DEFAULT 1,
        is_primary INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`
  await db.exec(ddl)
  if (db.mode === 'postgres') {
    await db.exec('CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id)')
  }

  const count = Number((await db.prepare('SELECT COUNT(*) c FROM user_roles').get() as any)?.c ?? 0)
  if (count > 0) return

  const users = await db.prepare('SELECT id,role,grade_id,class_id FROM users').all() as any[]
  for (const u of users) {
    await db.prepare('INSERT INTO user_roles(user_id,role,grade_id,class_id,enabled,is_primary) VALUES(?,?,?,?,1,1)')
      .run(u.id, u.role, u.grade_id ?? null, u.class_id ?? null)
  }
}

/** 确保演示用校级账号存在（seed 只在空库执行） */
async function ensureDemoStaff(db: DbAdapter) {
  // 演示账号已按用户要求全部删除：不再自动补建 principal/moral 等演示账号。
  // 保留函数签名以兼容既有调用点（幂等、无副作用）。
  void db
}
