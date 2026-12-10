<template>
  <div class="space-y-2">
    <UAlert
      v-if="msg"
      :color="msgOk ? 'success' : 'error'"
      variant="soft"
      :title="msg"
      :icon="msgOk ? 'i-lucide-circle-check' : 'i-lucide-circle-alert'"
      data-testid="batch-submit-msg"
    />

    <!-- 两部分切换：常规班级加减分 / 正副班加减分 -->
    <div class="flex flex-wrap items-center gap-2">
      <UButton
        :variant="mode === 'class' ? 'solid' : 'soft'"
        :color="mode === 'class' ? 'primary' : 'neutral'"
        icon="i-lucide-school"
        size="sm"
        data-testid="mode-class"
        @click="mode = 'class'"
      >常规班级加减分</UButton>
      <UButton
        :variant="mode === 'teacher' ? 'solid' : 'soft'"
        :color="mode === 'teacher' ? 'primary' : 'neutral'"
        icon="i-lucide-user-check"
        size="sm"
        data-testid="mode-teacher"
        @click="mode = 'teacher'"
      >正副班加减分</UButton>
      <span class="text-xs text-muted">
        {{ mode === 'class' ? '常规：分值计入班级，并自动派生到该班正/副班主任名下' : '正副班：直接给某班的正/副班主任本人加减分' }}
      </span>
    </div>

    <UCard v-show="mode === 'class'" variant="subtle" :ui="{ body: { padding: 'p-3 sm:p-4' }, header: { padding: 'px-4 py-2' } }">
      <template #header>
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-clipboard-list" class="size-5 text-primary" />
            <h3 class="font-semibold text-base text-highlighted">常规班级加减分</h3>
          </div>
          <span class="text-xs text-muted">每班可添加多行；分值会计入该班正、副班主任名下，未填写分值的行不会提交</span>
        </div>
      </template>

      <div class="flex flex-col md:flex-row md:items-start md:gap-4">
      <!-- 左栏：检查对象（横屏平板上与右侧评分项目并排） -->
      <div class="md:w-44 md:shrink-0 md:sticky md:top-2 space-y-2">
      <div class="grid grid-cols-2 md:grid-cols-1 gap-2">
        <UFormField :label="isGradeDirector ? '年级（已锁定）' : '选择年级'">
          <USelect
            v-model="gradeId"
            :items="gradeOptions"
            value-key="value"
            size="md"
            class="w-full"
            :disabled="isGradeDirector"
            data-testid="grade-select"
            @update:model-value="onGradeChange"
          />
        </UFormField>
        <UFormField label="日期（默认当天）">
          <UInput v-model="recordDate" type="date" :max="today" size="md" class="w-full" data-testid="date-input" />
        </UFormField>
      </div>
      </div>
      <!-- 右栏：评分项目（各班级卡片） + 提交 -->
      <div class="flex-1 min-w-0 mt-2 md:mt-0">
      <UEmpty
        v-if="blocks.length === 0"
        icon="i-lucide-school"
        title="该年级暂无班级"
      />

      <div v-else class="grid grid-cols-1 gap-1.5 items-start" data-testid="class-rows">
        <div
          v-for="block in blocks"
          :key="block.class_id"
          class="rounded-lg border border-default bg-elevated/40 px-2.5 py-1.5"
          :data-testid="`class-row-${block.class_id}`"
        >
          <!-- 每班一行：班名 · 扣/加 · [条目...] · 添加 -->
          <div
            v-for="(row, idx) in block.rows"
            :key="row.id"
            class="flex items-center gap-1.5 flex-wrap md:flex-nowrap"
            :class="idx > 0 ? 'mt-1.5' : ''"
          >
            <!-- 班名 + 扣/加：仅第一行显示，后续行留空占位以对齐 -->
            <template v-if="idx === 0">
              <UIcon name="i-lucide-school" class="size-4 text-primary shrink-0" />
              <span class="font-semibold text-sm text-highlighted shrink-0 w-11 truncate">{{ block.class_name }}</span>
              <div class="flex gap-1 shrink-0">
                <UButton
                  v-for="opt in typeOptions"
                  :key="opt.value"
                  size="xs"
                  :color="opt.value === 'subtract' ? 'error' : 'success'"
                  :variant="block.type === opt.value ? 'solid' : 'outline'"
                  @click="setBlockType(block, opt.value)"
                >{{ opt.label }}</UButton>
              </div>
            </template>
            <template v-else>
              <span class="shrink-0 w-[4.75rem] text-xs text-muted text-right">#{{ idx + 1 }}</span>
            </template>

            <div class="flex-1 min-w-0">
              <USelect
                v-model="row.rule_key"
                :items="ruleOptionsFor(block.type)"
                value-key="value"
                size="sm"
                class="w-full"
                placeholder="选择项目"
                :aria-label="`${block.class_name} 第 ${idx + 1} 项项目`"
                :data-testid="idx === 0 ? `rule-select-${block.class_id}` : `rule-select-${block.class_id}-${idx + 1}`"
                @update:model-value="onRuleChange(row, $event)"
              />
              <UInput
                v-if="row.rule_key === 'custom'"
                v-model="row.custom_rule_name"
                size="sm"
                class="w-full mt-1"
                maxlength="100"
                placeholder="自定义项目名"
                :aria-label="`${block.class_name} 第 ${idx + 1} 项自定义项目名`"
                :data-testid="idx === 0 ? `custom-rule-input-${block.class_id}` : `custom-rule-input-${block.class_id}-${idx + 1}`"
              />
            </div>
            <div class="w-16 shrink-0">
              <USelect
                v-model="row.score"
                :items="scoreLevelOptions"
                value-key="value"
                size="sm"
                class="w-full"
                placeholder="分值"
                :aria-label="`${block.class_name} 第 ${idx + 1} 项分值`"
                :data-testid="idx === 0 ? `score-input-${block.class_id}` : `score-input-${block.class_id}-${idx + 1}`"
              />
            </div>
            <div class="w-24 shrink-0">
              <UInput
                v-model="row.reason"
                size="sm"
                class="w-full"
                placeholder="理由/学生"
                :aria-label="`${block.class_name} 第 ${idx + 1} 项理由`"
                :data-testid="idx === 0 ? `reason-input-${block.class_id}` : `reason-input-${block.class_id}-${idx + 1}`"
              />
            </div>

            <template v-if="idx === 0">
              <UButton
                color="primary"
                variant="soft"
                size="xs"
                square
                icon="i-lucide-plus"
                :aria-label="`${block.class_name} 添加一项`"
                :data-testid="`add-row-${block.class_id}`"
                @click="addRow(block)"
              />
            </template>
            <div class="w-7 shrink-0 flex justify-end">
              <UButton
                v-if="block.rows.length > 1"
                color="error"
                variant="soft"
                size="sm"
                square
                icon="i-lucide-trash-2"
                :aria-label="`删除 ${block.class_name} 第 ${idx + 1} 项`"
                :data-testid="`remove-row-${block.class_id}-${idx + 1}`"
                @click="removeRow(block, idx)"
              />
            </div>
          </div>
        </div>
      </div>

      <div class="mt-2 flex flex-wrap items-center gap-3 border-t border-default pt-2">
        <UButton
          :loading="submitting"
          :disabled="filledCount === 0 || blocks.length === 0"
          size="md"
          icon="i-lucide-send"
          class="touch-btn px-5 py-2 text-sm"
          data-testid="batch-submit-btn"
          @click="submit"
        >提交全部</UButton>
        <span class="text-sm text-muted">
          已填写 <b class="text-primary">{{ filledCount }}</b> 条，其余行跳过
        </span>
      </div>
      </div>
      </div>
    </UCard>

    <UCard v-show="mode === 'class'">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-history" class="size-5 text-primary" />
          <h3 class="font-semibold text-highlighted">我提交的本年级班级加减分记录（可撤销）</h3>
        </div>
      </template>
      <UTable :data="recent" :columns="columns" :empty-state="{ label: '暂无记录' }">
        <template #created_at-cell="{ row }">{{ String(row.original.created_at).slice(0, 16) }}</template>
        <template #score-cell="{ row }">
          <span :class="row.original.score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">
            {{ row.original.score > 0 ? '+' : '' }}{{ row.original.score }}
          </span>
        </template>
        <template #reason-cell="{ row }">
          <span :class="row.original.reason ? '' : 'text-muted'">{{ row.original.reason || '—' }}</span>
        </template>
        <template v-if="!hideRecorder" #recorder-cell="{ row }">{{ row.original.recorder_name }}（{{ roleLabel(row.original.recorder_role) }}）</template>
        <template #actions-cell="{ row }">
          <UButton
            v-if="canVoidRecord(row.original, user)"
            size="xs"
            color="error"
            variant="soft"
            icon="i-lucide-rotate-ccw"
            :loading="voidingId === row.original.id"
            :data-testid="`void-btn-${row.original.id}`"
            @click="voidRecord(row.original)"
          >撤销</UButton>
        </template>
      </UTable>
      <p v-if="recent.length >= 10000" class="mt-2 text-xs text-muted">
        仅显示最近 10000 条；更早记录请到「记录查询」按日期筛选后撤销
      </p>
    </UCard>

    <!-- 正副班加减分：按班级选择正/副班主任本人，逐条加减分 -->
    <template v-if="mode === 'teacher'">
      <UCard variant="subtle" :ui="{ body: { padding: 'p-3 sm:p-4' }, header: { padding: 'px-4 py-2' } }">
        <template #header>
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-user-check" class="size-5 text-primary" />
              <h3 class="font-semibold text-base text-highlighted">正副班加减分</h3>
            </div>
            <span class="text-xs text-muted">选择班级的正班主任或副班主任本人直接加减分</span>
          </div>
        </template>

        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
          <UFormField label="班级">
            <USelect
              v-model="teacherForm.class_id"
              :items="gradeTeacherClassOptions"
              value-key="value"
              size="md"
              class="w-full"
              placeholder="选择班级"
              data-testid="teacher-class-select"
            />
          </UFormField>
          <UFormField label="对象">
            <USelect
              v-model="teacherForm.target_teacher_user_id"
              :items="teacherOptionsForClass"
              value-key="value"
              size="md"
              class="w-full"
              placeholder="选择正/副班"
              data-testid="teacher-target-select"
            />
          </UFormField>
          <UFormField label="扣/加">
            <div class="flex gap-1">
              <UButton
                :color="teacherForm.type === 'subtract' ? 'error' : 'neutral'"
                :variant="teacherForm.type === 'subtract' ? 'solid' : 'outline'"
                size="sm"
                @click="teacherForm.type = 'subtract'"
              >扣分</UButton>
              <UButton
                :color="teacherForm.type === 'add' ? 'success' : 'neutral'"
                :variant="teacherForm.type === 'add' ? 'solid' : 'outline'"
                size="sm"
                @click="teacherForm.type = 'add'"
              >加分</UButton>
            </div>
          </UFormField>
          <UFormField label="日期">
            <UInput v-model="recordDate" type="date" :max="today" size="md" class="w-full" />
          </UFormField>
        </div>

        <div class="mt-2 grid grid-cols-2 md:grid-cols-12 gap-2 items-end">
          <UFormField label="项目" class="md:col-span-4">
            <USelect
              v-model="teacherForm.rule_key"
              :items="ruleOptionsFor(teacherForm.type)"
              value-key="value"
              size="md"
              class="w-full"
              placeholder="选择项目"
              data-testid="teacher-rule-select"
              @update:model-value="onTeacherRuleChange"
            />
          </UFormField>
          <UFormField label="分值" class="md:col-span-2">
            <USelect v-model="teacherForm.score" :items="scoreLevelOptions" value-key="value" size="md" class="w-full" placeholder="分值" data-testid="teacher-score" />
          </UFormField>
          <UFormField label="理由" class="md:col-span-5">
            <UInput v-model="teacherForm.reason" size="md" class="w-full" placeholder="理由" />
          </UFormField>
          <UButton
            :loading="teacherSubmitting"
            :disabled="!teacherForm.class_id || !teacherForm.target_teacher_user_id || !teacherForm.score"
            size="md"
            icon="i-lucide-send"
            class="md:col-span-1"
            data-testid="teacher-submit-btn"
            @click="submitTeacher"
          >提交</UButton>
        </div>
        <UInput
          v-if="teacherForm.rule_key === 'custom'"
          v-model="teacherForm.custom_rule_name"
          size="md"
          class="mt-2"
          maxlength="100"
          placeholder="自定义项目名"
        />
      </UCard>

      <UCard>
        <template #header>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-history" class="size-5 text-primary" />
            <h3 class="font-semibold text-highlighted">我提交的本年级正副班加减分记录（可撤销）</h3>
          </div>
        </template>
        <UTable :data="recentTeacher" :columns="teacherColumns" :empty-state="{ label: '暂无记录' }">
          <template #created_at-cell="{ row }">{{ String(row.original.created_at).slice(0, 16) }}</template>
          <template #teacher-cell="{ row }">
            {{ row.original.target_teacher_name || '—' }}
            <span class="text-muted">（{{ row.original.target_teacher_role === 'deputy_head_teacher' ? '副班主任' : '班主任' }}）</span>
          </template>
          <template #score-cell="{ row }">
            <span :class="row.original.score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">
              {{ row.original.score > 0 ? '+' : '' }}{{ row.original.score }}
            </span>
          </template>
          <template #reason-cell="{ row }">
            <span :class="row.original.reason ? '' : 'text-muted'">{{ row.original.reason || '—' }}</span>
          </template>
          <template #actions-cell="{ row }">
            <UButton
              v-if="canVoidRecord(row.original, user)"
              size="xs"
              color="error"
              variant="soft"
              icon="i-lucide-rotate-ccw"
              :loading="voidingId === row.original.id"
              :data-testid="`void-teacher-btn-${row.original.id}`"
              @click="voidRecord(row.original)"
            >撤销</UButton>
          </template>
        </UTable>
      </UCard>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ROLE_LABEL, canVoidRecord, type Role } from '~/composables/useAuthUtils'
