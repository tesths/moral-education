<template>
  <div class="mine">
    <!-- 本周概览（按日期筛选时隐藏，避免「本周」数字只统计了所选当天；当天汇总见筛选条） -->
    <div v-if="!filterDate" class="mine-stats">
      <div class="mine-stat">
        <span class="mine-stat__icon is-primary">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="m9 14 2 2 4-4"/></svg>
        </span>
        <b class="mine-stat__val is-primary">{{ weekRows.length }}</b>
        <span class="mine-stat__label">本周提交</span>
      </div>
      <div class="mine-stat">
        <span class="mine-stat__icon is-success">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>
        </span>
        <b class="mine-stat__val is-success">+{{ weekAdd }}</b>
        <span class="mine-stat__label">本周加分</span>
      </div>
      <div class="mine-stat">
        <span class="mine-stat__icon is-danger">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 7 6 6 4-4 8 8"/><path d="M17 17h4v-4"/></svg>
        </span>
        <b class="mine-stat__val is-danger">-{{ weekSub }}</b>
        <span class="mine-stat__label">本周扣分</span>
      </div>
    </div>

    <div v-if="error" class="mine-alert">
      <span>{{ error }}</span>
      <button type="button" :disabled="voidingId !== null" @click="load(true)">重试</button>
    </div>

    <!-- 日期筛选：选择某一天，只看自己当天的记录（扣分/加分）；不选则看全部 -->
    <div class="mine-filter">
      <label class="mine-filter__label" for="mine-date">按日期筛选</label>
      <input
        id="mine-date"
        v-model="filterDate"
        type="date"
        class="mine-filter__input"
        :max="today"
        data-testid="mine-date"
        @change="onFilterDate"
      />
      <button
        v-if="filterDate"
        type="button"
        class="mine-filter__clear"
        data-testid="mine-date-clear"
        @click="clearFilterDate"
      >查看全部</button>
      <span v-if="filterDate" class="mine-filter__hint">
        {{ filterDate }} 当天：合计
        <b :class="dayNet >= 0 ? 'is-success' : 'is-danger'">{{ dayNet >= 0 ? '+' : '' }}{{ dayNet }}</b>
        分
      </span>
    </div>

    <div v-if="loaded && rows.length === 0" class="mine-empty">
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#c3c7cd" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="m9 14 2 2 4-4"/></svg>
      <p class="mine-empty__title">{{ filterDate ? '这一天没有提交记录' : '还没有提交记录' }}</p>
      <p class="mine-empty__hint">{{ filterDate ? '换一个日期看看，或点「查看全部」' : '去「录入」页开始打分，提交后会出现在这里' }}</p>
    </div>

    <div v-else class="mine-list">
      <div
        v-for="r in rows"
        :key="r.id"
        class="mine-row"
        :class="{ 'is-void': r.status === 'void' }"
      >
        <div class="mine-row__main">
          <div class="mine-row__title">
            <span class="mine-row__rule">{{ r.rule_name || '—' }}</span>
            <span v-if="r.status === 'void'" class="mine-row__void">已作废</span>
          </div>
          <div class="mine-row__meta">
            {{ r.class_name }}<template v-if="r.category"> · {{ r.category }}</template><template v-if="r.reason"> · {{ r.reason }}</template>
            <span class="mine-row__dot">·</span>{{ fmt(r.created_at) }}
          </div>
        </div>
        <span class="mine-row__score" :class="isSub(r) ? 'is-danger' : 'is-success'">
          {{ isSub(r) ? '-' : '+' }}{{ Math.abs(r.score) }}
        </span>
        <button
          v-if="r.status !== 'void'"
          type="button"
          class="mine-row__undo"
          aria-label="撤销这条记录"
          :disabled="loading || voidingId !== null"
          @click="doVoid(r)"
          :data-testid="`void-${r.id}`"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
        </button>
      </div>

      <div v-if="loading" class="mine-loading">{{ refreshing ? '刷新中…' : '加载中…' }}</div>
      <div v-else-if="done && rows.length > 0" class="mine-end">已加载全部</div>
      <div v-else-if="loaded" class="mine-end">
        <UButton variant="soft" size="sm" :disabled="voidingId !== null" @click="load(false)">加载更多</UButton>
      </div>
    </div>

    <transition name="rec-toast">
      <div v-if="toastMsg" class="rec-toast">{{ toastMsg }}</div>
    </transition>
  </div>
