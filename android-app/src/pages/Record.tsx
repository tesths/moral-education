import { signal, Text, View, Scroll, token, windowSize } from "nsh";
import { Btn, Card, Field, DateField, Label, Picker, Icon, IconButton, Segmented, TopBar, ScorePicker, SCORE_LEVELS } from "../ui/kit";
import {
  getGrades,
  getClasses,
  getRules,
  createRecord,
  todayStr,
  ApiError,
  type Grade,
  type ClassInfo,
  type RuleItem,
} from "../api";
import { toast, authUser } from "../store";

interface Entry {
  key: number;
  ruleId: string; // 只能来自模板；"" = 未选
  score: string;
  reason: string;
}

let entrySeq = 1;
function newEntry(): Entry {
  return { key: entrySeq++, ruleId: "", score: "", reason: "" };
}

export function RecordPage() {
  // dropdown data
  const grades = signal<Grade[]>([]);
  const classes = signal<ClassInfo[]>([]);
  const rules = signal<RuleItem[]>([]);
  const loaded = signal(false);
  const loadError = signal("");

  // form
  const gradeId = signal("");
  const classId = signal("");
  const type = signal<"add" | "subtract">("subtract");
  // 日期默认是空：必须由监督员主动选择，避免默认今天被误填。
  const date = signal("");
  const entries = signal<Entry[]>([newEntry()]);
  const submitting = signal(false);

  async function ensureLoaded() {
    if (loaded()) return;
    try {
      const [g, c, r] = await Promise.all([getGrades(), getClasses(), getRules()]);
      grades.set(g);
      classes.set(c);
      rules.set(r);
      loaded.set(true);
      loadError.set("");
    } catch (e) {
      loadError.set(e instanceof ApiError ? e.message : "加载基础数据失败");
    }
  }
  // Ensure on first render of this page
  ensureLoaded();

  const gradeItems = () => grades().map((g) => ({ value: String(g.id), title: g.name }));
  const classItems = () => {
    const gid = Number(gradeId());
    return classes()
      .filter((c) => !gid || c.grade_id === gid)
      .map((c) => ({ value: String(c.id), title: c.name }));
  };
  const typeRules = () => rules().filter((r) => r.type === type());  const ruleItems = () =>
    typeRules().map((r) => ({
      value: String(r.id),
      title: r.default_score != null ? `${r.name}（${r.default_score}分）` : r.name,
    }));

  // 两栏布局判定：仅「横屏且够宽」或「超宽屏」才分两栏。
  // 竖屏平板（高>宽）保持单栏，避免右栏「评分项目」被压窄；横屏两栏用等高对齐。
  const twoCol = () => {
    const { width, height } = windowSize();
    return (width >= 600 && width > height) || width >= 1000;
  };
  // 矮横屏（如平板横屏被系统/分屏压缩到 <720dp 高）开启紧凑密度，
  // 收窄内边距与栅格间距，确保「检查对象 + 评分项目 + 提交按钮」一屏放下、无需下滑。
  // 对应网页端 @media (min-width:768px) and (max-height:700px) 的紧凑模式。
  const compact = () => {
    const { width, height } = windowSize();
    return twoCol() && height < 720;
  };

  function gradeTitle() {
    const g = grades().find((x) => String(x.id) === gradeId());
    return g?.name ?? "";
  }
  function classTitle() {
    const c = classes().find((x) => String(x.id) === classId());
    return c?.name ?? "";
  }

  function updateEntry(key: number, patch: Partial<Entry>) {
    entries.update((list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  }
  // 选了模板后，若模板默认分值属于四档，则自动选中，减少一次点击（仍可改）
  function pickRule(key: number, ruleId: string) {
    const rule = rules().find((r) => String(r.id) === ruleId);
    const d = rule?.default_score;
    const validDefault =
      d != null && SCORE_LEVELS.includes(String(d) as (typeof SCORE_LEVELS)[number]) ? String(d) : "";
    updateEntry(key, { ruleId, score: validDefault });
  }
  function removeEntry(key: number) {
    entries.update((list) => (list.length <= 1 ? list : list.filter((e) => e.key !== key)));
  }
  function addEntry() {
    entries.update((list) => [...list, newEntry()]);
  }

  function ruleTitle(ruleId: string): string {
    return rules().find((r) => String(r.id) === ruleId)?.name ?? "";
  }

  // 有效项：选了模板且分值 > 0（四档）。用于提交与实时汇总。
  function validEntries(): Entry[] {
    return entries().filter((e) => e.ruleId && Number(e.score) > 0);
  }

  async function submit() {
    if (submitting()) return;
    if (!classId()) {
      toast("error", "请先选择班级");
      return;
    }
    if (!date()) {
      toast("error", "请选择日期");
      return;
    }
    // 只能从模板选：每个有效项必须选了项目（ruleId 非空）且分值 > 0（四档 0.5/1/1.5/2）
    const valid = validEntries();
    if (valid.length === 0) {
      toast("error", "请选择项目并选择分值");
      return;
    }
    submitting.set(true);
    let okCount = 0;
    let firstErr = "";
    for (const e of valid) {
      try {
        await createRecord({
          class_id: Number(classId()),
          type: type(),
          score: Math.abs(Number(e.score)),
          rule_item_id: Number(e.ruleId),
          custom_rule_name: null,
          reason: e.reason.trim() || null,
          date: date(),
        });
        okCount++;
      } catch (err) {
        if (!firstErr) firstErr = err instanceof ApiError ? err.message : "提交失败";
      }
    }
    submitting.set(false);
    if (okCount > 0) {
      const kind = type() === "subtract" ? "扣分" : "加分";
      toast("success", `已提交 ${okCount} 条${kind}`);
      // keep grade/class/date for continuous recording; reset entries
      entries.set([newEntry()]);
    }
    if (firstErr) toast("error", firstErr);
  }

  return (
    <View class="flex-1 bg-background">
      <TopBar
        title="录入评分"
        subtitle="可检查任意年级 / 班级"
        action={
          // 右上角显示当前文明礼仪监督员姓名，登录后即可看到「我是谁」
          <View
            class="px-2.5 py-1 rounded-full bg-primary/10 flex-row items-center gap-1.5 max-w-[160px]"
            testID="supervisor-name"
          >
            <Icon name="user" size={14} tint={token("primary")} />
            <Text class="text-xs font-semibold text-primary" style={{ numberOfLines: 1 }}>
              {authUser()?.name || "监督员"}
            </Text>
          </View>
        }
      />
      <Scroll class="flex-1" testID="record-scroll">
        <View class={twoCol() ? (compact() ? "p-4 flex-row items-stretch gap-4 pb-4" : "p-6 flex-row items-stretch gap-6 pb-6") : "p-4 gap-4 pb-6"}>

        <If when={loadError()}>
          <Card class="bg-danger-soft border-danger/30">
            <Text class="text-sm text-danger">{loadError()}</Text>
            <Btn size="sm" variant="outline" onPress={() => { loaded.set(false); ensureLoaded(); }}>
              重试
            </Btn>
          </Card>
        </If>

        {/* 左栏：检查对象 + 类型（两栏等宽、与右栏顶部对齐；单栏时堆叠） */}
        <View class={twoCol() ? "flex-1 gap-4 self-stretch" : "gap-4"}>

        {/* 检查对象：年级 / 班级 / 日期 */}
        <View class="gap-2">
          <View class="flex-row items-center justify-between h-9">
            <Label>检查对象</Label>
          </View>
          <Card>
            <View class="flex-row gap-3">
              <View class="flex-1 gap-1.5">
                <Text class="text-sm text-muted-foreground">年级</Text>
                <Picker
                  items={gradeItems()}
                  value={gradeId() || null}
                  placeholder="选择年级"
                  title="选择年级"
                  onChange={(v) => {
                    gradeId.set(v ?? "");
                    classId.set("");
                  }}
                  testID="grade-select"
                />
              </View>
              <View class="flex-1 gap-1.5">
                <Text class="text-sm text-muted-foreground">班级</Text>
                <Picker
                  items={classItems()}
                  value={classId() || null}
                  placeholder={gradeId() ? "选择班级" : "先选年级"}
                  title="选择班级"
                  disabled={!gradeId()}
                  onChange={(v) => classId.set(v ?? "")}
                  testID="class-select"
                />
              </View>
            </View>
            <DateField
              label="日期"
              value={date()}
              max={todayStr()}
              onChange={(v) => { date.set(v > todayStr() ? todayStr() : v); }}
              testID="date-input"
            />
          </Card>
        </View>

        {/* 类型 */}
        <View class="gap-2">
          <Label>评分类型</Label>
          <Segmented
            options={[
              { value: "subtract", label: "扣分", icon: "minus", tone: "danger" },
              { value: "add", label: "加分", icon: "plus", tone: "success" },
            ]}
            value={type()}
            onChange={(v) => {
              type.set(v as "add" | "subtract");
              // 切换类型时清空已选项目（规则分属不同类型），保留理由/分值清空更稳妥
              entries.update((list) =>
                list.map((e) => ({ ...e, ruleId: "", score: "" })),
              );
            }}
            testID="type"
          />
        </View>

        </View>

        {/* 右栏：评分项目（平板占满剩余宽度） */}
        <View class="flex-1 gap-2">
          <View class="flex-row items-center justify-between h-9">
            <Label>评分项目</Label>
            <Btn variant="ghost" size="sm" icon="plus" onPress={addEntry}>
              <Text class="text-sm font-semibold text-primary">添加一项</Text>
            </Btn>
          </View>

          <If when={typeRules().length === 0}>
            <View class="rounded-field bg-muted px-3 py-2 flex-row items-center gap-2">
              <Icon name="info" size={16} tint={token("muted-foreground")} />
              <Text class="text-xs text-muted-foreground flex-1">
                {type() === "add" ? "暂无加分项模板，请联系管理员在后台「扣分项模板」中添加加分项" : "暂无扣分项模板，请联系管理员在后台添加"}
              </Text>
            </View>
          </If>

          <Each of={entries()} key={(e) => String(e.key)}>
            {(e, idx) => (
              <Card>
                <View class="flex-row items-center justify-between">
                  <View class="flex-row items-center gap-2">
                    <View class="size-6 items-center justify-center rounded-full bg-muted">
                      <Text class="text-xs font-bold text-muted-foreground">{idx() + 1}</Text>
                    </View>
                    <Text class="text-sm font-semibold text-foreground">项目</Text>
                  </View>
                  <If when={entries().length > 1}>
                    <IconButton
                      name="trash"
                      accessibilityLabel="删除这一项"
                      tint={token("muted-foreground")}
                      onPress={() => removeEntry(e().key)}
                    />
                  </If>
                </View>

                <Picker
                  items={ruleItems()}
                  value={e().ruleId || null}
                  placeholder="选择项目"
                  title="选择项目"
                  onChange={(val) => {
                    const v = val ?? "";
                    pickRule(e().key, v);
                  }}
                />

                <View class="gap-1.5">
                  <Text class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">分值</Text>
                  <ScorePicker
                    value={e().score}
                    onChange={(v) => updateEntry(e().key, { score: v })}
                    tone={type() === "add" ? "success" : "danger"}
                    testIDPrefix={`score-${idx()}`}
                  />
                </View>
                <Field
                  label="理由（可选）"
                  value={e().reason}
                  onChange={(v) => updateEntry(e().key, { reason: v })}
                  placeholder="如：走廊追逐打闹"
                />
              </Card>
            )}
          </Each>
        </View>
        </View>
      </Scroll>

      {/* 底部提交条：普通布局块占底部，不与滚动内容重叠 */}
      <View class="px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+12px)] bg-background border-t border-border">
        {/* 实时汇总：已选项目数 + 合计分值，让提交前对结果一目了然 */}
        <If when={validEntries().length > 0}>
          <View class="flex-row items-center justify-center gap-1.5 pb-2">
            <Icon name="clipboardCheck" size={14} tint={token("muted-foreground")} />
            <Text class="text-xs text-muted-foreground">
              已选 {validEntries().length} 项 · 合计 {type() === "subtract" ? "-" : "+"}
              {validEntries().reduce((s, e) => s + Math.abs(Number(e.score)), 0)}
              {" "}分
            </Text>
          </View>
        </If>
        <Btn
          onPress={submit}
          busy={submitting()}
          disabled={submitting()}
          size="lg"
          variant={type() === "subtract" ? "danger" : "success"}
          icon={type() === "subtract" ? "minus" : "plus"}
          iconTint="#ffffff"
          class="rounded-card"
          testID="submit-btn"
        >
          {submitting() ? "提交中…" : `提交${type() === "subtract" ? "扣分" : "加分"}`}
        </Btn>
      </View>
    </View>
  );
}
