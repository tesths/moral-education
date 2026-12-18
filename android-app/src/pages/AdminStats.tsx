import { signal, Text, View, Scroll, token } from "nsh";
import { Btn, Card, DateField, Label, TopBar, Empty, Icon } from "../ui/kit";
import { getStatsSummary, ApiError, todayStr, type StatsSummary, type StatGroup, type StatRow, type TeacherStatRow } from "../api";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** 本周一 */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = x.getDay() || 7;
  x.setDate(x.getDate() - (day - 1));
  return x;
}
/** 本周日（周一 + 6 天） */
function sundayOf(d: Date): Date {
  const m = mondayOf(d);
  m.setDate(m.getDate() + 6);
  return m;
}

function ClassRankRow(props: { row: StatRow }) {
  const r = () => props.row;
  return (
    <View class="flex-row items-center gap-2 px-3 py-2 border-b border-border">
      <View class={`size-6 items-center justify-center rounded-full ${r().rank === 1 ? "bg-primary/10" : "bg-muted"}`}>
        <Text class={`text-xs font-bold ${r().rank === 1 ? "text-primary" : "text-muted-foreground"}`}>{r().rank}</Text>
      </View>
      <Text class="flex-1 text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
        {r().class_name}
      </Text>
      <Text class="text-xs text-success font-semibold" style={{ width: 42, textAlign: "right" }}>+{r().add_total}</Text>
      <Text class="text-xs text-danger font-semibold" style={{ width: 42, textAlign: "right" }}>-{r().sub_total}</Text>
      <Text class={`text-sm font-bold ${r().net_score >= 0 ? "text-success" : "text-danger"}`} style={{ width: 44, textAlign: "right" }}>
        {r().net_score}
      </Text>
    </View>
  );
}

function TeacherRow(props: { row: TeacherStatRow }) {
  const r = () => props.row;
  return (
    <View class="flex-row items-center gap-2 px-3 py-2 border-b border-border">
      <Text class="text-xs font-semibold text-muted-foreground" style={{ width: 22 }}>{r().rank}</Text>
      <View class="flex-1 gap-0.5">
        <Text class="text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
          {r().teacher_name}
          <Text class="text-muted-foreground"> · {r().class_name}</Text>
        </Text>
        <Text class="text-xs text-muted-foreground">
          {r().teacher_role === "deputy_head_teacher" ? "副班主任" : "班主任"}
        </Text>
      </View>
      <Text class="text-xs text-success font-semibold" style={{ width: 42, textAlign: "right" }}>+{r().add_total}</Text>
      <Text class="text-xs text-danger font-semibold" style={{ width: 42, textAlign: "right" }}>-{r().sub_total}</Text>
      <Text class={`text-sm font-bold ${r().net_score >= 0 ? "text-success" : "text-danger"}`} style={{ width: 44, textAlign: "right" }}>
        {r().net_score}
      </Text>
    </View>
  );
}

/**
 * 周/月统计 · 文明礼仪监督员管理员（只读）
 * 与网页端「周/月统计」同口径：按年级组分组展示班级排名（+ 教师加减分排名）。
 */
