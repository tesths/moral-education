import { signal, Text, View, Scroll, token } from "nsh";
import { Btn, Card, DateField, Label, Picker, Segmented, TopBar, Empty, Icon } from "../ui/kit";
import {
  getRecords,
  getGrades,
  getClasses,
  ApiError,
  todayStr,
  type RecordRow,
  type Grade,
  type ClassInfo,
} from "../api";

// ---------- 日期小工具（与网页端「记录查询」默认「本周」一致） ----------
function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** 本周一（周日按自然周算，回退到上一个周一） */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = x.getDay() || 7;
  x.setDate(x.getDate() - (day - 1));
  return x;
}

const ROLE_LABEL: Record<string, string> = {
  admin: "超级管理员",
  principal: "校长",
  moral_director: "德育主任",
  grade_director: "年级主任",
  head_teacher: "班主任",
  deputy_head_teacher: "副班主任",
  student: "文明礼仪监督员",
  supervisor_manager: "文明礼仪监督员管理员",
};
function roleLabel(r?: string): string {
  return r ? ROLE_LABEL[r] ?? r : "";
}

function fmt(ts: string): string {
  if (!ts) return "";
  return ts.replace("T", " ").slice(0, 16);
}

/** 记录行：与「我的」页共用同一套行布局（只读，无撤销按钮） */
function RecordLine(props: { row: RecordRow }) {
  const r = () => props.row;
  const isSub = () => r().type === "subtract" || r().score < 0;
  return (
    <View class="flex-row items-center gap-3 px-4 py-2.5 border-b border-border">
      <View class="flex-1 gap-0.5">
        <Text class="text-[15px] font-semibold text-foreground" style={{ numberOfLines: 1 }}>
          {r().rule_name || "—"}
        </Text>
        <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {r().class_name}
          {r().category ? ` · ${r().category}` : ""}
          {r().reason ? ` · ${r().reason}` : ""}
          {"  ·  "}
          {r().recorder_name || "—"}
          {roleLabel(r().recorder_role) ? `（${roleLabel(r().recorder_role)}）` : ""}
          {"  ·  "}
          {fmt(r().created_at)}
        </Text>
      </View>
      <Text class={`text-base font-bold ${isSub() ? "text-danger" : "text-success"}`} style={{ width: 48 }}>
        {isSub() ? "-" : "+"}
        {Math.abs(r().score)}
      </Text>
    </View>
  );
}

/**
 * 记录查询 · 文明礼仪监督员管理员（只读）
 * 可筛选：日期区间（默认本周）/ 年级 / 班级 / 类型。
 * 与网页端「记录查询」同口径：可看全校所有记录；无「撤销」操作。
 */
