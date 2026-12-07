<template>
  <div class="space-y-5">
    <UAlert
      v-if="msg"
      :color="msgOk ? 'success' : 'error'"
      variant="soft"
      :title="msg"
      :icon="msgOk ? 'i-lucide-circle-check' : 'i-lucide-circle-alert'"
      class="text-base"
      data-testid="submit-msg"
    />

    <UCard variant="subtle">
      <template #header>
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-clipboard-pen" class="size-6 text-primary" />
            <h3 class="text-xl font-bold text-highlighted">录入评分记录</h3>
          </div>
          <UBadge v-if="isKid" color="primary" variant="subtle" icon="i-lucide-scan-eye" size="md">
            可检查任意班级
          </UBadge>
        </div>
      </template>

      <!-- 第一行：年级（年级主任锁定本年级）→ 班级（按年级过滤）→ 日期，始终显示 -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <UFormField :label="isGradeDirector ? '① 年级（本年级锁定）' : '① 选择年级'">
          <USelect
            v-model="gradeId"
            :items="gradeOptions"
            value-key="value"
            size="md"
            class="w-full"
            :disabled="isGradeDirector"
            data-testid="grade-select"
          />
        </UFormField>
        <UFormField label="② 选择班级">
          <USelect
            v-model="classId"
            :items="classOptions"
            value-key="value"
            size="md"
            class="w-full"
            placeholder="选择班级"
            data-testid="class-select"
          />
        </UFormField>
        <UFormField label="日期（默认当天）">
          <UInput
            v-model="recordDate"
            type="date"
            :max="today"
            size="md"
            class="w-full"
            data-testid="date-input"
          />
        </UFormField>
      </div>

      <!-- 类型：紧凑按钮组，所有行共用 -->
      <div class="mb-5">
        <p class="step-label">③ 选择类型（所有项目共用）</p>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="opt in typeOptions"
            :key="opt.value"
            :color="opt.value === 'subtract' ? 'error' : 'success'"
            :variant="type === opt.value ? 'solid' : 'outline'"
            size="md"
            @click="setType(opt.value)"
          >
            {{ opt.value === 'subtract' ? '➖ 扣分' : '➕ 加分' }}
          </UButton>
        </div>
      </div>

      <!-- 录入区：项目 + 分值 + 理由 同一行，可添加多行 -->
      <div class="mb-5">
        <p class="step-label">④ 录入项目（理由里可写明学生）</p>
        <div class="space-y-2">
          <div v-for="(row, idx) in rows" :key="row.id" class="grid grid-cols-12 gap-2 items-center">
            <div class="col-span-12 sm:col-span-5">
              <USelect
                v-model="row.ruleItemId"
                :items="ruleSelectOptions"
                value-key="value"
                size="sm"
                class="w-full"
                placeholder="选择项目"
                :aria-label="`第 ${idx + 1} 项项目`"
                @update:model-value="onRuleChange(row, $event)"
              />
              <UInput
                v-if="row.ruleItemId === 'custom'"
                v-model="row.customName"
                size="sm"
                class="w-full mt-1"
                maxlength="100"
                placeholder="自定义项目名（必填）"
                :aria-label="`第 ${idx + 1} 项自定义项目名`"
              />
            </div>
            <div class="col-span-4 sm:col-span-2">
              <USelect
                v-model="row.score"
                :items="scoreLevelOptions"
                value-key="value"
                size="sm"
                class="w-full"
                placeholder="分值"
                :aria-label="`第 ${idx + 1} 项分值`"
                data-testid="score-input"
              />
            </div>
            <div class="col-span-6 sm:col-span-4">
              <UInput
                v-model="row.reason"
                size="sm"
                class="w-full"
                placeholder="理由 / 学生姓名（选填）"
                :aria-label="`第 ${idx + 1} 项理由`"
              />
            </div>
          </div>
        </div>
      </div>

      <UButton
        :loading="submitting"
        block
        size="lg"
        class="font-bold"
        data-testid="submit-btn"
        @click="submit"
      >
        {{ submitting ? '正在提交…' : `确认提交${type === 'subtract' ? '扣分' : '加分'}` }}
      </UButton>
    </UCard>

    <UCard>
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-history" class="size-5 text-primary" />
          <h3 class="font-semibold text-highlighted">我提交的全部记录（可撤销）</h3>
        </div>
      </template>
      <UTable :data="mine" :columns="columns" :empty-state="{ label: '暂无记录' }">
        <template #score-cell="{ row }">
          <span
            :class="row.original.score >= 0 ? 'text-success' : 'text-error'"
            class="font-semibold block text-center"
          >
            {{ row.original.score > 0 ? '+' : '' }}{{ row.original.score }}
          </span>
        </template>
        <template #actions-cell="{ row }">
          <UButton
            v-if="row.original.recorder_user_id === user?.id"
            size="xs"
            color="error"
            variant="soft"
            icon="i-lucide-rotate-ccw"
            :loading="voidingId === row.original.id"
            data-testid="void-btn"
            @click="voidRecord(row.original)"
          >撤销</UButton>
        </template>
      </UTable>
      <p v-if="mine.length >= 10000" class="mt-2 text-xs text-muted">
        仅显示最近 10000 条；更早记录请到「记录查询」按日期筛选后撤销
      </p>
    </UCard>
  </div>
