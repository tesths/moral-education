<template>
  <div class="space-y-5">
    <UCard variant="subtle">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-list-filter" class="size-6 text-primary" />
          <h3 class="font-semibold text-lg text-highlighted">评分记录查询</h3>
        </div>
      </template>

      <!-- 快捷时间筛选：默认「本周」（本周一 ~ 今天） -->
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <span class="text-sm text-muted mr-1">快捷筛选：</span>
        <UButton
          v-for="q in quickRanges"
          :key="q.key"
          :icon="q.key === 'today' ? 'i-lucide-calendar-days' : 'i-lucide-calendar-range'"
          :variant="quickRange === q.key ? 'solid' : 'soft'"
          :color="quickRange === q.key ? 'primary' : 'neutral'"
          size="sm"
          :data-testid="`quick-${q.key}`"
          @click="applyQuick(q.key)"
        >{{ q.label }}</UButton>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
        <UFormField label="开始日期"><UInput v-model="from" type="date" @change="quickRange = ''" /></UFormField>
        <UFormField label="结束日期"><UInput v-model="to" type="date" @change="quickRange = ''" /></UFormField>
        <!-- 先选年级，再选班级；班级选项按角色范围 + 所选年级收窄 -->
        <UFormField label="年级">
          <USelect v-model="gradeFilter" :items="gradeOptions" value-key="value" data-testid="grade-filter" />
        </UFormField>
        <UFormField label="班级">
          <USelect v-model="classFilter" :items="classOptions" value-key="value" data-testid="class-filter" />
        </UFormField>
        <UFormField label="类型"><USelect v-model="typeFilter" :items="typeOptions" value-key="value" /></UFormField>
        <UButton icon="i-lucide-search" :loading="loading" data-testid="search-btn" @click="search">查询</UButton>
      </div>

      <!-- 分析对象：班级 / 正副班教师 两种视角 -->
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <span class="text-sm text-muted mr-1">分析对象：</span>
        <UButton
          :variant="targetMode === 'class' ? 'solid' : 'soft'"
          :color="targetMode === 'class' ? 'primary' : 'neutral'"
          size="sm"
          icon="i-lucide-school"
          data-testid="target-class"
          @click="targetMode = 'class'"
        >班级</UButton>
        <UButton
          :variant="targetMode === 'teacher' ? 'solid' : 'soft'"
          :color="targetMode === 'teacher' ? 'primary' : 'neutral'"
          size="sm"
          icon="i-lucide-user-check"
          data-testid="target-teacher"
          @click="targetMode = 'teacher'"
        >正副班教师</UButton>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div class="flex flex-wrap items-center gap-2 text-sm text-muted" data-testid="record-summary">
          <UBadge color="neutral" variant="subtle">共 {{ records.length }} 条</UBadge>
          <UBadge color="success" variant="subtle">加分 +{{ addSum }}</UBadge>
          <UBadge color="error" variant="subtle">扣分 -{{ subSum }}</UBadge>
        </div>
      </div>
      <p v-if="msg" class="mt-2 text-sm" :class="msgOk ? 'text-success' : 'text-error'">{{ msg }}</p>

      <UTable :data="records" :columns="columns" :empty-state="{ label: '暂无记录' }" class="mt-3">
        <template #created_at-cell="{ row }">
          <!-- 管理员可就地修改记录日期（纠正监督员填错的日期）；保留原时分秒 -->
          <div v-if="isAdmin" class="flex items-center gap-1">
            <UInput
              v-if="editingDateId === row.original.id"
              v-model="editingDateValue"
              type="date"
              size="xs"
              class="w-36"
              :data-testid="`date-input-${row.original.id}`"
            />
            <template v-else>
              <span>{{ row.original.created_at }}</span>
              <UButton
                icon="i-lucide-pencil"
                size="xs"
                color="neutral"
                variant="ghost"
                :data-testid="`edit-date-${row.original.id}`"
                @click="startEditDate(row.original)"
              />
            </template>
            <template v-if="editingDateId === row.original.id">
              <UButton
                icon="i-lucide-check"
                size="xs"
                color="primary"
                variant="soft"
                :loading="savingDateId === row.original.id"
                :data-testid="`save-date-${row.original.id}`"
                @click="saveDate(row.original)"
              />
              <UButton
                icon="i-lucide-x"
                size="xs"
                color="neutral"
                variant="ghost"
                @click="cancelEditDate"
              />
            </template>
          </div>
          <span v-else>{{ row.original.created_at }}</span>
        </template>
        <template #target_teacher-cell="{ row }">
          <span v-if="row.original.target_teacher_name">
            {{ row.original.target_teacher_name }}
            <span class="text-muted">（{{ row.original.target_teacher_role === 'deputy_head_teacher' ? '副班' : '正班' }}）</span>
          </span>
          <span v-else class="text-muted">—</span>
        </template>
        <template #type-cell="{ row }">
          <UBadge :color="row.original.type === 'add' ? 'success' : 'error'" variant="subtle">
            {{ row.original.type === 'add' ? '加分' : '扣分' }}
          </UBadge>
        </template>
        <template #score-cell="{ row }">
          <span :class="row.original.score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">
            {{ row.original.score > 0 ? '+' : '' }}{{ row.original.score }}
          </span>
        </template>
        <template #reason-cell="{ row }">
          <span class="whitespace-pre-wrap break-words" :class="row.original.reason ? '' : 'text-muted'">{{ row.original.reason || '—' }}</span>
        </template>
        <template #recorder-cell="{ row }">
          {{ row.original.recorder_name }}
          <span class="text-muted">（{{ ROLE_LABEL[row.original.recorder_role] }}）</span>
        </template>
        <template #actions-cell="{ row }">
          <UButton
            v-if="canVoidRecord(row.original, user)"
            size="xs"
            color="error"
            variant="soft"
            icon="i-lucide-rotate-ccw"
            :loading="voidingId === row.original.id"
            :data-testid="`void-btn-${row.original.id}`"
            @click="voidOne(row.original)"
          >{{ user?.role === 'admin' ? '作废' : '撤销' }}</UButton>
        </template>
      </UTable>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <UButton
          v-if="records.length >= visibleLimit"
          size="sm"
          variant="soft"
          :loading="loading"
          data-testid="load-more-btn"
          @click="loadMore"
        >加载更多</UButton>
        <span v-if="records.length >= visibleLimit" class="text-xs text-muted">
          已按时间从远到近显示 {{ records.length }} 条；更多记录可缩小日期范围后查询
        </span>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
