<template>
  <div class="space-y-5">
    <UCard variant="subtle">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-chart-no-axes-column-increasing" class="size-6 text-primary" />
          <h3 class="font-semibold text-lg text-highlighted">班级评分统计</h3>
        </div>
      </template>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
        <UFormField label="开始日期"><UInput v-model="fromDate" type="date" data-testid="stats-from" /></UFormField>
        <UFormField label="结束日期"><UInput v-model="toDate" type="date" data-testid="stats-to" /></UFormField>
        <UButton icon="i-lucide-chart-column-increasing" :loading="loading" data-testid="stats-btn" @click="run">统计</UButton>
        <UButton variant="soft" icon="i-lucide-rotate-ccw" data-testid="stats-reset" @click="resetToWeek">恢复本周</UButton>
      </div>
      <p class="mt-3 text-sm text-muted" data-testid="stats-range">
        统计区间：{{ data?.from }} ~ {{ data?.to }}
      </p>
    </UCard>

    <UCard
      v-for="g in gradeGroups"
      :key="g.grade_id ?? g.grade_name"
      variant="subtle"
      data-testid="stats-table"
    >
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-trophy" class="size-5 text-primary" />
          <h3 class="font-semibold text-highlighted">{{ g.grade_name }}排名</h3>
        </div>
      </template>
      <UTable :data="g.rows" :columns="columns" :empty-state="{ label: '暂无数据' }">
        <template #rank-cell="{ row }">
          <UBadge :color="row.original.rank === 1 ? 'warning' : 'neutral'" variant="subtle" size="sm">
            {{ row.original.rank }}
          </UBadge>
        </template>
        <template #add_total-cell="{ row }"><span class="text-success font-semibold">+{{ row.original.add_total }}</span></template>
        <template #sub_total-cell="{ row }"><span class="text-error font-semibold">-{{ row.original.sub_total }}</span></template>
        <template #net_score-cell="{ row }">
          <span :class="row.original.net_score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">{{ row.original.net_score }}</span>
        </template>
      </UTable>
    </UCard>

    <UCard v-if="!gradeGroups.length">
      <UEmpty icon="i-lucide-chart-no-axes-combined" title="暂无数据" description="换个统计周期或参考日期试试" />
    </UCard>

    <!-- 教师视角：年级主任 / 德育主任的加减分落到班级正、副班主任名下后的教师排名 -->
    <UCard v-if="teacherGroups.length" variant="subtle" data-testid="teacher-stats-table">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-user-check" class="size-5 text-primary" />
          <h3 class="font-semibold text-highlighted">教师加减分排名（正/副班主任名下）</h3>
        </div>
      </template>
      <div class="space-y-4">
        <div v-for="g in teacherGroups" :key="g.grade_id">
          <h4 class="mb-1 text-sm font-medium text-muted">{{ g.grade_name }}</h4>
          <UTable :data="g.rows" :columns="teacherColumns" :empty-state="{ label: '暂无数据' }">
            <template #rank-cell="{ row }">
              <UBadge :color="row.original.rank === 1 ? 'warning' : 'neutral'" variant="subtle" size="sm">
                {{ row.original.rank }}
              </UBadge>
            </template>
            <template #teacher_role-cell="{ row }">
              <UBadge :color="row.original.teacher_role === 'deputy_head_teacher' ? 'info' : 'primary'" variant="subtle" size="sm">
                {{ row.original.teacher_role === 'deputy_head_teacher' ? '副班主任' : '班主任' }}
              </UBadge>
            </template>
            <template #add_total-cell="{ row }"><span class="text-success font-semibold">+{{ row.original.add_total }}</span></template>
            <template #sub_total-cell="{ row }"><span class="text-error font-semibold">-{{ row.original.sub_total }}</span></template>
            <template #net_score-cell="{ row }">
              <span :class="row.original.net_score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">{{ row.original.net_score }}</span>
            </template>
          </UTable>
        </div>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
