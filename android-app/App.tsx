import { mount, signal, Text, View, token, windowSize, lifecycle, effect } from "nsh";
import { Button, Toast, ToastStack } from "nsh/base";
import { Icon } from "./src/ui/kit";
import type { IconName } from "./src/ui/icons";
import {
  bootstrap,
  authUser,
  booted,
  toasts,
  dismissToast,
  setUser,
  toast,
  markActivity,
  checkIdle,
  setAutoLogoutHandler,
  type ToastMsg,
} from "./src/store";
import { clearSession, isSupervisorManager, type User } from "./src/api";
import { Login } from "./src/pages/Login";
import { RecordPage } from "./src/pages/Record";
import { MinePage } from "./src/pages/Mine";
import { AdminRecordsPage } from "./src/pages/AdminRecords";
import { AdminStatsPage } from "./src/pages/AdminStats";

// 每套身份有自己的 Tab 集：学生（监督员）= 录入/我的；管理员 = 记录查询/统计（只读）。
interface TabDef {
  key: string;
  label: string;
  icon: IconName;
}

const STUDENT_TABS: TabDef[] = [
  { key: "record", label: "录入", icon: "edit" },
  { key: "mine", label: "我的", icon: "list" },
];
const MANAGER_TABS: TabDef[] = [
  { key: "records", label: "记录查询", icon: "list" },
  { key: "stats", label: "统计", icon: "trendingUp" },
];

function tabsFor(user: User | null | undefined): TabDef[] {
  return isSupervisorManager(user) ? MANAGER_TABS : STUDENT_TABS;
}

