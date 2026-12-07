import { signal, Text, View, Scroll, token } from "nsh";
import { Btn, Card, IconButton, TopBar, Empty, Icon } from "../ui/kit";
import { getRecords, voidRecord, ApiError, type RecordRow } from "../api";
import { toast, authUser } from "../store";

const ROLE_LABEL: Record<string, string> = {
  admin: "超级管理员",
  principal: "校长",
  moral_director: "德育主任",
  grade_director: "年级主任",
  head_teacher: "班主任",
  student: "文明礼仪监督员",
};
function roleLabel(r?: string): string {
  return r ? ROLE_LABEL[r] ?? r : "";
}

// 本周一 00:00:00 的本地时间字符串，用于统计「本周」概览
function weekStartStr(): string {
  const d = new Date();
  const day = (d.getDay() + 6) % 7; // 周一=0
  d.setDate(d.getDate() - day);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function StatTile(props: { label: string; value: string; tone: "danger" | "success" | "primary"; icon: "trendingDown" | "trendingUp" | "clipboardCheck" }) {
  const toneText = props.tone === "danger" ? "text-danger" : props.tone === "success" ? "text-success" : "text-primary";
  const toneSoft = props.tone === "danger" ? "bg-danger-soft" : props.tone === "success" ? "bg-success-soft" : "bg-primary/10";
  // 加/扣分语义色取自 nsh.json tailwind.colors（与 DESIGN 一致）；主色走主题 token。
  const toneIcon =
    props.tone === "danger" ? "#dc2626" : props.tone === "success" ? "#16a34a" : token("primary");
  return (
    <View class="flex-1 rounded-field bg-card border border-border px-3 py-3 gap-1.5">
      <View class={`size-7 items-center justify-center rounded-full ${toneSoft}`}>
        <Icon name={props.icon} size={15} tint={toneIcon} />
      </View>
      <Text class={`text-xl font-bold ${toneText}`}>{props.value}</Text>
      <Text class="text-xs text-muted-foreground">{props.label}</Text>
    </View>
  );
}

export function MinePage(props: { onLogout: () => void }) {
  const rows = signal<RecordRow[]>([]);
  const loading = signal(false);
  const loaded = signal(false);
  const error = signal("");
  const offset = signal(0);
  const done = signal(false);
  const refreshing = signal(false);
  const PAGE = 100;

  async function load(reset: boolean) {
    if (loading()) return;
    loading.set(true);
    if (reset) refreshing.set(true);
    error.set("");
    try {
      const me = authUser();
      // 只取本人提交的记录：后端对该角色返回范围内全部记录，这里严格按 recorder_user_id 过滤
      const off = reset ? 0 : offset();
      const data = await getRecords({ limit: PAGE, offset: off });
      const mine = data.filter((r) => r.recorder_user_id === me?.id);
      if (reset) {
        rows.set(mine);
      } else {
        rows.update((list) => [...list, ...mine]);
      }
      offset.set(off + data.length);
      done.set(data.length < PAGE);
      loaded.set(true);
    } catch (e) {
      error.set(e instanceof ApiError ? e.message : "加载失败");
    } finally {
      loading.set(false);
      refreshing.set(false);
    }
  }
  load(true);

  async function doVoid(r: RecordRow) {
    try {
      await voidRecord(r.id);
      toast("success", "已撤销");
      rows.update((list) => list.map((x) => (x.id === r.id ? { ...x, status: "void" } : x)));
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "撤销失败");
    }
  }

  function fmt(ts: string): string {
    if (!ts) return "";
    // SQLite datetime "YYYY-MM-DD HH:MM:SS" or ISO
    return ts.replace("T", " ").slice(0, 16);
  }

  // 本周概览（基于已加载的本人的有效记录）
  const weekStart = weekStartStr();
  const weekRows = () => rows().filter((r) => r.status === "active" && r.created_at.slice(0, 10) >= weekStart);
  const weekAdd = () => weekRows().filter((r) => r.type === "add").reduce((s, r) => s + Math.abs(r.score), 0);
  const weekSub = () => weekRows().filter((r) => r.type === "subtract").reduce((s, r) => s + Math.abs(r.score), 0);

  const me = authUser();

  return (
    <View class="flex-1 bg-background">
      <TopBar
        title="我提交的"
        subtitle={`${me?.name ?? ""} · ${me?.account ?? ""}`}
        action={
          <IconButton
            name="logout"
            accessibilityLabel="退出登录"
            tint={token("muted-foreground")}
            onPress={props.onLogout}
          />
        }
      />

      {/* 统一内容宽度：统计概览与列表同宽、居中，横屏不错位 */}
      <View class="mx-auto w-full max-w-[920px]">
      {/* 本周概览 */}
      <View class="px-4 pt-3">
        <View class="flex-row gap-3">
          <StatTile label="本周提交" value={String(weekRows().length)} tone="primary" icon="clipboardCheck" />
          <StatTile label="本周加分" value={`+${weekAdd()}`} tone="success" icon="trendingUp" />
          <StatTile label="本周扣分" value={`-${weekSub()}`} tone="danger" icon="trendingDown" />
        </View>
      </View>

      <If when={error()}>
        <View class="px-4 pt-3">
          <Card class="bg-danger-soft border-danger/30">
            <Text class="text-sm text-danger">{error()}</Text>
            <Btn size="sm" variant="outline" onPress={() => load(true)}>
              重试
            </Btn>
          </Card>
        </View>
      </If>

      <If when={loaded() && rows().length === 0}>
        <Empty
          icon="clipboardCheck"
          title="还没有提交记录"
          hint="去「录入」页开始打分，提交后会出现在这里"
        />
      </If>
      </View>

      <Scroll class="flex-1" testID="mine-scroll" onScrollEnd={() => {
        if (!done() && !loading()) load(false);
      }}>
        <View class="px-4 pt-3 pb-6">
          {/* 列表：单容器 + 细分隔线，行内「项目/信息 — 分数 — 撤销」对齐成列 */}
          <View class="rounded-card border border-border bg-card overflow-hidden">
            <Each of={rows()} key={(r) => String(r.id)}>
              {(item) => {
                const isSub = () => item().type === "subtract" || item().score < 0;
                const absScore = () => Math.abs(item().score);
                const voided = () => item().status === "void";
                return (
                  <View class={`flex-row items-center gap-3 px-4 py-2.5 border-b border-border ${voided() ? "opacity-50" : ""}`}>
                    <View class="flex-1 gap-0.5">
                      <View class="flex-row items-center gap-2">
                        <Text class="text-[15px] font-semibold text-foreground" style={{ numberOfLines: 1 }}>
                          {item().rule_name || "—"}
                        </Text>
                        <If when={voided()}>
                          <View class="px-1.5 py-0.5 rounded-full bg-muted">
                            <Text class="text-xs font-medium text-muted-foreground">已作废</Text>
                          </View>
                        </If>
                      </View>
                      <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                        {item().class_name}{item().category ? ` · ${item().category}` : ""}{item().reason ? ` · ${item().reason}` : ""}
                        {"  ·  "}{item().recorder_name || "—"}{roleLabel(item().recorder_role) ? `（${roleLabel(item().recorder_role)}）` : ""}
                        {"  ·  "}{fmt(item().created_at)}
                      </Text>
                    </View>

                    {/* 分数：固定宽右对齐列，红/绿 */}
                    <Text class={`text-base font-bold ${isSub() ? "text-danger" : "text-success"}`} style={{ width: 48 }}>
                      {isSub() ? "-" : "+"}{absScore()}
                    </Text>

                    <If when={!voided()}>
                      <IconButton
                        name="undo"
                        accessibilityLabel="撤销这条记录"
                        tint={token("destructive")}
                        onPress={() => doVoid(item())}
                      />
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>
          <If when={loading()}>
            <View class="py-4 items-center">
              <Text class="text-sm text-muted-foreground">{refreshing() ? "刷新中…" : "加载中…"}</Text>
            </View>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