import { SCORE_LEVELS, SCORE_LEVEL_OPTIONS, validateScore } from '~/utils/score'

type RecordType = 'add' | 'subtract'
type RuleKey = number | 'custom'

interface EntryRow {
  id: number
  rule_key: RuleKey
  custom_rule_name: string
  score: number | null
  reason: string
}

interface ClassBlock {
  class_id: number
  class_name: string
  type: RecordType
  rows: EntryRow[]
}

const { user, api, initFromStorage } = useAuth()
const classes = ref<any[]>([])
const grades = ref<any[]>([])
const rules = ref<any[]>([])
const blocks = ref<ClassBlock[]>([])
const recent = ref<any[]>([])
const recentTeacher = ref<any[]>([])

// 当前页签：常规班级加减分 / 正副班加减分
const mode = ref<'class' | 'teacher'>('class')

// 正副班加减分表单
const teacherForm = ref<{
  class_id: number | undefined
  target_teacher_user_id: number | undefined
  type: RecordType
  rule_key: RuleKey
  custom_rule_name: string
  score: number | null
  reason: string
}>({
  class_id: undefined,
  target_teacher_user_id: undefined,
  type: 'subtract',
  rule_key: 'custom',
  custom_rule_name: '',
  score: null,
  reason: '',
})
const teacherSubmitting = ref(false)