import { filterClassesForRole, isSchoolWide, canVoidRecord, ROLE_LABEL } from '~/composables/useAuthUtils'

const { user, api, initFromStorage, voidRecord: voidRecordApi } = useAuth()

const pad = (n: number) => String(n).padStart(2, '0')
function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** 本周一（周日按自然周算，回退到上一个周一） */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const day = x.getDay() || 7
  x.setDate(x.getDate() - (day - 1))
  return x
}

// 默认本周：周一 ~ 今天
const from = ref(ymd(mondayOf(new Date())))
const to = ref(ymd(new Date()))
const quickRange = ref<'today' | 'week' | ''>('week')
const quickRanges: { key: 'today' | 'week'; label: string }[] = [
  { key: 'today', label: '今天' },
  { key: 'week', label: '本周' },
]
const gradeFilter = ref<string | number>('all')
const classFilter = ref<string | number>('all')
const typeFilter = ref<string>('all')
const targetMode = ref<'class' | 'teacher'>('class')
const records = ref<any[]>([])
const loading = ref(false)
const voidingId = ref<number | null>(null)
const visibleLimit = ref(500)
const editingDateId = ref<number | null>(null)
const editingDateValue = ref('')
const savingDateId = ref<number | null>(null)
const msg = ref('')
const msgOk = ref(false)
const grades = ref<any[]>([])
const classes = ref<any[]>([])

/** 班主任 / 副班主任查询扣分时看不到录入人（来源） */
const hideRecorder = computed(() => {
  const role = user.value?.role
  return role === 'head_teacher' || role === 'deputy_head_teacher'
})

const columns = computed(() => [
  { accessorKey: 'created_at', header: '时间', size: 160 },
  { accessorKey: 'class_name', header: '班级', size: 90 },
  // 正副班教师视角额外展示「归属教师」
  ...(targetMode.value === 'teacher'
    ? [{ accessorKey: 'target_teacher', header: '教师（正/副班）', size: 160 }]
    : []),
  { accessorKey: 'type', header: '类型', size: 80 },
  { accessorKey: 'rule_name', header: '项目', size: 100 },
  {
    accessorKey: 'score',
    header: '分值',
    size: 70,
    meta: { class: { th: 'text-center', td: 'text-center' } },
  },
  { accessorKey: 'reason', header: '理由', size: 320 },
  ...(hideRecorder.value
    ? []
    : [{ accessorKey: 'recorder', header: '录入人（来源）', size: 220 }]),
  { id: 'actions', header: '操作', size: 90 },
])
const typeOptions = [{ label: '全部', value: 'all' }, { label: '扣分', value: 'subtract' }, { label: '加分', value: 'add' }]

/** 可跨年级查看的角色：校长 / 德育主任 / 管理员 / 文明礼仪监督员 / 文明礼仪监督员管理员 */
const canCrossGrade = computed(() => {
  const u = user.value
  return !!u && (isSchoolWide(u) || u.role === 'student' || u.role === 'supervisor_manager')
})

/** 先按角色权限收窄年级：年级主任仅本年级，班主任仅本班所在年级 */
const scopedGrades = computed(() => {
  const u = user.value
  const list = grades.value
  if (!u) return list
  if (isSchoolWide(u) || u.role === 'student' || u.role === 'supervisor_manager') return list
  if (u.role === 'grade_director') return list.filter((g) => g.id === u.grade_id)
  if (u.role === 'head_teacher' || u.role === 'deputy_head_teacher') {
    const own = classes.value.find((c) => c.id === u.class_id)
    return list.filter((g) => g.id === own?.grade_id)
  }
  return list
})

