<template>
  <div class="rec">
    <div class="rec__body">
      <div v-if="loadError" class="rec-alert rec-alert--error">
        <span>{{ loadError }}</span>
        <button type="button" @click="reload">重试</button>
      </div>

      <!-- 左栏：检查对象 + 评分类型（平板横屏时与右侧评分项目并排） -->
      <div class="rec-col rec-col--left">
      <!-- 检查对象 -->
      <section class="rec-section">
        <div class="rec-section__head"><span class="rec-label">检查对象</span></div>
        <div class="rec-card">
          <div class="rec-row2">
            <label class="rec-field">
              <span class="rec-field__cap">年级</span>
              <select v-model="gradeId" class="rec-select" :disabled="grades.length === 0" data-testid="grade-select">
                <option value="" disabled>选择年级</option>
                <option v-for="g in grades" :key="g.id" :value="String(g.id)">{{ g.name }}</option>
              </select>
            </label>
            <label class="rec-field">
              <span class="rec-field__cap">班级</span>
              <select v-model="classId" class="rec-select" :disabled="!gradeId" data-testid="class-select">
                <option value="" disabled>{{ gradeId ? '选择班级' : '先选年级' }}</option>
                <option v-for="c in classItems" :key="c.id" :value="String(c.id)">{{ c.name }}</option>
              </select>
            </label>
          </div>
          <label class="rec-field">
            <span class="rec-field__cap">日期</span>
            <input v-model="date" type="date" class="rec-input" :max="today" data-testid="date-input" />
          </label>
        </div>
      </section>

      <!-- 评分类型 -->
      <section class="rec-section">
        <div class="rec-section__head"><span class="rec-label">评分类型</span></div>
        <div class="rec-segmented" role="tablist">
          <button
            type="button"
            class="rec-seg"
            :class="{ 'is-on is-danger': type === 'subtract' }"
            @click="setType('subtract')"
            data-testid="type-subtract"
          >➖ 扣分</button>
          <button
            type="button"
            class="rec-seg"
            :class="{ 'is-on is-success': type === 'add' }"
            @click="setType('add')"
            data-testid="type-add"
          >➕ 加分</button>
        </div>
      </section>
      </div>

      <!-- 右栏：评分项目 -->
      <div class="rec-col rec-col--right">
      <section class="rec-section">
        <div class="rec-section__head">
          <span class="rec-label">评分项目</span>
          <button type="button" class="rec-add" @click="addEntry" data-testid="add-entry">＋ 添加一项</button>
        </div>

        <div v-if="typeRules.length === 0" class="rec-alert">
          {{ type === 'add' ? '暂无加分项模板，请联系管理员在后台添加' : '暂无扣分项模板，请联系管理员在后台添加' }}
        </div>

        <div v-for="(e, idx) in entries" :key="e.key" class="rec-card rec-entry">
          <div class="rec-entry__head">
            <span class="rec-badge">{{ idx + 1 }}</span>
            <span class="rec-entry__title">项目</span>
            <button v-if="entries.length > 1" type="button" class="rec-del" @click="removeEntry(e.key)" aria-label="删除这一项">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
            </button>
          </div>

          <select class="rec-select" :value="e.ruleId" @change="onRuleChange(e.key, ($event.target as HTMLSelectElement).value)" data-testid="rule-select">
            <option value="" disabled>选择项目</option>
            <option v-for="r in ruleItems" :key="r.value" :value="r.value">{{ r.label }}</option>
          </select>

          <div class="rec-field">
            <span class="rec-field__cap">分值</span>
            <div class="rec-scores">
              <button
                v-for="lv in scoreLevels"
                :key="lv"
                type="button"
                class="rec-score"
                :class="[{ 'is-on': e.score === String(lv) }, type === 'add' ? 'is-success' : 'is-danger']"
                @click="updateEntry(e.key, { score: String(lv) })"
                :data-testid="`score-${idx}-${lv}`"
              >{{ lv }}</button>
            </div>
          </div>

          <label class="rec-field">
            <span class="rec-field__cap">理由（可选）</span>
            <input
              class="rec-input"
              :value="e.reason"
              @input="updateEntry(e.key, { reason: ($event.target as HTMLInputElement).value })"
              placeholder="如：走廊追逐打闹"
              maxlength="200"
            />
          </label>
        </div>
      </section>
      </div>
    </div>

    <!-- 底部提交条 -->
    <div class="rec-foot">
      <div v-if="validEntries.length" class="rec-foot__sum">
        已选 {{ validEntries.length }} 项 · 合计 {{ type === 'subtract' ? '-' : '+' }}{{ sumScore }} 分
      </div>
      <button
        type="button"
        class="rec-submit"
        :class="type === 'subtract' ? 'is-danger' : 'is-success'"
        :disabled="submitting"
        @click="submit"
        data-testid="submit-btn"
      >
        {{ submitting ? '提交中…' : `提交${type === 'subtract' ? '扣分' : '加分'}` }}
      </button>
    </div>

    <!-- 轻提示 -->
    <transition name="rec-toast">
      <div v-if="toastMsg" class="rec-toast" :class="toastOk ? 'is-ok' : 'is-err'">{{ toastMsg }}</div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { filterClassesForRole, studentGrades } from '~/composables/useAuthUtils'