const gradeId = ref<number | undefined>()
const recordDate = ref('')
const submitting = ref(false)
const voidingId = ref<number | null>(null)
const msg = ref('')
const msgOk = ref(false)
let rowSeq = 0

const today = (() => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
})()

const typeOptions: { label: string; value: RecordType }[] = [
  { label: '扣分', value: 'subtract' },
  { label: '加分', value: 'add' },
]

const isGradeDirector = computed(() => user.value?.role === 'grade_director')
// 当前所选年级的班级（切换年级时班级列表随之变化）
const gradeClasses = computed(() => classes.value.filter((c) => c.grade_id === gradeId.value))
const gradeLabel = computed(() => gradeClasses.value[0]?.grade_name
  || grades.value.find((g) => g.id === gradeId.value)?.name || '')
// 年级主任锁定本年级；德育主任可切换任意年级
const gradeOptions = computed(() => {
  if (isGradeDirector.value) {
    return gradeId.value ? [{ label: gradeLabel.value || '本年级', value: gradeId.value }] : []
  }
  return grades.value.map((g) => ({ label: g.name, value: g.id }))
})
const filledCount = computed(() => blocks.value.reduce(
  (sum, b) => sum + b.rows.filter((r) => validateScore(r.score) === null && Number(r.score) > 0).length, 0,
))

