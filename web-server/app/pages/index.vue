<template>
  <div class="space-y-5">
    <div v-if="loading" class="py-16">
      <UProgress animation="carousel" />
      <p class="mt-4 text-center text-sm text-muted">加载中…</p>
    </div>

    <!-- 监督员：只看自己的概览 -->
    <UCard v-else-if="user?.role === 'student'" variant="subtle">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-clipboard-check" class="size-5 text-primary" />
          <h3 class="font-semibold text-highlighted">本周概览</h3>
        </div>
      </template>
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-sm text-muted">我提交的检查记录</p>
          <p class="mt-1 text-4xl font-bold text-primary">{{ myCount }}</p>
          <p class="mt-1 text-sm text-muted">条</p>
        </div>
        <UCard v-if="latest" variant="soft" class="min-w-0 flex-1 sm:max-w-md">
          <p class="text-xs text-muted">最近一条</p>
          <p class="mt-1 text-sm text-highlighted truncate">
            {{ latest.class_name }} · {{ latest.rule_name || '自定义' }}
            <span :class="latest.score > 0 ? 'text-success' : 'text-error'" class="font-semibold">
              {{ latest.score > 0 ? '+' : '' }}{{ latest.score }}
            </span>
          </p>
        </UCard>
      </div>
    </UCard>

    <!-- 班主任：压缩工作台，只展示本班数据（接口已按本班过滤），不显示排名 -->
    <template v-else-if="user?.role === 'head_teacher' || user?.role === 'deputy_head_teacher'">
      <!-- 顶部标题与本周区间 -->
      <div class="flex items-baseline justify-between flex-wrap gap-2">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-chart-no-axes-column-increasing" class="size-6 text-primary" />
          <h3 class="text-xl font-semibold text-highlighted">本班分数概览</h3>
        </div>
        <UBadge color="primary" variant="subtle" icon="i-lucide-calendar-days" size="md">
          本周区间：{{ weekStats?.from }} ~ {{ weekStats?.to }}
        </UBadge>
      </div>

      <!-- 我自己的分数（本周）：年级主任/德育主任加减分落到我名下的合计 -->
      <UCard variant="subtle" data-testid="my-own-score">
        <div class="flex items-baseline justify-between flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-user-round-check" class="size-5 text-primary" />
            <h4 class="font-semibold text-highlighted">我的分数（本周）</h4>
          </div>
          <div class="flex items-center gap-3 text-sm">
            <span class="text-muted">加分 <b class="text-success">+{{ myOwnWeek?.add_total ?? 0 }}</b></span>
            <span class="text-muted">扣分 <b class="text-error">-{{ myOwnWeek?.sub_total ?? 0 }}</b></span>
            <span class="text-muted">净分
              <b :class="(myOwnWeek?.net_score ?? 0) >= 0 ? 'text-success' : 'text-error'">{{ myOwnWeek?.net_score ?? 0 }}</b>
            </span>
          </div>
        </div>
      </UCard>

      <!-- 本班分数概览（本周）：加分合计 / 扣分合计 / 净分 -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <UCard variant="subtle">
          <p class="text-sm text-muted">加分合计</p>
          <p class="mt-1 text-3xl font-bold text-success">+{{ classWeek?.add_total ?? 0 }}</p>
        </UCard>
        <UCard variant="subtle">
          <p class="text-sm text-muted">扣分合计</p>
          <p class="mt-1 text-3xl font-bold text-error">-{{ classWeek?.sub_total ?? 0 }}</p>
        </UCard>
        <UCard variant="subtle">
          <p class="text-sm text-muted">净分</p>
          <p
            class="mt-1 text-3xl font-bold"
            :class="(classWeek?.net_score ?? 0) >= 0 ? 'text-success' : 'text-error'"
          >{{ classWeek?.net_score ?? 0 }}</p>
        </UCard>
      </div>

      <!-- 本周扣分项明细：按项目聚合，无排名列 -->
      <UCard variant="subtle">
        <template #header>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-list-minus" class="size-5 text-error" />
            <h4 class="font-semibold text-highlighted">本周扣分项明细</h4>
          </div>
        </template>
        <UTable :data="weekSubItems" :columns="subColumns" :empty-state="{ label: '本周暂无扣分记录' }">
          <template #total-cell="{ row }">
            <span class="text-error font-semibold">-{{ row.original.total }}</span>
          </template>
        </UTable>
      </UCard>

      <!-- 统计区块：周期切换 + 本班统计表 -->
      <UCard variant="subtle">
        <template #header>
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-chart-column-increasing" class="size-5 text-primary" />
              <h4 class="font-semibold text-highlighted">本班统计</h4>
            </div>
            <USelect v-model="myPeriod" :items="myPeriodOptions" value-key="value" size="sm" class="w-28" />
          </div>
        </template>
        <p class="mb-3 text-sm text-muted">统计区间：{{ myStats?.from }} ~ {{ myStats?.to }}</p>
        <UTable :data="myStatsRows" :columns="myColumns" :empty-state="{ label: '本周期暂无数据' }">
          <template #add_total-cell="{ row }">
            <span class="text-success font-semibold">+{{ row.original.add_total }}</span>
          </template>
          <template #sub_total-cell="{ row }">
            <span class="text-error font-semibold">-{{ row.original.sub_total }}</span>
          </template>
          <template #net_score-cell="{ row }">
            <span :class="row.original.net_score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">{{ row.original.net_score }}</span>
          </template>
        </UTable>
      </UCard>
    </template>

    <template v-else>
      <!-- 顶部标题与统计区间 -->
      <div class="flex items-baseline justify-between flex-wrap gap-2">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-chart-no-axes-column-increasing" class="size-6 text-primary" />
          <h3 class="text-xl font-semibold text-highlighted" data-testid="workbench-title">
            {{ user?.role === 'grade_director' ? '年级主任工作台' : '本周概览' }}
          </h3>
        </div>
        <UBadge color="primary" variant="subtle" icon="i-lucide-calendar-days" size="md">
          统计区间：{{ stats?.from }} ~ {{ stats?.to }}
        </UBadge>
      </div>

      <UEmpty
        v-if="groups.length === 0"
        icon="i-lucide-inbox"
        title="本周暂无班级数据"
        description="有评分记录后，这里会按年级展示班级排名"
      />

      <UCard v-for="g in groups" :key="g.grade_id ?? g.grade_name" variant="subtle">
        <template #header>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-trophy" class="size-5 text-primary" />
            <h4 class="font-semibold text-highlighted">{{ g.grade_name }}排名</h4>
          </div>
        </template>
        <UTable :data="g.rows" :columns="columns" :empty-state="{ label: '本周暂无班级数据' }">
          <template #rank-cell="{ row }">
            <UBadge :color="row.original.rank === 1 ? 'warning' : 'neutral'" variant="subtle" size="sm">
              {{ row.original.rank }}
            </UBadge>
          </template>
          <template #add_total-cell="{ row }">
            <span class="text-success font-semibold">+{{ row.original.add_total }}</span>
          </template>
          <template #sub_total-cell="{ row }">
            <span class="text-error font-semibold">-{{ row.original.sub_total }}</span>
          </template>
          <template #net_score-cell="{ row }">
            <span :class="row.original.net_score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">
              {{ row.original.net_score }}
            </span>
          </template>
        </UTable>
      </UCard>

      <!-- 正副班（教师）加减分：排在班级分数下方，按「班级1→6，先正班再副班」 -->
      <UCard v-if="teacherGroups.length" variant="subtle" data-testid="workbench-teacher-section">
        <template #header>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-user-check" class="size-5 text-primary" />
            <h4 class="font-semibold text-highlighted">正副班加减分（教师名下）</h4>
            <span class="text-xs text-muted">按班级顺序、先正班后副班</span>
          </div>
        </template>
        <div class="space-y-4">
          <div v-for="g in teacherGroups" :key="g.grade_id">
            <h5 class="mb-1 text-sm font-medium text-muted">{{ g.grade_name }}</h5>
            <UTable :data="g.rows" :columns="teacherColumns" :empty-state="{ label: '暂无正副班数据' }">
              <template #teacher_role-cell="{ row }">
                <UBadge :color="row.original.teacher_role === 'deputy_head_teacher' ? 'info' : 'primary'" variant="subtle" size="sm">
                  {{ row.original.teacher_role === 'deputy_head_teacher' ? '副班' : '正班' }}
                </UBadge>
              </template>
              <template #add_total-cell="{ row }">
                <span class="text-success font-semibold">+{{ row.original.add_total }}</span>
              </template>
              <template #sub_total-cell="{ row }">
                <span class="text-error font-semibold">-{{ row.original.sub_total }}</span>
              </template>
              <template #net_score-cell="{ row }">
                <span :class="row.original.net_score >= 0 ? 'text-success' : 'text-error'" class="font-semibold">
                  {{ row.original.net_score }}
                </span>
              </template>
            </UTable>
          </div>
        </div>
      </UCard>
    </template>
  </div>