</template>

<script setup lang="ts">
const { api, voidRecord } = useAuth()
onMounted(() => load(true))

const rows = ref<any[]>([])
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const done = ref(false)
const refreshing = ref(false)
const offset = ref(0)
const voidingId = ref<number | null>(null)
const PAGE = 100

// 日期筛选：'' = 全部；'YYYY-MM-DD' = 只看当天
const filterDate = ref('')
const p2 = (n: number) => String(n).padStart(2, '0')
const now0 = new Date()
const today = `${now0.getFullYear()}-${p2(now0.getMonth() + 1)}-${p2(now0.getDate())}`

function onFilterDate() {
  load(true)
}
function clearFilterDate() {
  if (!filterDate.value) return
  filterDate.value = ''
  load(true)
}

// 筛选当天（已加载的本人的记录）加减分净额
const dayNet = computed(() => {
  if (!filterDate.value) return 0
  return rows.value
    .filter((r) => r.status === 'active' && (r.created_at || '').slice(0, 10) === filterDate.value)
    .reduce((s, r) => s + (typeof r.score === 'number' ? r.score : 0), 0)
})


const toastMsg = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(toastTimer))
function showToast(msg: string) {
  toastMsg.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastMsg.value = ''), 2400)
}

async function load(reset: boolean) {
  if (loading.value || voidingId.value !== null) return
  loading.value = true
  if (reset) refreshing.value = true
  error.value = ''
  try {
    const off = reset ? 0 : offset.value
    const params = new URLSearchParams({ mine: '1', limit: String(PAGE), offset: String(off) })
    // 日期筛选：from/to 都取所选当天（服务端按 date(created_at) 过滤）
    if (filterDate.value) {
      params.set('from', filterDate.value)
      params.set('to', filterDate.value)
    }
    const data = await api<any[]>(`/api/records?${params.toString()}`)
    if (reset) rows.value = data
    else rows.value = [...rows.value, ...data]
    offset.value = off + data.length
    done.value = data.length < PAGE
    loaded.value = true
  } catch (e: any) {
    error.value = e.message || '加载失败'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function doVoid(r: any) {
  if (loading.value || voidingId.value !== null) return
  voidingId.value = r.id
  try {
    await voidRecord(r.id)
    rows.value = rows.value.map((x) => (x.id === r.id ? { ...x, status: 'void' } : x))
    // 撤销后的记录不再占用服务端活跃记录的分页位置。
    offset.value = Math.max(0, offset.value - 1)
    showToast('已撤销')
  } catch (e: any) {
    showToast(e.message || '撤销失败')
  } finally {
    voidingId.value = null
  }
}

function isSub(r: any): boolean {
  return r.type === 'subtract' || r.score < 0
}
function fmt(ts: string): string {
  if (!ts) return ''
  return ts.replace('T', ' ').slice(0, 16)
}

// 本周一 00:00 起
function weekStartStr(): string {
  const d = new Date()
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const weekStart = weekStartStr()
const weekRows = computed(() => rows.value.filter((r) => r.status === 'active' && (r.created_at || '').slice(0, 10) >= weekStart))
const weekAdd = computed(() => weekRows.value.filter((r) => r.type === 'add').reduce((s, r) => s + Math.abs(r.score), 0))
const weekSub = computed(() => weekRows.value.filter((r) => r.type === 'subtract').reduce((s, r) => s + Math.abs(r.score), 0))
</script>

<style scoped>
.mine { padding: 12px 14px calc(env(safe-area-inset-bottom) + 20px); }
.mine-stats { display: flex; gap: 10px; margin-bottom: 14px; }
.mine-stat {
  flex: 1; background: #fff; border: 1px solid #eceef1; border-radius: 14px;
  padding: 12px 10px; display: flex; flex-direction: column; gap: 5px;
}
.mine-stat__icon {
  width: 28px; height: 28px; border-radius: 999px; display: flex; align-items: center; justify-content: center;
}
.mine-stat__icon.is-primary { background: rgba(185,28,28,.1); color: #b91c1c; }
.mine-stat__icon.is-success { background: rgba(22,163,74,.1); color: #16a34a; }
.mine-stat__icon.is-danger { background: rgba(220,38,38,.1); color: #dc2626; }
.mine-stat__val { font-size: 20px; font-weight: 800; }
.mine-stat__val.is-primary { color: #b91c1c; }
.mine-stat__val.is-success { color: #16a34a; }
.mine-stat__val.is-danger { color: #dc2626; }
.mine-stat__label { font-size: 12px; color: #8a8f98; }

.mine-list { background: #fff; border: 1px solid #eceef1; border-radius: 14px; overflow: hidden; }
.mine-row { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border-bottom: 1px solid #f0f1f3; }
.mine-row:last-child { border-bottom: 0; }
.mine-row.is-void { opacity: .5; }
.mine-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.mine-row__title { display: flex; align-items: center; gap: 8px; }
.mine-row__rule { font-size: 15px; font-weight: 600; color: #111827; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mine-row__void { font-size: 11px; font-weight: 600; color: #8a8f98; background: #f1f2f4; border-radius: 999px; padding: 1px 7px; flex-shrink: 0; }
.mine-row__meta { font-size: 12px; color: #8a8f98; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mine-row__dot { margin: 0 4px; }
.mine-row__score { width: 46px; text-align: right; font-size: 16px; font-weight: 800; flex-shrink: 0; }
.mine-row__score.is-danger { color: #dc2626; }
.mine-row__score.is-success { color: #16a34a; }
.mine-row__undo { flex-shrink: 0; width: 40px; height: 40px; border: 0; background: transparent; color: #dc2626; border-radius: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }
.mine-row__undo:active { background: #fdecec; }
.mine-loading, .mine-end { text-align: center; font-size: 13px; color: #9aa0a8; padding: 16px 0; }

.mine-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 48px 20px; text-align: center; }
.mine-empty__title { font-size: 15px; font-weight: 600; color: #6b7280; margin: 8px 0 0; }
.mine-empty__hint { font-size: 13px; color: #9aa0a8; margin: 0; }

.mine-alert { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #fdecec; color: #b91c1c; font-size: 13px; border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; }
.mine-alert button { border: 0; background: #fff; color: #b91c1c; font-weight: 700; border-radius: 8px; padding: 6px 14px; cursor: pointer; }

.mine-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; background: #fff; border: 1px solid #eceef1; border-radius: 12px; padding: 10px 12px; }
.mine-filter__label { font-size: 13px; font-weight: 600; color: #6b7280; }
.mine-filter__input { border: 1px solid #d9dce1; border-radius: 8px; padding: 6px 10px; font-size: 14px; color: #111827; background: #fff; -webkit-appearance: none; }
.mine-filter__input:focus { outline: none; border-color: #b91c1c; }
.mine-filter__clear { border: 0; background: #f4f5f7; color: #374151; font-size: 13px; font-weight: 600; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
.mine-filter__clear:active { background: #e9eaed; }
.mine-filter__hint { font-size: 13px; color: #8a8f98; margin-left: auto; }
.mine-filter__hint .is-success { color: #16a34a; }
.mine-filter__hint .is-danger { color: #dc2626; }

.rec-toast {
  position: fixed; left: 50%; transform: translateX(-50%);
  bottom: calc(env(safe-area-inset-bottom) + 88px); z-index: 60;
  padding: 11px 18px; border-radius: 12px; font-size: 14px; font-weight: 600; color: #fff;
  background: #16a34a; box-shadow: 0 8px 24px rgba(0,0,0,.18);
}
.rec-toast-enter-active, .rec-toast-leave-active { transition: opacity .2s, transform .2s; }
.rec-toast-enter-from, .rec-toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }
</style>
