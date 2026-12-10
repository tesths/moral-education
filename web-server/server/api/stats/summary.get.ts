import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { classScopeFor } from '~~/server/utils/access'
import { rangeOf, parseRange } from '~~/server/utils/stats'

export default defineEventHandler(async (event) => {
  // H1：监督员 student 的 classScopeFor 为 null（全部班级），不得直接读取全校统计
  const user = await requireRole(event, 'admin', 'principal', 'moral_director', 'grade_director', 'head_teacher', 'deputy_head_teacher')
  const q = getQuery(event)
  // 默认：自然周（本周一~周日）。传 from 且 to 时按自定义区间；否则兼容旧的 period/ref 参数。
  const custom = parseRange(q.from as string | undefined, q.to as string | undefined)
  let from: string
  let to: string
  if (custom) {
    ;[from, to] = custom
  } else {
    const period = q.period === 'month' ? 'month' : 'week'
    ;[from, to] = rangeOf(period as any, q.ref as string | undefined)
  }

  const db = await getDb(event)
  // classes 与 grades 互不依赖，并行取回（Neon HTTP 每次查询一个往返，减少串行等待）
  const [allClasses, grades] = await Promise.all([
    db.prepare('SELECT id,grade_id FROM classes').all() as Promise<any[]>,
    db.prepare('SELECT id, name FROM grades ORDER BY id ASC').all() as Promise<any[]>,
  ])
  const scope = classScopeFor(user, allClasses)

  let classFilter = ''
  const params: any[] = [from, to]
  if (scope !== null) {
    if (scope.length === 0) return { from, to, rows: [], groups: [] }
    classFilter = ` AND c.id IN (${scope.map(() => '?').join(',')})`
    params.push(...scope)
  }

  // 保留原有全校合并排名（rows 的字段与 rank 语义不变），仅额外带出 grade_id
  const rows = await db.prepare(`
    SELECT c.id AS class_id, c.name AS class_name, c.grade_id AS grade_id, g.name AS grade_name,
      COALESCE(SUM(CASE WHEN r.type='add' THEN r.score ELSE 0 END),0) AS add_total,
      COALESCE(SUM(CASE WHEN r.type='subtract' THEN -r.score ELSE 0 END),0) AS sub_total,
      COALESCE(SUM(r.score),0) AS net_score,
      COUNT(r.id) AS record_count
    FROM classes c
    JOIN grades g ON g.id=c.grade_id
    LEFT JOIN records r ON r.class_id=c.id AND r.status='active'
        AND date(r.created_at) BETWEEN date(?) AND date(?)
    WHERE 1=1 ${classFilter}
    GROUP BY c.id, c.name, c.grade_id, g.name
    ORDER BY net_score DESC, add_total DESC`).all(...params) as any[]

  rows.forEach((r, i) => { r.rank = i + 1 })

  // 按 grades 表 id 升序（一年级→六年级）分组，组内按净分独立排名（rank 从 1 开始）
  const groups = grades
    .map((grade) => {
      const groupRows = rows
        .filter((r) => r.grade_id === grade.id)
        .sort((a, b) => b.net_score - a.net_score || b.add_total - a.add_total || a.class_id - b.class_id)
        .map((r, i) => ({ ...r, rank: i + 1 }))
      return { grade_id: grade.id, grade_name: grade.name, rows: groupRows }
    })
    .filter((g) => g.rows.length > 0)

  return { from, to, rows, groups }
})