import { SCORE_LEVELS } from '~/utils/score'

interface Entry { key: number; ruleId: string; score: string; reason: string }
let seq = 1
const newEntry = (): Entry => ({ key: seq++, ruleId: '', score: '', reason: '' })

const { token, user, api } = useAuth()
onMounted(reload)

const grades = ref<any[]>([])
const classes = ref<any[]>([])
const rules = ref<any[]>([])
const loadError = ref('')

const gradeId = ref('')
const classId = ref('')
const type = ref<'add' | 'subtract'>('subtract')
const date = ref('')
const entries = ref<Entry[]>([newEntry()])
const submitting = ref(false)

const toastMsg = ref('')
const toastOk = ref(false)
let toastTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(toastTimer))
function showToast(ok: boolean, msg: string) {
  toastOk.value = ok
  toastMsg.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastMsg.value = ''), 2600)
}

const today = (() => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
})()

const scoreLevels = SCORE_LEVELS

const typeRules = computed(() => rules.value.filter((r) => r.type === type.value))
const ruleItems = computed(() => typeRules.value.map((r) => ({
  value: String(r.id),
  label: r.default_score != null ? `${r.name}（${r.default_score}分）` : r.name,
})))
const classItems = computed(() => {
  const gid = Number(gradeId.value)
  return classes.value.filter((c) => !gid || c.grade_id === gid)
})
const validEntries = computed(() => entries.value.filter((e) => e.ruleId && Number(e.score) > 0))
const sumScore = computed(() => validEntries.value.reduce((s, e) => s + Math.abs(Number(e.score)), 0))

function normalizeDefault(raw: unknown): string {
  const n = Number(raw)
  return (SCORE_LEVELS as readonly number[]).includes(n) ? String(n) : ''
}
function onRuleChange(key: number, ruleId: string) {
  const rule = rules.value.find((r) => String(r.id) === ruleId)
  updateEntry(key, { ruleId, score: normalizeDefault(rule?.default_score) })
}
function updateEntry(key: number, patch: Partial<Entry>) {
  entries.value = entries.value.map((e) => (e.key === key ? { ...e, ...patch } : e))
}
function addEntry() {
  entries.value = [...entries.value, newEntry()]
}
function removeEntry(key: number) {
  if (entries.value.length <= 1) return
  entries.value = entries.value.filter((e) => e.key !== key)
}
function setType(v: 'add' | 'subtract') {
  if (type.value === v) return
  type.value = v
  // 切换类型清空项目/分值（不同类别项目不同）
  entries.value = entries.value.map((e) => ({ ...e, ruleId: '', score: '' }))
}