</template>

<script setup lang="ts">
interface StatRow {
  class_id: number
  class_name: string
  grade_name: string
  add_total: number
  sub_total: number
  net_score: number
  rank: number
}

interface StatGroup {
  grade_id?: number | string
  grade_name: string
  rows: StatRow[]
}

interface SubItem {
  rule_name: string
  count: number
  total: number
}

const { user, api, fetchMe, initFromStorage } = useAuth()

const loading = ref(true)
const stats = ref<any>(null)
const myCount = ref(0)
const latest = ref<any>(null)

// 班主任专用：本周概览 / 本周扣分记录 / 底部周期统计
const weekStats = ref<any>(null)
const weekSubRecords = ref<any[]>([])
const myStats = ref<any>(null)
const myPeriod = ref<'week' | 'month'>('week')

const myPeriodOptions = [
  { label: '本周', value: 'week' },
  { label: '本月', value: 'month' },
]

/** Nuxt UI v4 的列 meta.class 为 { th, td } 结构，用于分值/净分列水平居中 */
const centered = { class: { th: 'text-center', td: 'text-center' } }

const columns = [
  { accessorKey: 'rank', header: '排名' },
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'add_total', header: '加分', meta: centered },
  { accessorKey: 'sub_total', header: '扣分', meta: centered },
  { accessorKey: 'net_score', header: '净分', meta: centered },
]

