import { signal, Text, View, Scroll, Image } from "nsh";
import { Btn, Card, Field, Label } from "../ui/kit";
import { login, DEFAULT_BASE_URL, getBaseUrl, ApiError } from "../api";
import { setUser, toast } from "../store";
import appIcon from "../assets/app-icon.png";

export function Login(props: { onDone: () => void }) {
  const account = signal("");
  const password = signal("");
  // Reuse the last selected entrance (including a custom VPS URL). The API
  // module restores it from Storage before the login screen is mounted.
  const base = signal(getBaseUrl());
  const showAdvanced = signal(false);
  const busy = signal(false);
  const error = signal("");

  async function submit() {
    if (busy()) return;
    error.set("");
    if (!account().trim()) {
      error.set("请输入账号");
      return;
    }
    if (!password()) {
      error.set("请输入密码");
      return;
    }
    busy.set(true);
    try {
      const res = await login(account().trim(), password(), base().trim() || DEFAULT_BASE_URL);
      if (res.user.role === "student" || res.user.role === "supervisor_manager") {
        // 学生端两类账号：文明礼仪监督员（录入）/ 文明礼仪监督员管理员（只读查看）
        toast("success", "登录成功");
      } else {
        // 允许登录，但提示：本客户端主要为监督员设计
        toast("info", "已登录（非监督员身份）");
      }
      setUser(res.user);
      props.onDone();
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "登录失败，请重试";
      error.set(msg);
    } finally {
      busy.set(false);
    }
  }

  return (
    <Scroll class="flex-1 bg-background">
      <View class="px-6 pt-16 pb-[calc(env(safe-area-inset-bottom)+24px)] gap-6 w-full max-w-[440px] self-center">
        {/* 品牌区 */}
        <View class="items-center gap-3">
          <Image
            src={appIcon}
            style={{ width: 84, height: 84 }}
            class="rounded-card"
          />
          <View class="items-center gap-1">
            <Text class="text-2xl font-bold text-foreground">德育监督</Text>
            <Text class="text-sm text-muted-foreground">文明礼仪监督员 · 手机打分</Text>
            <Text class="text-xs text-muted-foreground">监督员管理员账号也可登录（只读查看记录与统计）</Text>
          </View>
        </View>

        <Card>
          <Field
            label="账号"
            value={account()}
            onChange={(v) => account.set(v)}
            placeholder="请输入账号，如 s1001"
            keyboardType="email-address"
            autoComplete="username"
            autoCorrect={false}
            testID="account"
          />
          <Field
            label="密码"
            value={password()}
            onChange={(v) => {password.set(v)}}
            onSubmit={submit}
            placeholder="请输入密码"
            masked
            autoComplete="current-password"
            autoCorrect={false}
            returnKeyType="go"
            testID="password"
          />

          <If when={error()}>
            <Text class="text-sm text-danger">{error()}</Text>
          </If>

          <Btn
            onPress={submit}
            busy={busy()}
            disabled={busy()}
            size="lg"
            class="mt-1 rounded-card"
            testID="login-btn"
          >
            {busy() ? "登录中…" : "登 录"}
          </Btn>
        </Card>

        <View class="items-center">
          <Btn variant="ghost" size="sm" onPress={() => showAdvanced.update((v) => !v)}>
            <Text class="text-sm text-muted-foreground">
              {showAdvanced() ? "收起服务器设置" : "服务器设置"}
            </Text>
          </Btn>
        </View>

        <If when={showAdvanced()}>
          <Card>
            <Label>服务器地址</Label>
            <Field
              value={base()}
              onChange={(v) => base.set(v)}
              placeholder="https://deyu-stage.dididigu.com"
              testID="base-url"
            />
            <Text class="text-xs text-muted-foreground">
              默认连接线上环境。若学校使用内网 / 加速入口，请在此填写完整地址。
            </Text>
          </Card>
        </If>
      </View>
    </Scroll>
  );
}