async function reload() {
  loadError.value = ''
  try {
    const [g, c, r] = await Promise.all([
      api<any[]>('/api/admin/grades'),
      api<any[]>('/api/admin/classes'),
      api<any[]>('/api/admin/rules?enabled=1'),
    ])
    // 监督员只能看到被授权的年级/班级
    const allowedGrades = studentGrades(user.value)
    grades.value = g.filter((x) => allowedGrades.includes(Number(x.id)))
    classes.value = filterClassesForRole(c, user.value)
    rules.value = r
    date.value = today
    if (grades.value.length) {
      gradeId.value = String(grades.value[0].id)
      const firstClass = classes.value.find((x) => Number(x.grade_id) === Number(gradeId.value))
      classId.value = firstClass ? String(firstClass.id) : ''
    }
  } catch (e: any) {
    loadError.value = e.message || '加载基础数据失败'
  }
}

watch(gradeId, () => {
  const opts = classItems.value
  if (!opts.some((c) => String(c.id) === classId.value)) classId.value = opts[0] ? String(opts[0].id) : ''
})

async function submit() {
  if (submitting.value) return
  if (!classId.value) { showToast(false, '请先选择班级'); return }
  const valid = validEntries.value
  if (valid.length === 0) { showToast(false, '请选择项目并选择分值'); return }
  const sessionToken = token.value
  const targetClass = Number(classId.value)
  const targetType = type.value
  const targetDate = date.value || undefined
  submitting.value = true
  let ok = 0
  let firstErr = ''
  const doneKeys = new Set<number>()
  for (const e of valid) {
    if (token.value !== sessionToken) break
    try {
      await api('/api/records', {
        method: 'POST',
        body: {
          class_id: targetClass,
          type: targetType,
          score: Math.abs(Number(e.score)),
          rule_item_id: Number(e.ruleId),
          custom_rule_name: null,
          reason: e.reason.trim() || null,
          date: targetDate,
        },
      })
      ok++
      doneKeys.add(e.key)
    } catch (err: any) {
      if (!firstErr) firstErr = err.message || '提交失败'
    }
  }
  submitting.value = false
  if (ok > 0) {
    showToast(true, `已提交 ${ok} 条${targetType === 'subtract' ? '扣分' : '加分'}`)
    // 保留成功之外的行；若全成功则重置一行
    const remain = entries.value.filter((e) => !doneKeys.has(e.key))
    entries.value = remain.length ? remain : [newEntry()]
  }
  if (firstErr) showToast(false, firstErr)
}
</script>