export function AdminRecordsPage() {
  const grades = signal<Grade[]>([]);
  const classes = signal<ClassInfo[]>([]);

  const from = signal(ymd(mondayOf(new Date())));
  const to = signal(ymd(new Date()));
  const gradeId = signal("all");
  const classId = signal("all");
  const type = signal("all");
  // 「查看某一天」：选一个日期，只看这一天（from = to = 该日）的全部录入
  const day = signal(ymd(new Date()));
  const viewingDay = signal(""); // 非空 = 正在按某一天查看

  const rows = signal<RecordRow[]>([]);
  const loading = signal(false);
  const loaded = signal(false);
  const error = signal("");
  const offset = signal(0);
  const done = signal(false);
  const PAGE = 100;

  async function loadBase() {
    try {
      const [g, c] = await Promise.all([getGrades(), getClasses()]);
      grades.set(g);
      classes.set(c);
    } catch {
      /* 下拉数据失败不阻断列表 */
    }
  }
  loadBase();

  async function search(reset: boolean) {
    if (loading()) return;
    loading.set(true);
    if (reset) error.set("");
    try {
      const off = reset ? 0 : offset();
      const q: Record<string, any> = { limit: PAGE, offset: off };
      if (from()) q.from = from();
      if (to()) q.to = to();
      if (gradeId() !== "all") q.grade_id = Number(gradeId());
      if (classId() !== "all") q.class_id = Number(classId());
      if (type() !== "all") q.type = type();
      const data = await getRecords(q);
      if (reset) rows.set(data);
      else rows.update((list) => [...list, ...data]);
      offset.set(off + data.length);
      done.set(data.length < PAGE);
      loaded.set(true);
    } catch (e) {
      error.set(e instanceof ApiError ? e.message : "加载失败");
    } finally {
      loading.set(false);
    }
  }
  // 初始加载（默认本周）
  search(true);

  function applyQuick(kind: "today" | "week") {
    const now = new Date();
    from.set(kind === "week" ? ymd(mondayOf(now)) : ymd(now));
    to.set(ymd(now));
    viewingDay.set("");
    search(true);
  }

  const isToday = () => from() === ymd(new Date()) && to() === ymd(new Date());

  /** 按某一天查看：from = to = 选中的日期（只这一天） */
  function viewDay(target?: string) {
    const d = (target ?? day()).trim();
    if (!d) return;
    day.set(d);
    from.set(d);
    to.set(d);
    viewingDay.set(d);
    search(true);
  }

  /** 前一天 / 后一天：以当前所选日期为准前后移动一天 */
  function shiftDay(delta: number) {
    const parts = (day() || ymd(new Date())).split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    d.setDate(d.getDate() + delta);
    const next = ymd(d);
    // 不允许选到未来
    if (next > todayStr()) return;
    viewDay(next);
  }

  const gradeItems = () => [
    { value: "all", title: "全部年级" },
    ...grades().map((g) => ({ value: String(g.id), title: g.name })),
  ];
  const classItems = () => {
    const gid = gradeId();
    const list = gid === "all" ? classes() : classes().filter((c) => String(c.grade_id) === gid);
    return [{ value: "all", title: "全部班级" }, ...list.map((c) => ({ value: String(c.id), title: c.name }))];
  };

  return (
    <View class="flex-1 bg-background">
      <TopBar title="记录查询" subtitle="文明礼仪监督员管理员 · 只读" />
      <View class="px-4 pt-3 gap-3">
        {/* 按某一天查看：选一天 → 只看这一天的全部录入 */}
        <Card>
          <View class="flex-row items-center justify-between">
            <Label>按某一天查看</Label>
            <View class="flex-row gap-2">
              <Btn size="sm" variant="outline" onPress={() => shiftDay(-1)} testID="day-prev">前一天</Btn>
              <Btn size="sm" variant="outline" onPress={() => shiftDay(1)} testID="day-next">后一天</Btn>
            </View>
          </View>
          <View class="flex-row gap-3 items-end">
            <View class="flex-1">
              <DateField value={day()} max={todayStr()} onChange={(v) => day.set(v)} testID="day-picker" />
            </View>
            <Btn onPress={() => viewDay()} testID="day-view">查看这一天</Btn>
          </View>
          <If when={viewingDay()}>
            <View class="flex-row items-center gap-1.5">
              <Icon name="calendar" size={14} tint={token("primary")} />
              <Text class="text-xs text-primary font-semibold" testID="day-banner">
                正在查看 {viewingDay()} 的录入
              </Text>
            </View>
          </If>
          <Text class="text-xs text-muted-foreground">选一个日期，只看这一天（该日全部录入）</Text>
        </Card>

        <Card>
          <View class="flex-row items-center justify-between">
            <Label>筛选</Label>
            <View class="flex-row gap-2">
              <Btn size="sm" variant={isToday() ? "primary" : "outline"} onPress={() => applyQuick("today")} testID="quick-today">今天</Btn>
              <Btn size="sm" variant="outline" onPress={() => applyQuick("week")} testID="quick-week">本周</Btn>
            </View>
          </View>
          <View class="flex-row gap-3">
            <View class="flex-1 gap-1.5">
              <Text class="text-sm text-muted-foreground">开始日期</Text>
              <DateField value={from()} max={todayStr()} onChange={(v) => from.set(v)} testID="records-from" />
            </View>
            <View class="flex-1 gap-1.5">
              <Text class="text-sm text-muted-foreground">结束日期</Text>
              <DateField value={to()} max={todayStr()} onChange={(v) => to.set(v)} testID="records-to" />
            </View>
          </View>
          <View class="flex-row gap-3">
            <View class="flex-1 gap-1.5">
              <Text class="text-sm text-muted-foreground">年级</Text>
              <Picker
                items={gradeItems()}
                value={gradeId()}
                placeholder="全部年级"
                title="选择年级"
                onChange={(v) => {
                  gradeId.set(v ?? "all");
                  classId.set("all");
                }}
                testID="records-grade"
              />
            </View>
            <View class="flex-1 gap-1.5">
              <Text class="text-sm text-muted-foreground">班级</Text>
              <Picker
                items={classItems()}
                value={classId()}
                placeholder="全部班级"
                title="选择班级"
                onChange={(v) => classId.set(v ?? "all")}
                testID="records-class"
              />
            </View>
          </View>
          <Segmented
            options={[
              { value: "all", label: "全部" },
              { value: "subtract", label: "扣分", icon: "minus", tone: "danger" },
              { value: "add", label: "加分", icon: "plus", tone: "success" },
            ]}
            value={type()}
            onChange={(v) => type.set(v)}
            testID="records-type"
          />
          <Btn onPress={() => search(true)} testID="records-search">
            {loading() ? "查询中…" : "查询"}
          </Btn>
        </Card>
        <Text class="text-sm text-muted-foreground">共 {rows().length} 条</Text>
      </View>

      <If when={error()}>
        <View class="px-4 pt-3">
          <Card class="bg-danger-soft border-danger/30">
            <Text class="text-sm text-danger">{error()}</Text>
            <Btn size="sm" variant="outline" onPress={() => search(true)}>重试</Btn>
          </Card>
        </View>
      </If>

      <If when={loaded() && rows().length === 0}>
        <Empty icon="list" title="暂无记录" hint="换个日期范围或筛选条件试试" />
      </If>

      <Scroll class="flex-1" testID="records-scroll" onScrollEnd={() => {
        if (!done() && !loading()) search(false);
      }}>
        <View class="px-4 pt-3 pb-6">
          <View class="rounded-card border border-border bg-card overflow-hidden">
            <Each of={rows()} key={(r) => String(r.id)}>
              {(item) => <RecordLine row={item()} />}
            </Each>
          </View>
          <If when={loading()}>
            <View class="py-4 items-center">
              <Text class="text-sm text-muted-foreground">加载中…</Text>
            </View>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
