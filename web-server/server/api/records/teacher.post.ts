import { requireRole } from '~~/server/utils/session'
import { getDb } from '~~/server/utils/db'
import { canScoreTeachers } from '~~/server/utils/access'
import { normalizeRecordDate } from '~~/server/utils/recordDate'
import { scoreError } from '~~/server/utils/score'
import { resolveTeacherTargets, computeRecordSignedScore } from '~~/server/utils/teacherTarget'

/**
 * 给班级的「正/副班主任」直接加减分。
 *
 * 与「常规班级加减分」（落班级、再由系统派生到正副班）不同，本接口只写一条**教师记录**：
 *   target_teacher_user_id = 目标教师，source_record_id = null（不挂班级记录）。
 * 场景：年级主任/德育主任专门对某位正班或副班本人加分/扣分。
 *
 * body: { class_id, target_teacher_user_id, type, score, rule_item_id?, custom_rule_name?, reason?, date? }
 * 权限：年级主任（本年级）/德育主任（任意班级）。
 */
export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'grade_director', 'moral_director')
  const body = await readBody(event)
  const class_id = Number(body?.class_id)
  const targetId = Number(body?.target_teacher_user_id)
  const type = body?.type
  const rawScore = body?.score
  const rule_item_id = body?.rule_item_id ? Number(body.rule_item_id) : null
  const customRuleName = body?.custom_rule_name ? String(body.custom_rule_name).trim() : ''
  const custom_rule_name = customRuleName || null
  const reason = body?.reason ? String(body.reason).trim() || null : null
  const recordDate = normalizeRecordDate(body?.date)

  if (!class_id) throw createError({ statusCode: 400, statusMessage: '请选择班级' })
  if (!targetId) throw createError({ statusCode: 400, statusMessage: '请选择要加减分的教师' })
  if (!['add', 'subtract'].includes(type)) throw createError({ statusCode: 400, statusMessage: '类型非法' })
  const scoreErr = scoreError(rawScore, { required: true })
  if (scoreErr) throw createError({ statusCode: 400, statusMessage: scoreErr })
  const score = Number(rawScore)
  if (customRuleName.length > 100) throw createError({ statusCode: 400, statusMessage: '自定义项目名不能超过100字' })

  const db = await getDb(event)
  const cls = await db.prepare('SELECT * FROM classes WHERE id=?').get(class_id) as any
  if (!cls) throw createError({ statusCode: 400, statusMessage: '班级不存在' })
  if (!canScoreTeachers(user, cls)) throw createError({ statusCode: 403, statusMessage: '无权操作该班级的正副班加减分' })

  // 目标教师必须是该班的正班主任或副班主任
  const teacherIds = resolveTeacherTargets(cls)
  if (!teacherIds.includes(targetId)) {
    throw createError({ statusCode: 400, statusMessage: '该教师不是此班的正/副班主任' })
  }

  if (rule_item_id) {
    const ri = await db.prepare('SELECT id FROM rule_items WHERE id=?').get(rule_item_id)
    if (!ri) throw createError({ statusCode: 400, statusMessage: '项目不存在' })
  }

  const teacherScore = computeRecordSignedScore(type as 'add' | 'subtract', score)
  const r = await db
    .prepare('INSERT INTO records(class_id,student_id,rule_item_id,custom_rule_name,type,score,reason,recorder_user_id,created_at,target_teacher_user_id,source_record_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(class_id, null, rule_item_id, custom_rule_name, type, teacherScore, reason, user.id, recordDate, targetId, null)
  return { id: Number(r.lastInsertRowid), target_teacher_user_id: targetId }
})
