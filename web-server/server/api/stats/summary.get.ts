import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { classScopeFor } from '~~/server/utils/access'
import { rangeOf, parseRange } from '~~/server/utils/stats'

export default defineEventHandler(async (event) => {
  // H1：监督员 student 的 classScopeFor 为 null（全部班级），不得直接读取全校统计
  // supervisor_manager（文明礼仪监督员管理员）为只读角色：可查看统计（与校长同口径，全校）。
  const user = await requireRole(event, 'admin', 'principal', 'moral_director', 'grade_director', 'head_teacher', 'deputy_head_teacher', 'supervisor_manager')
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
    if (scope.length === 0) return { from, to, rows: [], groups: [], teacher_rows: [] }
    classFilter = ` AND c.id IN (${scope.map(() => '?').join(',')})`
    params.push(...scope)
  }

  // 班级排名：只统计「班级记录」（target_teacher_user_id 为空），避免年级主任加减分
  // 拆出的教师记录让班级分数翻倍。字段与 rank 语义保持不变，仅额外带出 grade_id。
  const rows = await db.prepare(`
    SELECT c.id AS class_id, c.name AS class_name, c.grade_id AS grade_id, g.name AS grade_name,
      COALESCE(SUM(CASE WHEN r.type='add' THEN r.score ELSE 0 END),0) AS add_total,
      COALESCE(SUM(CASE WHEN r.type='subtract' THEN -r.score ELSE 0 END),0) AS sub_total,
      COALESCE(SUM(r.score),0) AS net_score,
      COUNT(r.id) AS record_count
    FROM classes c
    JOIN grades g ON g.id=c.grade_id
    LEFT JOIN records r ON r.class_id=c.id AND r.status='active'
        AND r.target_teacher_user_id IS NULL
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

  // 教师视角：年级主任/德育主任的加减分落到班级正副班主任头上后，统计每位教师名下的加减分。
  // 以「班级」为基准 LEFT JOIN 教师记录：这样每个班的正、副班主任都会出现（无记录则为 0），
  // 便于工作台按「班级1→6，先正班再副班」完整展示。字段带 class_id/class_name 便于前端排序。
  let teacher_rows: any[] = []
  if (scope === null || scope.length > 0) {
    const teacherClassFilter = scope === null ? '' : ` AND c.id IN (${scope.map(() => '?').join(',')})`
    // 正班主任与副班主任各取一行（UNION ALL），岗位由班级列决定（head/deputy），
    // 不依赖 users.role 主身份，避免多身份用户岗位判定错乱。
    const branchSql = (teacherCol: string, roleExpr: string, orderExpr: string) => `
      SELECT c.${teacherCol} AS teacher_id, t.name AS teacher_name, ${roleExpr} AS teacher_role,
             ${orderExpr} AS role_order,
             c.id AS class_id, c.name AS class_name, c.grade_id AS grade_id, g.name AS grade_name,
             COALESCE(SUM(CASE WHEN r.type='add' THEN r.score ELSE 0 END),0) AS add_total,
             COALESCE(SUM(CASE WHEN r.type='subtract' THEN -r.score ELSE 0 END),0) AS sub_total,
             COALESCE(SUM(r.score),0) AS net_score,
             COUNT(r.id) AS record_count
      FROM classes c
      JOIN grades g ON g.id = c.grade_id
      JOIN users t ON t.id = c.${teacherCol}
      LEFT JOIN records r ON r.class_id = c.id AND r.status='active'
            AND r.target_teacher_user_id = c.${teacherCol}
            AND date(r.created_at) BETWEEN date(?) AND date(?)
      WHERE c.${teacherCol} IS NOT NULL${teacherClassFilter}
      GROUP BY c.${teacherCol}, t.name, c.id, c.name, c.grade_id, g.name`
    teacher_rows = await db.prepare(`
      SELECT * FROM (
        ${branchSql('head_teacher_user_id', "'head_teacher'", '0')}
        UNION ALL
        ${branchSql('deputy_head_teacher_user_id', "'deputy_head_teacher'", '1')}
      ) t
      ORDER BY grade_id ASC, class_id ASC, role_order ASC`).all(...[from, to, ...(scope === null ? [] : scope)], ...[from, to, ...(scope === null ? [] : scope)]) as any[]
  }
  // 组内按净分计算的排名（展示顺序仍按班级号+正副班由 SQL 排序结果保证）
  teacher_rows.forEach((r) => {
    const group = teacher_rows.filter((x) => x.grade_id === r.grade_id)
      .sort((a, b) => b.net_score - a.net_score || b.add_total - a.add_total || a.teacher_id - b.teacher_id)
    r.rank = group.findIndex((x) => x.teacher_id === r.teacher_id) + 1
  })

  return { from, to, rows, groups, teacher_rows }
})