/** 分值只允许 0.5 / 1 / 1.5 / 2 四个档位 */
const scoreLevelOptions = SCORE_LEVEL_OPTIONS

/** 班主任 / 副班主任查询扣分时看不到录入人（来源） */
const hideRecorder = computed(() => {
  const role = user.value?.role
  return role === 'head_teacher' || role === 'deputy_head_teacher'
})

const columns = computed(() => [
  { accessorKey: 'created_at', header: '日期', size: 150 },
  { accessorKey: 'class_name', header: '班级', size: 90 },
  { accessorKey: 'rule_name', header: '项目', size: 120 },
  { accessorKey: 'score', header: '分值', size: 80, meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'reason', header: '理由', size: 260 },
  ...(hideRecorder.value ? [] : [{ accessorKey: 'recorder', header: '录入人', size: 160 }]),
  { accessorKey: 'actions', header: '操作', size: 80 },
])

/** 正副班记录表列 */
const teacherColumns = [
  { accessorKey: 'created_at', header: '日期', size: 150 },
  { accessorKey: 'class_name', header: '班级', size: 90 },
  { accessorKey: 'teacher', header: '教师（正/副班）', size: 160 },
  { accessorKey: 'rule_name', header: '项目', size: 120 },
  { accessorKey: 'score', header: '分值', size: 80, meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'reason', header: '理由', size: 260 },
  { accessorKey: 'actions', header: '操作', size: 80 },
]