</template>

<script setup lang="ts">
import { filterClassesForRole, canRecord, studentGrades } from '~/composables/useAuthUtils'
import { SCORE_LEVELS, SCORE_LEVEL_OPTIONS, validateScore } from '~/utils/score'

const { user, api, initFromStorage } = useAuth()

type EntryRow = {
  id: number
  ruleItemId: number | 'custom' | null
  customName: string
  score: number | null
  reason: string
}

/** 规则默认分值收敛到合法四档（默认 1 分） */
function normalizeDefaultScore(raw: unknown): number {
  const n = Number(raw)
  return (SCORE_LEVELS as readonly number[]).includes(n) ? n : 1
}

const gradeId = ref<number | null>(null)
const classId = ref<number | undefined>()
const type = ref<'subtract' | 'add'>('subtract')
const recordDate = ref('')
const today = (() => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
})()
const submitting = ref(false)
const voidingId = ref<number | null>(null)
const msg = ref('')
const msgOk = ref(false)
const grades = ref<any[]>([])
const classes = ref<any[]>([])
const rules = ref<any[]>([])
const mine = ref<any[]>([])
let rowSeq = 0
const rows = ref<EntryRow[]>([])

const isKid = computed(() => user.value?.role === 'student')
const isGradeDirector = computed(() => user.value?.role === 'grade_director')

const columns = [
  { accessorKey: 'created_at', header: '时间' },
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'rule_name', header: '项目' },
  // 分值列表头与单元格均居中
  { accessorKey: 'score', header: '分值', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'reason', header: '备注' },
  { accessorKey: 'actions', header: '操作' },
]

const typeOptions = [{ label: '扣分', value: 'subtract' }, { label: '加分', value: 'add' }]
// 分值只允许 0.5 / 1 / 1.5 / 2 四个档位
const scoreLevelOptions = SCORE_LEVEL_OPTIONS

// 年级主任只能看到自己年级（锁定为一个选项）；监督员只能看到被授权的年级；德育主任可选全部年级
const availableGrades = computed(() => {
  if (isGradeDirector.value && user.value?.grade_id) {
    return grades.value.filter((g) => g.id === user.value!.grade_id)
  }
  if (isKid.value) {
    const gs = studentGrades(user.value)
    return grades.value.filter((g) => gs.includes(Number(g.id)))
  }
  return grades.value
})
const gradeOptions = computed(() => availableGrades.value.map((g) => ({ label: g.name, value: g.id })))
// 班级先按角色范围过滤（年级主任仅本年级），再按所选年级过滤
const selectableClasses = computed(() => filterClassesForRole(classes.value, user.value))
const classOptions = computed(() => selectableClasses.value
  .filter((c) => gradeId.value == null || c.grade_id === gradeId.value)
  .map((c) => ({ label: `${c.name}（${c.grade_name}）`, value: c.id })))
// 当前类型的项目 + 自定义项（自定义项走 custom_rule_name，rule_item_id 传 null）
// 默认分值统一按合法四档展示，避免历史默认值（如 10、30）越过 2 分上限
const ruleSelectOptions = computed(() => [
  ...rules.value.filter((r) => r.type === type.value)
    .map((r) => ({ label: `${r.name}（默认${normalizeDefaultScore(r.default_score)}分）`, value: r.id as number })),
  { label: '自定义…', value: 'custom' as const },
])

function makeRow(): EntryRow {
  const first = rules.value.find((r) => r.type === type.value)
  return {
    id: ++rowSeq,
    ruleItemId: first?.id ?? 'custom',
    customName: '',
    score: first ? normalizeDefaultScore(first.default_score) : 1,
    reason: '',
  }
}
function setType(v: string) {
  type.value = v as 'subtract' | 'add'
}
function onRuleChange(row: EntryRow, value: any) {
  if (value === 'custom') return
  const r = rules.value.find((x) => x.id === value)
  if (r) row.score = normalizeDefaultScore(r.default_score)
}