const { api, initFromStorage } = useAuth()
const fromDate = ref('')
const toDate = ref('')
const data = ref<any>(null)
const loading = ref(false)
const columns = [
  { accessorKey: 'rank', header: '排名' },
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'add_total', header: '加分合计', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'sub_total', header: '扣分合计', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'net_score', header: '净分', meta: { class: { th: 'text-center', td: 'text-center' } } },
]

const teacherColumns = [
  { accessorKey: 'rank', header: '排名' },
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'teacher_name', header: '教师' },
  { accessorKey: 'teacher_role', header: '岗位' },
  { accessorKey: 'add_total', header: '加分合计', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'sub_total', header: '扣分合计', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'net_score', header: '净分', meta: { class: { th: 'text-center', td: 'text-center' } } },
]

/** 教师视角分组：按年级聚合后端返回的 teacher_rows，组内按「班级号+正副班」排序（正班在副班前） */
const teacherGroups = computed(() => {
  const list = (data.value?.teacher_rows || []) as any[]
  if (!list.length) return []
  const byGrade = new Map<string | number, any[]>()
  for (const r of list) {
    const key = r.grade_id ?? r.grade_name
    if (!byGrade.has(key)) byGrade.set(key, [])
    byGrade.get(key)!.push(r)
  }
  return Array.from(byGrade, ([grade_id, rows]) => ({
    grade_id,
    grade_name: rows[0]?.grade_name ?? '',
    rows: [...rows].sort((a, b) =>
      (Number(a.class_id) - Number(b.class_id)) || (Number(a.role_order) - Number(b.role_order))),
  }))
})

/** 优先读后端分组结果；兼容旧响应：按 grade_name 从 rows 临时分组并重排名 */
const gradeGroups = computed(() => {
  const d = data.value
  if (!d) return []
  if (Array.isArray(d.groups) && d.groups.length) {
    return d.groups.map((g: any) => ({
      grade_id: g.grade_id ?? g.grade_name,
      grade_name: g.grade_name,
      rows: Array.isArray(g.rows) ? g.rows : [],
    }))
  }
  const byGrade = new Map<string, any[]>()
  for (const r of (d.rows || []) as any[]) {
    const key = String(r.grade_name ?? '')
    if (!byGrade.has(key)) byGrade.set(key, [])
    byGrade.get(key)!.push(r)
  }
  return Array.from(byGrade, ([grade_name, rows]) => ({
    grade_id: rows[0]?.grade_id ?? grade_name,
    grade_name,
    rows: [...rows]
      .sort((a, b) => b.net_score - a.net_score || b.add_total - a.add_total)
      .map((r, i) => ({ ...r, rank: i + 1 })),
  }))
})

watch([fromDate, toDate], run)

/** 计算当前自然周（周一~周日）的起止日期，格式 YYYY-MM-DD */
function currentWeek(): [string, string] {
  const d = new Date()
  const diffToMon = (d.getDay() + 6) % 7
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMon)
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
  const fmt = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  return [fmt(start), fmt(end)]
}

/** 恢复为本周自然周区间并统计（赋值触发 watch 自动统计） */
function resetToWeek() {
  const [f, t] = currentWeek()
  fromDate.value = f
  toDate.value = t
}

async function run() {
  // 起止都必须有值；若开始晚于结束，自动对调
  let f = fromDate.value
  let t = toDate.value
  if (!f || !t) return
  if (f > t) { const tmp = f; f = t; t = tmp }
  loading.value = true
  try {
    const p = new URLSearchParams({ from: f, to: t })
    data.value = await api<any>(`/api/stats/summary?${p.toString()}`)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  initFromStorage()
  const [f, t] = currentWeek()
  // 赋值会触发 watch([fromDate, toDate]) 自动统计，无需再手动 run
  fromDate.value = f
  toDate.value = t
})
</script>