/** 正副班加减分：本年级各班的班级选项 */
const gradeTeacherClassOptions = computed(() => gradeClasses.value.map((c) => ({ label: c.name, value: c.id as number })))

/** 选定班级后，其正/副班主任作为「对象」选项（无教师则不列） */
const teacherOptionsForClass = computed(() => {
  const cls = classes.value.find((c) => c.id === teacherForm.value.class_id)
  if (!cls) return []
  const opts: { label: string; value: number }[] = []
  if (cls.head_teacher_user_id && cls.head_teacher_user_id !== 'none') {
    opts.push({ label: `正班 · ${cls.head_teacher_name || '班主任'}`, value: Number(cls.head_teacher_user_id) })
  }
  if (cls.deputy_head_teacher_user_id && cls.deputy_head_teacher_user_id !== 'none') {
    opts.push({ label: `副班 · ${cls.deputy_head_teacher_name || '副班主任'}`, value: Number(cls.deputy_head_teacher_user_id) })
  }
  return opts
})

// 切换班级后，若当前目标教师不在新班里则清空
watch(() => teacherForm.value.class_id, () => {
  const opts = teacherOptionsForClass.value
  if (!opts.some((o) => o.value === teacherForm.value.target_teacher_user_id)) {
    teacherForm.value.target_teacher_user_id = opts[0]?.value
  }
})

function roleLabel(role: string) {
  return ROLE_LABEL[role as Role] || role
}

function ruleOptionsFor(type: RecordType) {
  return [
    ...rules.value
      .filter((r) => r.type === type)
      .map((r) => ({ label: `${r.name}（默认${normalizeDefaultScore(r.default_score)}分）`, value: r.id as number })),
    { label: '自定义…', value: 'custom' as const },
  ]
}

/** 规则默认分值收敛到合法四档（默认 1 分） */
function normalizeDefaultScore(raw: unknown): number {
  const n = Number(raw)
  return (SCORE_LEVELS as readonly number[]).includes(n) ? n : 1
}

function makeRow(type: RecordType): EntryRow {
  const first = rules.value.find((r) => r.type === type)
  return {
    id: ++rowSeq,
    rule_key: first ? (first.id as number) : 'custom',
    custom_rule_name: '',
    score: null,
    reason: '',
  }
}