watch(gradeId, () => {
  const opts = classOptions.value
  // 切换年级后，原班级不在该年级则自动选该年级第一个班
  if (!opts.some((o) => o.value === classId.value)) classId.value = opts[0]?.value
})
watch(type, () => {
  // 类型切换后，已选内置项目改为新类型下的第一个项目；自定义项目保持不变
  const first = rules.value.find((r) => r.type === type.value)
  rows.value.forEach((row) => {
    if (row.ruleItemId !== 'custom') {
      row.ruleItemId = first?.id ?? null
      if (first) row.score = normalizeDefaultScore(first.default_score)
    }
  })
})

async function submit() {
  msg.value = ''
  if (!classId.value) { msg.value = '请选择班级'; msgOk.value = false; return }

  const tasks: { index: number; payload: any }[] = []
  const skipped: string[] = []
  rows.value.forEach((row, i) => {
    const label = `第 ${i + 1} 行`
    const scoreErr = validateScore(row.score, { required: true })
    if (scoreErr) { skipped.push(`${label}${scoreErr}`); return }
    const score = Number(row.score)
    const base = {
      class_id: classId.value,
      type: type.value,
      score,
      reason: (row.reason || '').trim(),
      date: recordDate.value || undefined,
    }
    if (row.ruleItemId === 'custom') {
      const name = (row.customName || '').trim()
      if (!name) { skipped.push(`${label}未填写自定义项目名`); return }
      if (name.length > 100) { skipped.push(`${label}自定义项目名超过100字`); return }
      tasks.push({ index: i, payload: { ...base, rule_item_id: null, custom_rule_name: name } })
    } else if (typeof row.ruleItemId === 'number') {
      tasks.push({ index: i, payload: { ...base, rule_item_id: row.ruleItemId } })
    } else {
      skipped.push(`${label}未选择项目`)
    }
  })

  if (!tasks.length) {
    msg.value = skipped.length ? `无可提交项目：${skipped.join('；')}` : '请至少填写一行有效项目'
    msgOk.value = false
    return
  }

  submitting.value = true
  try {
    const results = await Promise.allSettled(
      tasks.map((t) => api('/api/records', { method: 'POST', body: t.payload })),
    )
    const failed: string[] = []
    const okIndexes: number[] = []
    results.forEach((res, i) => {
      if (res.status === 'fulfilled') okIndexes.push(tasks[i].index)
      else failed.push(`第 ${tasks[i].index + 1} 行（${(res.reason as any)?.message || '提交失败'}）`)
    })
    // 只清空提交成功的行；失败的行保留，方便修改后重试
    rows.value = rows.value.filter((_, i) => !okIndexes.includes(i))
    if (!rows.value.length) rows.value = [makeRow()]

    const parts: string[] = []
    parts.push(failed.length
      ? `${tasks.length - failed.length} 条成功，${failed.length} 条失败：${failed.join('；')}`
      : `✓ 已提交 ${tasks.length} 条记录`)
    if (skipped.length) parts.push(`已跳过：${skipped.join('；')}`)
    msg.value = parts.join('；')
    msgOk.value = failed.length === 0
    await loadMine()
  } catch (e: any) {
    msg.value = e.message
    msgOk.value = false
  } finally {
    submitting.value = false
  }
}

async function voidRecord(row: any) {
  msg.value = ''
  voidingId.value = row.id
  try {
    await api(`/api/records/${row.id}/void`, { method: 'POST' })
    msg.value = '✓ 撤销成功'; msgOk.value = true
    await loadMine()
  } catch (e: any) {
    msg.value = e.message; msgOk.value = false
  } finally {
    voidingId.value = null
  }
}

async function loadMine() {
  // 查询接口按权限返回范围内的记录，这里按提交人过滤；limit 取上限以覆盖全部历史录入
  const all = await api<any[]>('/api/records?limit=10000')
  mine.value = all.filter((r) => r.recorder_user_id === user.value?.id)
}

onMounted(async () => {
  initFromStorage()
  recordDate.value = today
  if (!canRecord(user.value)) {
    await navigateTo('/records')
    return
  }
  grades.value = await api<any[]>('/api/admin/grades')
  classes.value = await api<any[]>('/api/admin/classes')
  rules.value = await api<any[]>('/api/admin/rules?enabled=1')

  // 默认选中自己年级/班级（若有）；年级主任锁定本年级
  const own = classes.value.find((c) => c.id === user.value?.class_id)
  const preferredGradeId = isGradeDirector.value ? user.value?.grade_id : (own?.grade_id ?? user.value?.grade_id)
  gradeId.value = availableGrades.value.find((g) => g.id === preferredGradeId)?.id
    ?? availableGrades.value[0]?.id ?? null
  classId.value = own?.id ?? classOptions.value[0]?.value
  rows.value = [makeRow()]
  await loadMine()
})
</script>