<style scoped>
.rec { display: flex; flex-direction: column; min-height: 100%; }
.rec__body { flex: 1; padding: 12px 14px 20px; display: flex; flex-direction: column; gap: 16px; }
/* 平板横屏（≥768px）：左栏检查对象+类型，右栏评分项目，两栏并排，顶部对齐 */
.rec-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
@media (min-width: 768px) {
  .rec__body {
    display: grid;
    grid-template-columns: minmax(300px, 360px) 1fr;
    align-items: start;
    gap: 16px;
    padding: 12px 16px 16px;
  }
  .rec-col--left { position: sticky; top: 8px; }
}
/* 横向平板更矮时再收紧一点间距，便于提交按钮进首屏 */
@media (min-width: 768px) and (max-height: 700px) {
  .rec__body { gap: 10px; padding: 8px 14px 8px; }
  .rec-col { gap: 10px; }
  .rec-card { padding: 10px; gap: 8px; }
}
.rec-section { display: flex; flex-direction: column; gap: 8px; }
.rec-section__head { display: flex; align-items: center; justify-content: space-between; min-height: 28px; }
.rec-label { font-size: 14px; font-weight: 700; color: #374151; }
.rec-card { background: #fff; border-radius: 14px; border: 1px solid #eceef1; padding: 14px; display: flex; flex-direction: column; gap: 12px; }
.rec-row2 { display: flex; gap: 12px; }
.rec-row2 > * { flex: 1; min-width: 0; }
.rec-field { display: flex; flex-direction: column; gap: 6px; }
.rec-field__cap { font-size: 12px; color: #8a8f98; }
.rec-select, .rec-input {
  width: 100%; box-sizing: border-box; height: 44px; padding: 0 12px;
  font-size: 15px; border: 1px solid #d7dae0; border-radius: 11px; background: #fff; color: #111827;
  outline: none; -webkit-appearance: none; appearance: none;
}
.rec-select:disabled { background: #f4f5f7; color: #9aa0a8; }
.rec-select:focus, .rec-input:focus { border-color: #b91c1c; }
.rec-segmented { display: flex; gap: 10px; }
.rec-seg {
  flex: 1; height: 46px; border-radius: 12px; border: 1px solid #d7dae0; background: #fff;
  font-size: 15px; font-weight: 700; color: #6b7280; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.rec-seg.is-danger.is-on { background: #dc2626; border-color: #dc2626; color: #fff; }
.rec-seg.is-success.is-on { background: #16a34a; border-color: #16a34a; color: #fff; }
.rec-add {
  border: 0; background: transparent; color: #b91c1c; font-size: 14px; font-weight: 700;
  cursor: pointer; padding: 6px 8px; border-radius: 8px; -webkit-tap-highlight-color: transparent;
}
.rec-add:active { background: rgba(185,28,28,.08); }
.rec-entry { gap: 12px; }
.rec-entry__head { display: flex; align-items: center; gap: 8px; }
.rec-badge {
  width: 24px; height: 24px; border-radius: 999px; background: #f1f2f4; color: #6b7280;
  font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center;
}
.rec-entry__title { font-size: 14px; font-weight: 600; color: #111827; flex: 1; }
.rec-del { border: 0; background: transparent; color: #9aa0a8; cursor: pointer; padding: 6px; border-radius: 8px; -webkit-tap-highlight-color: transparent; }
.rec-del:active { background: #f2f3f5; }
.rec-scores { display: flex; gap: 8px; }
.rec-score {
  flex: 1; height: 44px; border-radius: 11px; border: 1px solid #d7dae0; background: #fff;
  font-size: 15px; font-weight: 700; color: #374151; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.rec-score.is-danger.is-on { background: #dc2626; border-color: #dc2626; color: #fff; }
.rec-score.is-success.is-on { background: #16a34a; border-color: #16a34a; color: #fff; }

.rec-foot {
  position: sticky; bottom: 0; background: #fff; border-top: 1px solid #eceef1;
  padding: 10px 14px calc(env(safe-area-inset-bottom) + 10px);
}
.rec-foot__sum { text-align: center; font-size: 12px; color: #8a8f98; padding-bottom: 8px; }
.rec-submit {
  width: 100%; height: 50px; border: 0; border-radius: 13px; color: #fff;
  font-size: 17px; font-weight: 700; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.rec-submit.is-danger { background: #dc2626; }
.rec-submit.is-success { background: #16a34a; }
.rec-submit:disabled { opacity: .6; }

.rec-alert {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  background: #f1f2f4; color: #6b7280; font-size: 13px; border-radius: 12px; padding: 12px 14px;
}
.rec-alert--error { background: #fdecec; color: #b91c1c; }
.rec-alert button { border: 0; background: #fff; color: #b91c1c; font-weight: 700; border-radius: 8px; padding: 6px 14px; cursor: pointer; }

.rec-toast {
  position: fixed; left: 50%; transform: translateX(-50%);
  bottom: calc(env(safe-area-inset-bottom) + 88px); z-index: 60;
  padding: 11px 18px; border-radius: 12px; font-size: 14px; font-weight: 600; color: #fff;
  box-shadow: 0 8px 24px rgba(0,0,0,.18); max-width: 86vw; text-align: center;
}
.rec-toast.is-ok { background: #16a34a; }
.rec-toast.is-err { background: #dc2626; }
.rec-toast-enter-active, .rec-toast-leave-active { transition: opacity .2s, transform .2s; }
.rec-toast-enter-from, .rec-toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }
</style>