function addRow(block: ClassBlock) {
  block.rows.push(makeRow(block.type))
}
function removeRow(block: ClassBlock, idx: number) {
  if (block.rows.length > 1) block.rows.splice(idx, 1)
}
function onRuleChange(row: EntryRow, value: any) {
  if (value === 'custom') return
  const r = rules.value.find((x) => x.id === value)
  if (r) row.score = normalizeDefaultScore(r.default_score)
}
function setBlockType(block: ClassBlock, type: RecordType) {
  if (block.type === type) return
  block.type = type
  const first = rules.value.find((r) => r.type === type)
  for (const row of block.rows) {
    if (row.rule_key !== 'custom') {
      row.rule_key = first ? (first.id as number) : 'custom'
      if (first) row.score = normalizeDefaultScore(first.default_score)
    }
  }
}

/** 按当前年级重建逐班配置：每班默认一行，可继续添加 */
function applyGrade() {
  blocks.value = gradeClasses.value.map((c) => ({
    class_id: c.id,
    class_name: c.name,
    type: 'subtract' as RecordType,
    rows: [makeRow('subtract')],
  }))
}

/** 德育主任切换年级：班级列表与逐班配置随之刷新；年级主任的下拉已锁定不会触发 */
function onGradeChange() {
  applyGrade()
  // 重置正副班表单的班级与对象，避免切换年级后残留上一年级数据
  const firstCls = gradeClasses.value[0]
  teacherForm.value.class_id = firstCls?.id
  void loadRecent()
  void loadRecentTeacher()
}

async function submit() {
  msg.value = ''
  if (!gradeId.value) { msg.value = '年级未加载，请刷新页面'; msgOk.value = false; return }

  const entries: any[] = []
  for (const block of blocks.value) {
    for (const row of block.rows) {
      if (row.score === null || row.score === undefined || (row.score as any) === '') continue // 未填写分值的行跳过
      const scoreErr = validateScore(row.score)
      if (scoreErr) {
        msg.value = `${block.class_name}：${scoreErr}`
        msgOk.value = false
        return
      }
      const score = Number(row.score)
      if (row.rule_key === 'custom' && !row.custom_rule_name.trim()) {
        msg.value = `请填写 ${block.class_name} 的自定义项目名`
        msgOk.value = false
        return
      }
      entries.push({
        class_id: block.class_id,
        type: block.type,
        score,
        rule_item_id: typeof row.rule_key === 'number' ? row.rule_key : null,
        custom_rule_name: row.rule_key === 'custom' ? row.custom_rule_name.trim() : undefined,
        reason: row.reason.trim() || undefined,
      })
    }
  }

  if (entries.length === 0) { msg.value = '请先为至少一行填写分值'; msgOk.value = false; return }

  submitting.value = true
  try {
    const r = await api<any>('/api/records/batch', {
      method: 'POST',
      body: {
        grade_id: gradeId.value,
        entries,
        date: recordDate.value || undefined,
      },
    })
    const teacherCount = Number(r.teacher_count || 0)
    msg.value = teacherCount > 0
      ? `✓ 已提交 ${r.count} 条记录，并同步计入 ${teacherCount} 位正/副班主任名下`
      : `✓ 已提交 ${r.count} 条记录`
    msgOk.value = true
    // 已提交的行清空分值与理由，避免重复提交
    for (const block of blocks.value) {
      for (const row of block.rows) {
        if (Number(row.score) > 0) {
          row.score = null
          row.reason = ''
          row.custom_rule_name = ''
        }
      }
    }
    await loadRecent()
  } catch (e: any) {
    msg.value = e.message || '提交失败'
    msgOk.value = false
  } finally {
    submitting.value = false
  }
}

/** 正副班表单：切换项目时若选具体项目则带出默认分值 */
function onTeacherRuleChange(value: any) {
  if (value === 'custom') return
  const r = rules.value.find((x) => x.id === value)
  if (r) teacherForm.value.score = normalizeDefaultScore(r.default_score)
}

