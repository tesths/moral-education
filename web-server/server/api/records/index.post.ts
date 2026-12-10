import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { canRecordClass } from '~~/server/utils/access'
import { normalizeRecordDate } from '~~/server/utils/recordDate'
import { scoreError } from '~~/server/utils/score'
import { resolveTeacherTargets, computeRecordSignedScore, isTeacherScopedRole } from '~~/server/utils/teacherTarget'

export default defineEventHandler(async (event) => {
  // 监督员、年级主任、德育主任可录入；管理员与校长不参与加减分
  const user = await requireRole(event, 'student', 'grade_director', 'moral_director')
  const body = await readBody(event)
  const class_id = Number(body?.class_id)
  const type = body?.type
  const rawScore = body?.score
  const student_id = body?.student_id ? Number(body.student_id) : null
  const rule_item_id = body?.rule_item_id ? Number(body.rule_item_id) : null
  // 自定义项目名：trim 后为空则视为未填写（存 null）
  const customRuleName = body?.custom_rule_name ? String(body.custom_rule_name).trim() : ''
  const custom_rule_name = customRuleName || null
  const reason = body?.reason ? String(body.reason).trim() || null : null
  const recordDate = normalizeRecordDate(body?.date)

  if (!class_id) throw createError({ statusCode: 400, statusMessage: '请选择班级' })
  if (!['add', 'subtract'].includes(type)) throw createError({ statusCode: 400, statusMessage: '类型非法' })
  const scoreErr = scoreError(rawScore, { required: true })
  if (scoreErr) throw createError({ statusCode: 400, statusMessage: scoreErr })
  const score = Number(rawScore)
  if (customRuleName.length > 100) throw createError({ statusCode: 400, statusMessage: '自定义项目名不能超过100字' })

  const db = await getDb(event)
  const cls = await db.prepare('SELECT * FROM classes WHERE id=?').get(class_id) as any
  if (!cls) throw createError({ statusCode: 400, statusMessage: '班级不存在' })
  // 年级主任只能操作本年级班级（与 canRecordClass 双重校验，防止权限工具改动引入回归）
  if (user.role === 'grade_director' && user.grade_id !== cls.grade_id) {
    throw createError({ statusCode: 403, statusMessage: '无权操作该年级班级' })
  }
  if (!canRecordClass(user, cls)) throw createError({ statusCode: 403, statusMessage: '无权操作该班级' })

  if (student_id) {
    const st = await db.prepare('SELECT * FROM students WHERE id=?').get(student_id) as any
    if (!st || st.class_id !== class_id) throw createError({ statusCode: 400, statusMessage: '学生不属于该班级' })
  }

  const signed = type === 'subtract' ? -score : score
  const r = await db
    .prepare('INSERT INTO records(class_id,student_id,rule_item_id,custom_rule_name,type,score,reason,recorder_user_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(class_id, student_id, rule_item_id, custom_rule_name, type, signed, reason, user.id, recordDate)
  const classRecordId = Number(r.lastInsertRowid)

  // 年级主任 / 德育主任的加减分：除班级记录外，再为班级每位正、副班主任各落一条教师记录，
  // 使加减分同时计入到正副班头上（班级统计仍只算班级记录，避免翻倍）。
  const teacher_record_ids: number[] = []
  if (isTeacherScopedRole(user.role)) {
    const targets = resolveTeacherTargets(cls)
    if (targets.length) {
      const teacherScore = computeRecordSignedScore(type as 'add' | 'subtract', score)
      const queries = targets.map((tid) => ({
        text: 'INSERT INTO records(class_id,student_id,rule_item_id,custom_rule_name,type,score,reason,recorder_user_id,created_at,target_teacher_user_id,source_record_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        params: [class_id, null, rule_item_id, custom_rule_name, type, teacherScore, reason, user.id, recordDate, tid, classRecordId],
      }))
      const results = await db.transaction(queries)
      for (const tr of results) teacher_record_ids.push(Number(tr.lastInsertRowid))
    }
  }

  return { id: classRecordId, teacher_record_ids }
})