/** 班主任本周扣分项明细（按项目聚合，无排名列） */
const subColumns = [
  { accessorKey: 'rule_name', header: '项目' },
  { accessorKey: 'count', header: '次数', meta: centered },
  { accessorKey: 'total', header: '扣分合计', meta: centered },
]

/** 班主任本班统计表 */
const myColumns = [
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'add_total', header: '加分', meta: centered },
  { accessorKey: 'sub_total', header: '扣分', meta: centered },
  { accessorKey: 'net_score', header: '净分', meta: centered },
]

/** 仅在旧响应（无 groups）时用于按年级排顺序 */
const CN_NUM: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
function gradeOrder(g: StatGroup): number {
  const id = Number(g.grade_id)
  if (Number.isFinite(id) && id > 0) return id
  return CN_NUM[g.grade_name.charAt(0)] ?? 999
}

/** 优先使用后端新增的 groups；旧响应则按 grade_name 分组并在前端按年级独立排名 */
const groups = computed<StatGroup[]>(() => {
  const s = stats.value
  if (!s) return []
  if (Array.isArray(s.groups)) return s.groups as StatGroup[]

  const byGrade = new Map<string, StatRow[]>()
  for (const row of (s.rows || []) as StatRow[]) {
    const key = row.grade_name || '其他'
    if (!byGrade.has(key)) byGrade.set(key, [])
    byGrade.get(key)!.push(row)
  }
  return Array.from(byGrade, ([grade_name, rows]) => ({
    grade_id: (rows[0] as any)?.grade_id ?? grade_name,
    grade_name,
    rows: [...rows]
      .sort((a, b) => Number(b.net_score) - Number(a.net_score) || Number(b.add_total) - Number(a.add_total))
      .map((r, i) => ({ ...r, rank: i + 1 })),
  })).sort((a, b) => gradeOrder(a) - gradeOrder(b))
})

/** 班主任：接口已按本班过滤，rows 至多一行 */
const classWeek = computed<StatRow | null>(() => ((weekStats.value?.rows || []) as StatRow[])[0] ?? null)

/** 我的分数（本周）：从 stats.teacher_rows 里取 target_teacher_user_id = 我 的那一行 */
const myOwnWeek = computed<any | null>(() => {
  const rows = (weekStats.value?.teacher_rows || []) as any[]
  return rows.find((r) => Number(r.teacher_id) === Number(user.value?.id)) ?? null
})

