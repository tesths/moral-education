// 将本地 SQLite（data/deyu.db）最终状态整表同步到 Neon（线上实际使用的库）。
// 单事务；按外键依赖顺序删除再插入（Neon 受限用户无法关闭 FK 触发，故用顺序解依赖）。
import { DatabaseSync } from 'node:sqlite'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { Pool } = require('/Users/tesths/Desktop/测试/德育系统/web-server/node_modules/pg')

const sqlite = new DatabaseSync('data/deyu.db')
const pgUrl = process.env.DATABASE_URL
if (!pgUrl) { console.error('no DATABASE_URL'); process.exit(1) }
const pool = new Pool({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } })
const ident = (s) => '"' + s.replace(/"/g, '""') + '"'

// 外键依赖：删除按子→父；插入按父→子
const DELETE_ORDER = ['records', 'user_roles', 'students', 'users', 'classes', 'grades', 'rule_items', 'settings']
const INSERT_ORDER = ['grades', 'classes', 'rule_items', 'settings', 'users', 'students', 'user_roles', 'records']
const SEQS = {
  grades: 'grades_id_seq', classes: 'classes_id_seq', students: 'students_id_seq',
  users: 'users_id_seq', user_roles: 'user_roles_id_seq', rule_items: 'rule_items_id_seq', records: 'records_id_seq',
}

;(async () => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    for (const name of DELETE_ORDER) await client.query(`DELETE FROM ${ident(name)}`)
    for (const name of INSERT_ORDER) {
      const cols = sqlite.prepare(`PRAGMA table_info(${name})`).all().map(r => r.name)
      const rows = sqlite.prepare(`SELECT ${cols.map(ident).join(',')} FROM ${name}`).all()
      for (const row of rows) {
        const vals = cols.map(c => row[c] === undefined ? null : row[c])
        const ph = cols.map((_, i) => '$' + (i + 1)).join(',')
        await client.query(`INSERT INTO ${ident(name)} (${cols.map(ident).join(',')}) VALUES (${ph})`, vals)
      }
      console.log(`synced ${name}: ${rows.length} rows`)
    }
    // 序列重置（父表先）
    for (const [name, seq] of Object.entries(SEQS)) {
      await client.query(`SELECT setval('${seq}', COALESCE((SELECT MAX(id) FROM ${ident(name)}), 1), (SELECT COUNT(*) FROM ${ident(name)}) > 0)`)
    }
    await client.query('COMMIT')
    console.log('DONE')
  } catch (e) {
    await client.query('ROLLBACK')
    console.error('ROLLED BACK:', e.message)
    process.exitCode = 1
  } finally {
    client.release()
    await pool.end()
  }
})()
