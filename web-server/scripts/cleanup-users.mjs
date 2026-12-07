// 一次性数据整理：删除演示账号，按用户要求配置 11 个账号（admin + 10 名校级/中层）
// 直接用 Node 内置 node:sqlite (DatabaseSync)，与项目 db.ts 保持一致；密码用项目 bcryptjs。
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
const require = createRequire(import.meta.url)
const bcrypt = require('bcryptjs')

const DB = 'data/deyu.db'
const db = new DatabaseSync(DB)
const hash = (p) => bcrypt.hashSync(p, 10)

const ADMIN_PWD = 'q1234567'
const DEFAULT_PWD = '123456'

const one = (sql, ...p) => db.prepare(sql).get(...p)
const gradeId = (name) => name ? (one('SELECT id FROM grades WHERE name=?', name)?.id ?? null) : null
const classId = (name) => name ? (one('SELECT id FROM classes WHERE name=?', name)?.id ?? null) : null

// 1) 删除演示账号
const demoAccounts = ['g1','g2','g3','g4','g5','g6','s1001','principal','moral','ht101']
const demoIds = db.prepare(`SELECT id FROM users WHERE account IN (${demoAccounts.map(()=>'?').join(',')})`).all(...demoAccounts).map(r => Number(r.id))
for (const id of demoIds) {
  db.prepare('DELETE FROM user_roles WHERE user_id=?').run(id)
  db.prepare('DELETE FROM users WHERE id=?').run(id)
}
console.log('deleted demo users:', demoIds)

// 2) admin 重置密码
db.prepare("UPDATE users SET password_hash=? WHERE account='admin'").run(hash(ADMIN_PWD))
console.log('admin validation reset to requested')

// 3) 目标人员
const staff = [
  { name: '翟滟',  account: '8178279', roles: [ { role: 'moral_director' }, { role: 'principal' } ] },
  { name: '成成',  account: '8179507', roles: [ { role: 'moral_director' }, { role: 'grade_director', grade: '五年级' } ] },
  { name: '巨迪',  account: '8202929', roles: [ { role: 'moral_director' } ] },
  { name: '杨玉霜', account: '8187857', roles: [ { role: 'moral_director' }, { role: 'grade_director', grade: '六年级' }, { role: 'head_teacher', className: '六1班' } ] },
  { name: '阮素兰', account: '8186910', roles: [ { role: 'moral_director' }, { role: 'grade_director', grade: '二年级' }, { role: 'head_teacher', className: '二1班' } ] },
  { name: '郝思嘉', account: '8193876', roles: [ { role: 'grade_director', grade: '一年级' }, { role: 'head_teacher', className: '一2班' } ] },
  { name: '康倩',  account: '8180306', roles: [ { role: 'grade_director', grade: '三年级' }, { role: 'head_teacher', className: '三4班' } ] },
  { name: '王楠',  account: '8195036', roles: [ { role: 'grade_director', grade: '四年级' }, { role: 'head_teacher', className: '四1班' } ] },
  { name: '周翠芝', account: '8177053', roles: [ { role: 'principal' } ] },
  { name: '朱耕云', account: '8177962', roles: [ { role: 'principal' } ] },
]

db.exec('BEGIN')
try {
  for (const s of staff) {
    let u = one('SELECT id FROM users WHERE account=?', s.account)
    if (!u) {
      const info = db.prepare('INSERT INTO users(account,password_hash,name,role,grade_id,class_id) VALUES(?,?,?,?,?,?)')
        .run(s.account, hash(DEFAULT_PWD), s.name, s.roles[0].role, gradeId(s.roles[0].grade), null)
      u = { id: Number(info.lastInsertRowid) }
      console.log('created', s.name, s.account)
    } else {
      db.prepare('UPDATE users SET name=?, role=?, grade_id=? WHERE id=?')
        .run(s.name, s.roles[0].role, gradeId(s.roles[0].grade), Number(u.id))
      console.log('exists -> update roles:', s.name, s.account)
    }
    db.prepare('DELETE FROM user_roles WHERE user_id=?').run(Number(u.id))
    s.roles.forEach((r, idx) => {
      db.prepare('INSERT INTO user_roles(user_id,role,grade_id,class_id,enabled,is_primary) VALUES(?,?,?,?,1,?)')
        .run(Number(u.id), r.role, gradeId(r.grade), classId(r.className), idx === 0 ? 1 : 0)
    })
  }
  db.exec('COMMIT')
  console.log('staff configured')
} catch (e) {
  db.exec('ROLLBACK')
  console.error('ROLLED BACK', e)
  process.exit(1)
}