const gradeOptions = computed(() => [
  ...(canCrossGrade.value ? [{ label: '全部年级', value: 'all' }] : []),
  ...scopedGrades.value.map((g) => ({ label: g.name, value: g.id })),
])

/** 班级先用 filterClassesForRole 按角色收窄，再按所选年级过滤 */
const scopedClasses = computed(() => filterClassesForRole(classes.value, user.value))
const classOptions = computed(() => [
  { label: '全部班级', value: 'all' },
  ...scopedClasses.value
    .filter((c) => gradeFilter.value === 'all' || c.grade_id === gradeFilter.value)
    .map((c) => ({ label: c.name, value: c.id })),
])

const addSum = computed(() => records.value.filter((r) => r.score > 0).reduce((a, r) => a + r.score, 0))
const subSum = computed(() => Math.abs(records.value.filter((r) => r.score < 0).reduce((a, r) => a + r.score, 0)))

// 切换年级后，若当前班级不在该年级的可选范围内，自动切到「全部班级」
watch(gradeFilter, () => {
  const opts = classOptions.value
  if (!opts.some((o) => o.value === classFilter.value)) {
    classFilter.value = opts[0]?.value ?? 'all'
  }
})

function applyQuick(key: 'today' | 'week') {
  quickRange.value = key
  const now = new Date()
  from.value = ymd(key === 'week' ? mondayOf(now) : now)
  to.value = ymd(now)
  void search()
}

async function search() {
  loading.value = true
  try {
    const p = new URLSearchParams()
    if (from.value) p.set('from', from.value)
    if (to.value) p.set('to', to.value)
    if (gradeFilter.value && gradeFilter.value !== 'all') p.set('grade_id', String(gradeFilter.value))
    if (classFilter.value && classFilter.value !== 'all') p.set('class_id', String(classFilter.value))
    if (typeFilter.value && typeFilter.value !== 'all') p.set('type', String(typeFilter.value))
    // 分析对象：班级记录 / 正副班教师记录
    p.set('target', targetMode.value)
    // 按时间从远到近（旧→新）排序，便于核对/修改录入日期后的时间线
    p.set('sort', 'time_asc')
    p.set('limit', String(visibleLimit.value))
    records.value = await api<any[]>(`/api/records?${p.toString()}`)
  } finally {
    loading.value = false
  }
}

// 切换分析对象后自动重新查询
watch(targetMode, () => { void search() })

/** 逐页加载更早的记录，保证历史录入也能被撤销 */
function loadMore() {
  visibleLimit.value += 500
  void search()
}

/** 仅管理员可就地修改记录日期 */
const isAdmin = computed(() => user.value?.role === 'admin')

/** 从 'YYYY-MM-DD HH:mm:ss' 取日期部分 */
function datePart(s: string): string {
  return (s || '').slice(0, 10)
}

/** 开始编辑某条记录的日期 */
function startEditDate(row: any) {
  editingDateId.value = row.id
  editingDateValue.value = datePart(row.created_at)
}

function cancelEditDate() {
  editingDateId.value = null
  editingDateValue.value = ''
}

/** 保存日期修改：调用后端改写 created_at（保留原时分秒并同步同源记录），随后刷新列表 */
async function saveDate(row: any) {
  if (savingDateId.value !== null) return
  if (!editingDateValue.value) {
    msg.value = '请选择日期'
    msgOk.value = false
    return
  }
  if (editingDateValue.value === datePart(row.created_at)) {
    cancelEditDate()
    return
  }
  msg.value = ''
  savingDateId.value = row.id
  try {
    await api(`/api/records/${row.id}/date`, { method: 'POST', body: { date: editingDateValue.value } })
    msg.value = '✓ 已修改记录日期'
    msgOk.value = true
    cancelEditDate()
    await search()
  } catch (e: any) {
    msg.value = e.message || '修改日期失败'
    msgOk.value = false
  } finally {
    savingDateId.value = null
  }
}

/** 记录查询页的撤销/作废入口：自己录的可以撤，管理员可作废任意记录 */
async function voidOne(row: any) {
  if (voidingId.value !== null) return
  const label = user.value?.role === 'admin' ? '作废' : '撤销'
  if (!window.confirm(`确定${label}这条记录吗？（${row.class_name} · ${row.rule_name}）`)) return
  msg.value = ''
  voidingId.value = row.id
  try {
    await voidRecordApi(row.id)
    msg.value = `✓ 已${label}`
    msgOk.value = true
    await search()
  } catch (e: any) {
    msg.value = e.message || `${label}失败`
    msgOk.value = false
  } finally {
    voidingId.value = null
  }
}

onMounted(async () => {
  initFromStorage()
  const [gradeList, classList] = await Promise.all([
    api<any[]>('/api/admin/grades'),
    api<any[]>('/api/admin/classes'),
  ])
  grades.value = gradeList
  classes.value = classList
  // 无跨年级权限的角色锁定到其可见年级（年级主任本年级 / 班主任本班所在年级）
  if (!canCrossGrade.value) {
    gradeFilter.value = scopedGrades.value[0]?.id ?? 'all'
  }
  await search()
})
</script>