function BottomTab(props: { tabs: TabDef[]; active: string; onPick: (t: string) => void }) {
  return (
    <View class="flex-row bg-background border-t border-border pt-1 pb-[env(safe-area-inset-bottom)]">
      <Each of={props.tabs} key={(t) => t.key}>
        {(t) => {
          const on = () => props.active === t().key;
          return (
            <Button
              onPress={() => props.onPick(t().key)}
              class="flex-1 flex-col items-center justify-center pt-2 pb-1 gap-1 active:opacity-60"
              accessibilityLabel={t().label}
            >
              <View class={`px-4 py-1 rounded-full ${on() ? "bg-primary/10" : "bg-transparent"}`}>
                <Icon name={t().icon} size={22} tint={on() ? token("primary") : token("muted-foreground")} />
              </View>
              <Text class={`text-xs font-semibold ${on() ? "text-primary" : "text-muted-foreground"}`}>
                {t().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}

function NavRail(props: { tabs: TabDef[]; active: string; onPick: (t: string) => void; onLogout: () => void; userName?: string }) {
  return (
    <View class="w-56 bg-card border-r border-border pt-4 px-2 gap-1">
      <View class="flex-row items-center gap-2 px-3 pb-4">
        <View class="size-9 items-center justify-center rounded-xl bg-primary">
          <Icon name="shield" size={20} tint={token("primary-foreground")} />
        </View>
        <View class="gap-0.5">
          <Text class="text-base font-bold text-foreground">德育监督</Text>
          <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.userName || "监督员"}
          </Text>
        </View>
      </View>
      <Each of={props.tabs} key={(t) => t.key}>
        {(t) => {
          const on = () => props.active === t().key;
          return (
            <Button
              onPress={() => props.onPick(t().key)}
              class="w-full flex-row items-center gap-3 px-4 py-3 rounded-full active:opacity-70"
              classList={{ "bg-primary/10": on() }}
              accessibilityLabel={t().label}
            >
              <Icon name={t().icon} size={22} tint={on() ? token("primary") : token("muted-foreground")} />
              <Text class={`text-sm font-semibold ${on() ? "text-primary" : "text-muted-foreground"}`}>
                {t().label}
              </Text>
            </Button>
          );
        }}
      </Each>
      <View class="flex-1" />
      <Button
        onPress={props.onLogout}
        class="w-full flex-row items-center gap-3 px-4 py-3 rounded-full active:opacity-70"
        accessibilityLabel="退出登录"
      >
        <Icon name="logout" size={20} tint={token("muted-foreground")} />
        <Text class="text-sm font-semibold text-muted-foreground">退出登录</Text>
      </Button>
    </View>
  );
}

// Toast host: a floating snackbar anchored above the current bottom furniture
// (bottom tab bar, or the record page's submit footer), so it never covers the
// top app bar, the page title, or the submit button.
function ToastHost(props: { bottom?: number }) {
  return (
    <View
      class="absolute left-0 right-0 px-4 z-50"
      style={{ bottom: props.bottom ?? 76, pointerEvents: "box-none" }}
    >
      <ToastStack placement="bottomCenter" onCancel={() => {}}>
        <Each of={toasts()} key={(t) => String(t.id)}>
          {(t) => {
            const item = t();
            const bg =
              item.kind === "success"
                ? "bg-success"
                : item.kind === "error"
                  ? "bg-danger"
                  : "bg-foreground";
            const icon = item.kind === "success" ? "check" : item.kind === "error" ? "alert" : "info";
            return (
              <Toast
                onDismissRequest={() => dismissToast(item.id)}
                class={`flex-row items-center gap-2.5 rounded-card px-4 py-3 mb-2 ${bg}`}
              >
                <Icon name={icon as IconName} size={18} tint="#ffffff" />
                <Text class="text-sm font-medium text-white">{item.text}</Text>
              </Toast>
            );
          }}
        </Each>
      </ToastStack>
    </View>
  );
}

function Main() {
  // 管理员（supervisor_manager）只读：Tab = 记录查询 / 统计；其余（监督员）= 录入 / 我的
  const managerMode = () => isSupervisorManager(authUser());
  const tabs = () => tabsFor(authUser());
  const tab = signal<string>(managerMode() ? "records" : "record");
  const wide = () => windowSize().width >= 600;

  // Toast 距底高度：必须越过当前页的底部家具（录入页的提交条 / 底部 Tab 栏），
  // 否则 snacksbar 会盖住「提交」按钮。录入页提交条 ≈ 108dp（含安全区），
  // 手机底部 Tab 栏 ≈ 64dp；平板用侧栏导航，无底部 Tab。
  function toastBottom(): number {
    const onRecord = tab() === "record" && !managerMode();
    const footer = onRecord ? 112 : 0; // 录入页提交条
    const tabBar = wide() ? 0 : 64; // 手机底部 Tab
    return footer + tabBar + 12;
  }

  function logout() {
    clearSession().then(() => {
      setUser(null);
      toast("info", "已退出登录");
    });
  }

  return (
    <View class="flex-1 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <View class={wide() ? "flex-1 flex-row" : "flex-1"}>
        <If when={wide()}>
          <NavRail tabs={tabs()} active={tab()} onPick={(t) => tab.set(t)} onLogout={logout} userName={authUser()?.name} />
        </If>
        <View class="flex-1">
          <If when={managerMode()}>
            <If when={tab() === "records"}>
              <AdminRecordsPage />
            </If>
            <If when={tab() === "stats"}>
              <AdminStatsPage />
            </If>
          </If>
          <If when={!managerMode()}>
            <If when={tab() === "record"}>
              <RecordPage />
            </If>
            <If when={tab() === "mine"}>
              <MinePage onLogout={logout} />
            </If>
          </If>
        </View>
      </View>
      <If when={!wide()}>
        <BottomTab tabs={tabs()} active={tab()} onPick={(t) => tab.set(t)} />
      </If>
      <ToastHost bottom={toastBottom()} />
    </View>
  );
}

function App() {
  // start session bootstrap once
  bootstrap();

  // 自动退出落点：清会话后回到登录页（静默，不提示）。
  setAutoLogoutHandler(() => {
    // authUser 已被置空，视图自动切到登录页；这里无需额外动作。
  });

  // 回到前台时：先按真实流逝时间判定是否已空闲超时（后台期间计时器可能暂停），
  // 未超时再重置当前活动时间。
  effect(() => {
    const state = lifecycle();
    if (state === "active") {
      if (!checkIdle()) markActivity();
    }
  });

  // 任意触屏都算「仍在操作」，重置空闲计时。
  return (
    <View class="flex-1 bg-background" onTouchStart={() => markActivity()}>
      <If when={!booted()}>
        <View class="flex-1 items-center justify-center">
          <Text class="text-base text-muted-foreground">加载中…</Text>
        </View>
      </If>
      <If when={booted() && !authUser()}>
        <Login onDone={() => { /* authUser set in store; If re-renders */ }} />
        <ToastHost />
      </If>
      <If when={booted() && !!authUser()}>
        <Main />
      </If>
    </View>
  );
}

mount(App);
