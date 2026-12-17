/**
 * 文明礼仪监督员管理员（supervisor_manager）角色枚举迁移的单测（SQLite 路径）。
 *
 * 旧库的 users.role / user_roles.role 的 CHECK 约束不含 supervisor_manager，直接写入会失败。
 * ensureSeed 里的 ensureSupervisorManagerRole() 会在 seeded 短路之前跑一次（幂等、settings 标记）。
 * 这里用临时 sqlite 文件模拟“旧库”——重建两张表为旧 CHECK、删掉迁移标记——再 getDb() 应完成迁移。
 */
import { describe, it, expect, vi, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'

const dir = mkdtempSync(join(tmpdir(), 'deyu-mig-'))
const dbPath = join(dir, 'mig.db')
process.env.DEYU_DB = dbPath

describe('supervisor_manager role migration (sqlite)', () => {
  // 只有非 Postgres 环境才跑（unit 默认没有 DATABASE_URL）
  const skip = !!process.env.DATABASE_URL

  it('全新库的 CHECK 约束已包含 supervisor_manager', async () => {
    if (skip) return
    const { getDb } = await import('../../server/utils/db')
    const db = await getDb()
    const users: any = await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get()
    const roles: any = await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='user_roles'").get()
    expect(users.sql).toContain('supervisor_manager')
    expect(roles.sql).toContain('supervisor_manager')
  })

  it('旧库（CHECK 不含 supervisor_manager）→ getDb 后迁移为可写入该角色（幂等标记写入）', async () => {
    if (skip) return
    const { getDb, _resetDb } = await import('../../server/utils/db')
    await getDb()

    // 模拟旧库：用旧 CHECK 重建 users / user_roles，并删除迁移标记
    const raw = new DatabaseSync(dbPath)
    raw.exec('PRAGMA foreign_keys=OFF')
    raw.exec(`CREATE TABLE users__old (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student')),
      grade_id INTEGER REFERENCES grades(id),
      class_id INTEGER REFERENCES classes(id),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    )`)
    raw.exec('INSERT INTO users__old SELECT * FROM users')
    raw.exec('DROP TABLE users')
    raw.exec('ALTER TABLE users__old RENAME TO users')
    raw.exec(`CREATE TABLE user_roles__old (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student')),
      grade_id INTEGER REFERENCES grades(id),
      class_id INTEGER REFERENCES classes(id),
      enabled INTEGER NOT NULL DEFAULT 1,
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    )`)
    raw.exec('INSERT INTO user_roles__old SELECT * FROM user_roles')
    raw.exec('DROP TABLE user_roles')
    raw.exec('ALTER TABLE user_roles__old RENAME TO user_roles')
    raw.exec(`DELETE FROM settings WHERE key='{{SECRET_kbflj7ep}}'`)
    raw.close()

    _resetDb()

    const db = await getDb()
    const users: any = await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get()
    const roles: any = await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='user_roles'").get()
    expect(users.sql).toContain('supervisor_manager')
    expect(roles.sql).toContain('supervisor_manager')

    // 迁移后能真实写入 supervisor_manager 身份（旧 CHECK 会拒）
    const r: any = await db.prepare(
      "INSERT INTO user_roles(user_id, role, is_primary) VALUES(?, 'supervisor_manager', 0)",
    ).run(1)
    expect(r.lastInsertRowid).toBeGreaterThan(0)
    await db.prepare("DELETE FROM user_roles WHERE role='supervisor_manager'").run()
  })
})

afterAll(() => {
  try { rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
})
