import { signal, Text, View, Scroll, token } from "nsh";
import { Btn, Card, DateField, TopBar, Empty, IconButton, Icon } from "../ui/kit";
import {
  getRecords,
  ApiError,
  todayStr,
  type RecordRow,
} from "../api";

// ---------- 日期小工具 ----------
function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function hhmm(ts: string): string {
  return (ts || "").replace("T", " ").slice(11, 16);
}

/** 扣分行（紧凑单行；全为文明礼仪监督员的扣分，无撤销/无录入入口） */
function DeductLine(props: { row: RecordRow }) {
  const r = () => props.row;
  return (
    <View class="flex-row items-center gap-2 px-3 py-1.5 border-b border-border">
      <Text class="text-xs text-muted-foreground" style={{ width: 36 }}>{hhmm(r().created_at)}</Text>
      <View class="flex-1">
        <View class="flex-row items-center gap-1.5">
          <Text class="text-[15px] font-semibold text-foreground" style={{ numberOfLines: 1 }}>
            {r().rule_name || "—"}
          </Text>
          <Text class="text-xs text-muted-foreground">{r().class_name}</Text>
        </View>
        <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {r().recorder_name || "—"}
          {r().category ? ` · ${r().category}` : ""}
          {r().reason ? ` · ${r().reason}` : ""}
        </Text>
      </View>
      <Text class="text-base font-bold text-danger" style={{ width: 44, textAlign: "right" }}>
        -{Math.abs(r().score)}
      </Text>
    </View>
  );
}

/**
 * 记录查询 · 文明礼仪监督员管理员（只读 · 单页）
 *
 * 只看「文明礼仪监督员的扣分」：请求固定带 type=subtract 与 recorder_role=student。
 * 「按某一天查看」：选日期 → 查看这一天（from = to = 该日）；前后一天可逐日切换。
 * 尽量一屏展示：顶部只有日期一行控制，其余整屏留给记录列表。
 */
export function AdminRecordsPage(props: { onLogout?: () => void }) {
  const day = signal(ymd(new Date()));
  const viewingDay = signal(ymd(new Date())); // 当前查看的日期

  const rows = signal<RecordRow[]>([]);
  const loading = signal(false);
  const loaded = signal(false);
  const error = signal("");
  const offset = signal(0);
  const done = signal(false);
  const PAGE = 100;

  async function search(reset: boolean) {
    if (loading()) return;
    loading.set(true);
    if (reset) error.set("");
    try {
      const off = reset ? 0 : offset();
      const d = viewingDay();
      const data = await getRecords({
        from: d,
        to: d,
        type: "subtract",
        recorder_role: "student",
        limit: PAGE,
        offset: off,
      });
      // 双保险：只收「文明礼仪监督员（student）的扣分」记录
      const filtered = data.filter((r) => r.type === "subtract" && r.recorder_role === "student");
      if (reset) rows.set(filtered);
      else rows.update((list) => [...list, ...filtered]);
      offset.set(off + data.length);
      done.set(data.length < PAGE);
      loaded.set(true);
    } catch (e) {
      error.set(e instanceof ApiError ? e.message : "加载失败");
    } finally {
      loading.set(false);
    }
  }

  /** 按某一天查看：from = to = 目标日期 */
  function viewDay(target?: string) {
    const d = (target ?? day()).trim();
    if (!d) return;
    day.set(d);
    viewingDay.set(d);
    search(true);
  }

  /** 前一天 / 后一天 */
  function shiftDay(delta: number) {
    const parts = (viewingDay() || ymd(new Date())).split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    d.setDate(d.getDate() + delta);
    const next = ymd(d);
    if (next > todayStr()) return; // 不允许未来
    viewDay(next);
  }
  // 初始：今天
  search(true);

  const subSum = () => rows().reduce((s, r) => s + Math.abs(r.score || 0), 0);

  return (
    <View class="flex-1 bg-background">
      <TopBar
        title="记录查询"
        subtitle="文明礼仪监督员 · 扣分"
        action={
          props.onLogout ? (
            <IconButton
              name="logout"
              accessibilityLabel="退出登录"
              tint={token("muted-foreground")}
              onPress={props.onLogout}
            />
          ) : undefined
        }
      />

      <View class="px-3 pt-2 pb-2 gap-2">
        <View class="flex-row items-center gap-2">
          <Btn size="sm" variant="outline" onPress={() => shiftDay(-1)} testID="day-prev">前一天</Btn>
          <View class="flex-1">
            <DateField value={day()} max={todayStr()} onChange={(v) => day.set(v)} testID="day-picker" />
          </View>
          <Btn size="sm" variant="outline" onPress={() => shiftDay(1)} testID="day-next">后一天</Btn>
        </View>
        <View class="flex-row items-center gap-2">
          <Btn class="flex-1" onPress={() => viewDay()} testID="day-view">
            {loading() ? "查询中…" : "查看这一天"}
          </Btn>
          <Btn variant="outline" onPress={() => viewDay(todayStr())} testID="day-today">今天</Btn>
        </View>
        <View class="flex-row items-center justify-between">
          <View class="flex-row items-center gap-1.5">
            <Icon name="calendar" size={14} tint={token("primary")} />
            <Text class="text-xs text-primary font-semibold" testID="day-banner">
              {viewingDay()} 的扣分 · 共 {rows().length} 条
            </Text>
          </View>
          <Text class="text-xs text-danger font-semibold" testID="deduct-sum">
            合计 -{subSum()} 分
          </Text>
        </View>
      </View>

      <If when={error()}>
        <View class="px-3 pb-2">
          <Card class="bg-danger-soft border-danger/30">
            <Text class="text-sm text-danger">{error()}</Text>
            <Btn size="sm" variant="outline" onPress={() => search(true)}>重试</Btn>
          </Card>
        </View>
      </If>

      <If when={loaded() && rows().length === 0}>
        <Empty icon="list" title="这天没有扣分记录" hint="换一个日期看看（前一天 / 后一天）" />
      </If>

      <Scroll class="flex-1" testID="records-scroll" onScrollEnd={() => {
        if (!done() && !loading()) search(false);
      }}>
        <View class="px-3 pb-4">
          <View class="rounded-card border border-border bg-card overflow-hidden">
            <Each of={rows()} key={(r) => String(r.id)}>
              {(item) => <DeductLine row={item()} />}
            </Each>
          </View>
          <If when={loading()}>
            <View class="py-3 items-center">
              <Text class="text-sm text-muted-foreground">加载中…</Text>
            </View>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
