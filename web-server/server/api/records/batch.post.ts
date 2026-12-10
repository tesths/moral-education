import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { isSchoolWide } from '~~/server/utils/access'
import { normalizeRecordDate } from '~~/server/utils/recordDate'
import { scoreError } from '~~/server/utils/score'
import { resolveTeacherTargets, computeRecordSignedScore, isTeacherScopedRole } from '~~/server/utils/teacherTarget'

/**
 * 批量录入（加分/扣分），支持两种入口：
 *
 * 1) 逐班独立（推荐，当前页面使用）：
 *    body: { grade_id, entries: [{ class_id, type, score, rule_item_id?, custom_rule_name?, reason? }], date? }
 *    逐条校验：班级必须属于目标年级、分值 > 0、类型合法、项目存在、自定义项目名合法；事务一次性插入。
 *
 * 2) 旧版整年级统一（兼容旧 E2E / 旧调用）：
 *    body: { grade_id, type, score, rule_item_id?, overall_reason?, class_reasons?, date? }
 *
 * 权限：德育主任可指定任意年级；年级主任仅限本年级；其他角色 403。
 */
export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'grade_director', 'moral_director')
  const body = await readBody(event)

  const grade_id = Number(body?.grade_id)
  if (!grade_id) throw createError({ statusCode: 400, statusMessage: '请选择年级' })

  const db = await getDb(event)
  const grade = await db.prepare('SELECT * FROM grades WHERE id=?').get(grade_id) as any
  if (!grade) throw createError({ statusCode: 400, statusMessage: '年级不存在' })

  if (!isSchoolWide(user) && user.role === 'grade_director' && user.grade_id !== grade_id) {
    throw createError({ statusCode: 403, statusMessage: '无权操作该年级' })
  }

  const recordDate = normalizeRecordDate(body?.date)
  const useEntries = Array.isArray(body?.entries)
  const entries: any[] = useEntries ? body.entries : []

  const payload: {
    class_id: number
    type: 'add' | 'subtract'
    score: number
    rule_item_id: number | null
    custom_rule_name: string | null
    reason: string | null
  }[] = []

  function parseRuleId(raw: any): number | null {
    if (!raw) return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  }

  function parseCustomName(raw: any): string | null {
    if (raw === undefined || raw === null) return null
    const s = String(raw).trim()
    if (!s) return null
    if (s.length > 100) throw createError({ statusCode: 400, statusMessage: '自定义项目名不能超过100字' })
    return s
  }

  async function assertRuleExists(rule_item_id: number | null) {
    if (!rule_item_id) return
    const ri = await db.prepare('SELECT id FROM rule_items WHERE id=?').get(rule_item_id)
    if (!ri) throw createError({ statusCode: 400, statusMessage: '扣分项不存在' })
  }

  // 该年级班级（含正副班主任），用于解析教师归属；两种入口都填到此处，供后续写教师记录复用
  let gradeClasses: any[] = []

  if (useEntries) {
    if (entries.length === 0) return { count: 0, grade_id, ids: [], teacher_record_ids: [], teacher_count: 0 }

    gradeClasses = await db.prepare('SELECT id,name,head_teacher_user_id,deputy_head_teacher_user_id FROM classes WHERE grade_id=?').all(grade_id) as any[]
    const validClassIds = new Set(gradeClasses.map((c) => c.id))

    for (let i = 0; i < entries.length; i++) {
      const raw = entries[i]
      const label = `第 ${i + 1} 条`
      const class_id = Number(raw?.class_id)
      const type = raw?.type
      const rawScore = raw?.score
      const rule_item_id = parseRuleId(raw?.rule_item_id)
      const custom_rule_name = parseCustomName(raw?.custom_rule_name)
      const reason = raw?.reason ? String(raw.reason).trim() || null : null

      if (!Number.isFinite(class_id) || !validClassIds.has(class_id)) {
        throw createError({ statusCode: 400, statusMessage: `${label}：班级不属于目标年级` })
      }
      if (!['add', 'subtract'].includes(type)) {
        throw createError({ statusCode: 400, statusMessage: `${label}：类型非法` })
      }
      const scoreErr = scoreError(rawScore, { required: true })
      if (scoreErr) {
        throw createError({ statusCode: 400, statusMessage: `${label}：${scoreErr}` })
      }
      const score = Number(rawScore)
      await assertRuleExists(rule_item_id)

      payload.push({ class_id, type, score, rule_item_id, custom_rule_name, reason })
    }
  } else {
    const type = body?.type
    const rawScore = body?.score
    const rule_item_id = parseRuleId(body?.rule_item_id)
    const custom_rule_name = parseCustomName(body?.custom_rule_name)
    const overall_reason = body?.overall_reason ? String(body.overall_reason).trim() || null : null
    const class_reasons: Record<string, string> = body?.class_reasons && typeof body.class_reasons === 'object' ? body.class_reasons : {}

    if (!['add', 'subtract'].includes(type)) throw createError({ statusCode: 400, statusMessage: '类型非法' })
    const scoreErr = scoreError(rawScore, { required: true })
    if (scoreErr) throw createError({ statusCode: 400, statusMessage: scoreErr })
    const score = Number(rawScore)

    const classes = await db.prepare('SELECT id,name,head_teacher_user_id,deputy_head_teacher_user_id FROM classes WHERE grade_id=? ORDER BY id').all(grade_id) as any[]
    if (classes.length === 0) throw createError({ statusCode: 400, statusMessage: '该年级下暂无班级' })
    gradeClasses = classes
    await assertRuleExists(rule_item_id)

    for (const cls of classes) {
      const own = class_reasons[String(cls.id)]
      const perReason = own ? String(own).trim() : ''
      payload.push({
        class_id: cls.id,
        type,
        score,
        rule_item_id,
        custom_rule_name,
        reason: perReason || overall_reason,
      })
    }
  }

  const insertText = 'INSERT INTO records(class_id,student_id,rule_item_id,custom_rule_name,type,score,reason,recorder_user_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)'
  const queries = payload.map((item) => ({
    text: insertText,
    params: [
      item.class_id,
      null,
      item.rule_item_id,
      item.custom_rule_name,
      item.type,
      item.type === 'subtract' ? -item.score : item.score,
      item.reason,
      user.id,
      recordDate,
    ],
  }))

  const results = queries.length ? await db.transaction(queries) : []
  const ids = results.map((r) => Number(r.lastInsertRowid))

  // 年级主任 / 德育主任的加减分：为每个班级的正、副班主任各补一条教师记录。
  // 教师记录用 source_record_id 指向刚写入的班级记录，撤销班级记录时连带作废。
  const teacher_record_ids: number[] = []
  if (isTeacherScopedRole(user.role) && payload.length) {
    const classTeacherMap = new Map<any, any>()
    for (const c of gradeClasses) classTeacherMap.set(c.id, c)

    const teacherQueries: Array<{ text: string; params: any[] }> = []
    payload.forEach((item, idx) => {
      const cls = classTeacherMap.get(item.class_id)
      const targets = resolveTeacherTargets(cls)
      if (!targets.length) return
      const sourceId = ids[idx]
      const teacherScore = computeRecordSignedScore(item.type, item.score)
      for (const tid of targets) {
        teacherQueries.push({
          text: 'INSERT INTO records(class_id,student_id,rule_item_id,custom_rule_name,type,score,reason,recorder_user_id,created_at,target_teacher_user_id,source_record_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
          params: [
            item.class_id, null, item.rule_item_id, item.custom_rule_name,
            item.type, teacherScore, item.reason, user.id, recordDate, tid, sourceId,
          ],
        })
      }
    })
    if (teacherQueries.length) {
      const trResults = await db.transaction(teacherQueries)
      for (const tr of trResults) teacher_record_ids.push(Number(tr.lastInsertRowid))
    }
  }

  return { count: ids.length, grade_id, ids, teacher_record_ids, teacher_count: teacher_record_ids.length }
})