/** 正副班（教师）表列 */
const teacherColumns = [
  { accessorKey: 'class_name', header: '班级' },
  { accessorKey: 'teacher_name', header: '教师' },
  { accessorKey: 'teacher_role', header: '岗位', meta: centered },
  { accessorKey: 'add_total', header: '加分', meta: centered },
  { accessorKey: 'sub_total', header: '扣分', meta: centered },
  { accessorKey: 'net_score', header: '净分', meta: centered },
]

/**
 * 正副班分组：按年级聚合 stats.teacher_rows，组内保持后端返回顺序
 * （SQL 已按「班级号升序 + 正班在副班前」排列）。
 */
const teacherGroups = computed<{ grade_id: any; grade_name: string; rows: any[] }[]>(() => {
  const list = ((stats.value?.teacher_rows || []) as any[])
  if (!list.length) return []
  const byGrade = new Map<any, any[]>()
  for (const r of list) {
    const key = r.grade_id ?? r.grade_name
    if (!byGrade.has(key)) byGrade.set(key, [])
    byGrade.get(key)!.push(r)
  }
  return Array.from(byGrade, ([grade_id, rows]) => {
    const sorted = [...rows].sort((a, b) =>
      (Number(a.class_id) - Number(b.class_id)) || (Number(a.role_order) - Number(b.role_order)))
    return { grade_id, grade_name: rows[0]?.grade_name ?? '', rows: sorted }
  }).sort((a, b) => gradeOrder(a as any) - gradeOrder(b as any))
})

/** 本周扣分记录按项目（rule_name）聚合：次数 + 扣分合计 */
const weekSubItems = computed<SubItem[]>(() => {
  const map = new Map<string, SubItem>()
  for (const r of weekSubRecords.value) {
    const name = String(r.rule_name || '自定义')
    const item = map.get(name) ?? { rule_name: name, count: 0, total: 0 }
    item.count += 1
    // 扣分记录在库里 score 为负数，取绝对值作为扣分合计
    item.total += Math.abs(Number(r.score) || 0)
    map.set(name, item)
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total || b.count - a.count)
})

/** 底部统计表只展示本班这一行 */
const myStatsRows = computed<StatRow[]>(() => {
  const row = ((myStats.value?.rows || []) as StatRow[])[0]
  return row ? [row] : []
})

async function loadMyStats() {
  try {
    myStats.value = await api<any>(`/api/stats/summary?period=${myPeriod.value}`)
  } catch (e) {
    // 401 由 api 内部处理跳转
  }
}

watch(myPeriod, loadMyStats)

onMounted(async () => {
  initFromStorage()
  try {
    // 用 localStorage 缓存的用户身份立即决定要拉哪个数据接口，
    // 同时并行刷新用户信息（fetchMe），避免「先等 me 再拉数据」的串行瀑布。
    // 若缓存为空（首次/换设备），退化为先 await fetchMe。
    let role = user.value?.role
    if (!role) {
      await fetchMe()
      role = user.value?.role
    } else {
      // 后台并行刷新鉴权信息，不阻塞首屏数据
      fetchMe().catch(() => {})
    }
    if (role === 'student') {
      // /api/records 现返回权限范围内全部记录，先按提交人过滤，保证「我提交的」名副其实
      const all = await api<any[]>('/api/records')
      const mine = all.filter((r) => r.recorder_user_id === user.value?.id)
      myCount.value = mine.length
      latest.value = mine[0] || null
    } else if (role === 'head_teacher' || role === 'deputy_head_teacher') {
      weekStats.value = await api<any>('/api/stats/summary?period=week')
      const p = new URLSearchParams({ type: 'subtract', target: 'class' })
      if (weekStats.value?.from) p.set('from', weekStats.value.from)
      if (weekStats.value?.to) p.set('to', weekStats.value.to)
      // 第二段查询依赖统计返回的 from/to 区间，无法提前并行；但这里只是本班少量记录
      weekSubRecords.value = await api<any[]>(`/api/records?${p.toString()}`)
      myStats.value = weekStats.value
    } else {
      stats.value = await api<any>('/api/stats/summary?period=week')
    }
  } catch (e) {
    // 401 由 api 内部处理跳转
  } finally {
    loading.value = false
  }
})
</script>