/** 提交一条正副班加减分（落教师记录） */
async function submitTeacher() {
  msg.value = ''
  const f = teacherForm.value
  if (!f.class_id) { msg.value = '请选择班级'; msgOk.value = false; return }
  if (!f.target_teacher_user_id) { msg.value = '请选择正/副班主任'; msgOk.value = false; return }
  const scoreErr = validateScore(f.score)
  if (scoreErr) { msg.value = scoreErr; msgOk.value = false; return }
  if (f.rule_key === 'custom' && !f.custom_rule_name.trim()) {
    msg.value = '请填写自定义项目名'; msgOk.value = false; return
  }
  teacherSubmitting.value = true
  try {
    await api('/api/records/teacher', {
      method: 'POST',
      body: {
        class_id: f.class_id,
        target_teacher_user_id: f.target_teacher_user_id,
        type: f.type,
        score: Number(f.score),
        rule_item_id: typeof f.rule_key === 'number' ? f.rule_key : null,
        custom_rule_name: f.rule_key === 'custom' ? f.custom_rule_name.trim() : undefined,
        reason: f.reason.trim() || undefined,
        date: recordDate.value || undefined,
      },
    })
    msg.value = '✓ 已为正/副班主任提交 1 条加减分记录'
    msgOk.value = true
    f.score = null
    f.reason = ''
    f.custom_rule_name = ''
    await loadRecentTeacher()
  } catch (e: any) {
    msg.value = e.message || '提交失败'
    msgOk.value = false
  } finally {
    teacherSubmitting.value = false
  }
}

async function voidRecord(rec: any) {
  if (voidingId.value !== null) return
  msg.value = ''
  voidingId.value = rec.id
  try {
    await api(`/api/records/${rec.id}/void`, { method: 'POST' })
    msg.value = `✓ 已撤销 ${rec.class_name} 的这条记录`
    msgOk.value = true
    await Promise.all([loadRecent(), loadRecentTeacher()])
  } catch (e: any) {
    msg.value = e.message || '撤销失败'
    msgOk.value = false
  } finally {
    voidingId.value = null
  }
}

async function loadRecent() {
  if (!gradeId.value) { recent.value = []; return }
  try {
    // 只取「班级记录」（target=class）作为可撤销主记录：常规班级加减分撤销时服务端会连带撤销
    // 派生的正副班记录；教师单独加减分（正副班加减分）在独立的 recentTeacher 列表里展示。
    const all = await api<any[]>('/api/records?target=class&limit=10000')
    const ids = new Set(gradeClasses.value.map((c) => c.id))
    recent.value = all.filter((r) => ids.has(r.class_id) && r.recorder_user_id === user.value?.id)
  } catch {
    recent.value = []
  }
}

/** 本年级本人提交的「正副班加减分」记录（教师记录，source 为空=直接给老师加减的） */
async function loadRecentTeacher() {
  if (!gradeId.value) { recentTeacher.value = []; return }
  try {
    const all = await api<any[]>('/api/records?target=teacher&limit=10000')
    const ids = new Set(gradeClasses.value.map((c) => c.id))
    recentTeacher.value = all.filter((r) =>
      ids.has(r.class_id) && r.recorder_user_id === user.value?.id && !r.source_record_id)
  } catch {
    recentTeacher.value = []
  }
}

onMounted(async () => {
  initFromStorage()
  const u = user.value
  // 本页供年级主任（本年级）与德育主任（任意年级）使用；其他角色直接回首页
  if (!u || (u.role !== 'grade_director' && u.role !== 'moral_director')) { await navigateTo('/'); return }
  // 年级主任必须绑定年级，否则无法锁定
  if (u.role === 'grade_director' && !u.grade_id) { await navigateTo('/'); return }

  recordDate.value = today

  try {
    grades.value = await api<any[]>('/api/admin/grades')
    classes.value = await api<any[]>('/api/admin/classes')
    rules.value = await api<any[]>('/api/admin/rules?enabled=1')

    // 年级主任锁定本年级；德育主任默认进入第一个年级，可切换任意年级
    gradeId.value = u.role === 'grade_director'
      ? u.grade_id!
      : (grades.value[0]?.id ?? classes.value[0]?.grade_id)
    if (!gradeId.value) { await navigateTo('/'); return }

    applyGrade()
    teacherForm.value.class_id = gradeClasses.value[0]?.id
    await Promise.all([loadRecent(), loadRecentTeacher()])
  } catch (e: any) {
    msg.value = e.message || '加载数据失败'
    msgOk.value = false
  }
})
</script>