export function AdminStatsPage() {
  const now = new Date();
  const from = signal(ymd(mondayOf(now)));
  const to = signal(ymd(sundayOf(now)));
  const loading = signal(false);
  const error = signal("");
  const data = signal<StatsSummary | null>(null);
  const loaded = signal(false);

  async function run() {
    if (loading()) return;
    loading.set(true);
    error.set("");
    try {
      const r = await getStatsSummary({ from: from(), to: to() });
      data.set(r);
      loaded.set(true);
    } catch (e) {
      error.set(e instanceof ApiError ? e.message : "统计失败");
    } finally {
      loading.set(false);
    }
  }
  run();

  function resetWeek() {
    const n = new Date();
    from.set(ymd(mondayOf(n)));
    to.set(ymd(sundayOf(n)));
    run();
  }

  /** 按某一天看统计：from = to = 今天 */
  function viewToday() {
    const t = todayStr();
    from.set(t);
    to.set(t);
    run();
  }

  const groups = (): StatGroup[] => {
    const d = data();
    if (!d) return [];
    if (Array.isArray(d.groups) && d.groups.length) return d.groups;
    // 兜底：旧响应没有 groups 时，按 grade_name 分组
    const map = new Map<string, StatRow[]>();
    for (const r of d.rows || []) {
      const k = r.grade_name || "其他";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return Array.from(map, ([grade_name, rows]) => ({
      grade_id: Number(rows[0]?.grade_id ?? 0),
      grade_name,
      rows: [...rows].sort((a, b) => b.net_score - a.net_score).map((r, i) => ({ ...r, rank: i + 1 })),
    }));
  };

  const teacherGroups = (): { grade_id: number; grade_name: string; rows: TeacherStatRow[] }[] => {
    const list = (data()?.teacher_rows || []) as TeacherStatRow[];
    if (!list.length) return [];
    const map = new Map<number, TeacherStatRow[]>();
    for (const r of list) {
      const k = Number(r.grade_id);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return Array.from(map, ([grade_id, rows]) => ({
      grade_id,
      grade_name: rows[0]?.grade_name ?? "",
      rows: [...rows].sort((a, b) => (a.class_id - b.class_id) || ((a.role_order ?? 0) - (b.role_order ?? 0))),
    })).sort((a, b) => a.grade_id - b.grade_id);
  };

  return (
    <View class="flex-1 bg-background">
      <TopBar title="周/月统计" subtitle="文明礼仪监督员管理员 · 只读" />
      <View class="px-4 pt-3 gap-3">
        <Card>
          <View class="flex-row gap-3">
            <View class="flex-1 gap-1.5">
              <Text class="text-sm text-muted-foreground">开始日期</Text>
              <DateField value={from()} max={todayStr()} onChange={(v) => from.set(v)} testID="stats-from" />
            </View>
            <View class="flex-1 gap-1.5">
              <Text class="text-sm text-muted-foreground">结束日期</Text>
              <DateField value={to()} max={todayStr()} onChange={(v) => to.set(v)} testID="stats-to" />
            </View>
          </View>
          <View class="flex-row gap-2">
            <Btn onPress={run} class="flex-1" testID="stats-run">{loading() ? "统计中…" : "统计"}</Btn>
            <Btn variant="outline" onPress={viewToday} testID="stats-today">今天</Btn>
            <Btn variant="outline" onPress={resetWeek} testID="stats-reset">恢复本周</Btn>
          </View>
          <Text class="text-xs text-muted-foreground" testID="stats-range">
            统计区间：{data()?.from ?? from()} ~ {data()?.to ?? to()}
          </Text>
        </Card>
      </View>

      <If when={error()}>
        <View class="px-4 pt-3">
          <Card class="bg-danger-soft border-danger/30">
            <Text class="text-sm text-danger">{error()}</Text>
            <Btn size="sm" variant="outline" onPress={run}>重试</Btn>
          </Card>
        </View>
      </If>

      <Scroll class="flex-1" testID="stats-scroll">
        <View class="px-4 pt-3 pb-6 gap-4">
          <If when={loaded() && groups().length === 0}>
            <Empty icon="trendingUp" title="暂无数据" hint="换个统计区间试试" />
          </If>

          <Each of={groups()} key={(g) => String(g.grade_id)}>
            {(g) => (
              <Card>
                <View class="flex-row items-center gap-2">
                  <Icon name="school" size={18} tint={token("primary")} />
                  <Text class="text-base font-semibold text-foreground">{g().grade_name}排名</Text>
                </View>
                <View class="flex-row items-center gap-2 px-3 pb-1">
                  <Text class="text-xs text-muted-foreground" style={{ width: 24 }}>名次</Text>
                  <Text class="flex-1 text-xs text-muted-foreground">班级</Text>
                  <Text class="text-xs text-muted-foreground" style={{ width: 42, textAlign: "right" }}>加分</Text>
                  <Text class="text-xs text-muted-foreground" style={{ width: 42, textAlign: "right" }}>扣分</Text>
                  <Text class="text-xs text-muted-foreground" style={{ width: 44, textAlign: "right" }}>净分</Text>
                </View>
                <View class="rounded-field border border-border overflow-hidden">
                  <Each of={g().rows} key={(r) => String(r.class_id)}>
                    {(r) => <ClassRankRow row={r()} />}
                  </Each>
                </View>
              </Card>
            )}
          </Each>

          <If when={teacherGroups().length > 0}>
            <Card>
              <View class="flex-row items-center gap-2">
                <Icon name="user" size={18} tint={token("primary")} />
                <Text class="text-base font-semibold text-foreground">教师加减分排名</Text>
                <Text class="text-xs text-muted-foreground">（正/副班主任名下）</Text>
              </View>
              <Each of={teacherGroups()} key={(g) => String(g.grade_id)}>
                {(g) => (
                  <View class="gap-1">
                    <Text class="text-sm font-medium text-muted-foreground">{g().grade_name}</Text>
                    <View class="rounded-field border border-border overflow-hidden">
                      <Each of={g().rows} key={(r) => `${r.teacher_id}-${r.class_id}`}>
                        {(r) => <TeacherRow row={r()} />}
                      </Each>
                    </View>
                  </View>
                )}
              </Each>
            </Card>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
