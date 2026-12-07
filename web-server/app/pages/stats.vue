<template>
  <div class="space-y-5">
    <UCard variant="subtle">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-chart-no-axes-column-increasing" class="size-6 text-primary" />
          <h3 class="font-semibold text-lg text-highlighted">班级评分统计</h3>
        </div>
      </template>
      <div class="grid grid-cols-2 md:grid-cols-3 gap-3 items-end">
        <UFormField label="统计周期">
          <USelect v-model="period" :items="periodOptions" value-key="value" data-testid="period-select" />
        </UFormField>
        <UFormField label="参考日期（留空=今天）"><UInput v-model="refDate" type="date" /></UFormField>
        <UButton icon="i-lucide-chart-column-increasing" :loading="loading" data-testid="stats-btn" @click="run">统计</UButton>
      </div>
      <p class="mt-3 text-sm text-muted" data-testid="stats-range">
        {{ period === 'week' ? '本周（自然周 周一~周日）' : '本月（自然月）' }} 区间：{{ data?.from }} ~ {{ data?.to }}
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
  </div>
</template>

<script setup lang="ts">
const { api, initFromStorage } = useAuth()
const period = ref<'week' | 'month'>('week')
const refDate = ref('')
const data = ref<any>(null)
const loading = ref(false)
const periodOptions = [{ label: '自然周', value: 'week' }, { label: '自然月', value: 'month' }]
const columns = [
  { accessorKey: 'rank', header: '排名' },
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'add_total', header: '加分合计', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'sub_total', header: '扣分合计', meta: { class: { th: 'text-center', td: 'text-center' } } },
  { accessorKey: 'net_score', header: '净分', meta: { class: { th: 'text-center', td: 'text-center' } } },
]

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

watch(period, run)

async function run() {
  loading.value = true
  try {
    const p = new URLSearchParams({ period: period.value })
    if (refDate.value) p.set('ref', refDate.value)
    data.value = await api<any>(`/api/stats/summary?${p.toString()}`)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  initFromStorage()
  run()
})
</script>
