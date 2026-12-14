// The app's styled UI layer, built only on nsh/base behavior components.
// Features import these; they never import nsh/base controls directly or style
// controls themselves. Colors are theme tokens only (no raw hex / palette classes).

import { type JSX, type AutoComplete, Image, Text, View, token, platform } from "nsh";
import { Button, Input, Select } from "nsh/base";
import { DateTimePicker } from "nsh/mobile";
import { ICON, type IconName } from "./icons";

// ---- Icon (one SVG family, tinted from a theme token) ----
export function Icon(props: { name: IconName; size?: number; class?: string; tint?: string }) {
  const size = props.size ?? 22;
  return (
    <Image
      src={ICON[props.name]}
      style={{ width: size, height: size, tintColor: props.tint ?? token("foreground") }}
      class={props.class}
    />
  );
}

// ---- Top app bar (Material) ----
export function TopBar(props: { title: string; subtitle?: string; action?: JSX.Element }) {
  return (
    <View class="flex-row items-center gap-2 px-4 pt-3 pb-3 bg-background border-b border-border">
      <View class="flex-1 gap-0.5">
        <Text class="text-xl font-bold text-foreground">{props.title}</Text>
        {props.subtitle ? (
          <Text class="text-xs text-muted-foreground">{props.subtitle}</Text>
        ) : null}
      </View>
      {props.action ?? null}
    </View>
  );
}

// ---- Button (wraps nsh/base Button) ----
type ButtonVariant = "primary" | "secondary" | "danger" | "success" | "ghost" | "outline";
type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-primary active:opacity-90",
  secondary: "bg-secondary active:opacity-85",
  danger: "bg-danger active:opacity-90",
  success: "bg-success active:opacity-90",
  ghost: "bg-transparent active:bg-foreground/5",
  outline: "bg-transparent border border-border active:bg-foreground/5",
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  danger: "text-white",
  success: "text-white",
  ghost: "text-foreground",
  outline: "text-foreground",
};

// Heights match across the component set per size (48dp min on Android).
const SIZE: Record<ButtonSize, string> = {
  sm: "px-3 min-h-[40px]",
  md: "px-4 min-h-[48px]",
  lg: "px-5 min-h-[54px]",
};
const SIZE_TEXT: Record<ButtonSize, string> = {
  sm: "text-sm",
  md: "text-base",
  lg: "text-lg",
};

export function Btn(props: {
  children: JSX.Element | string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  iconTint?: string;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const v = props.variant ?? "primary";
  const s = props.size ?? "md";
  const tc = VARIANT_TEXT[v];
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      busy={props.busy}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      class={`flex-row items-center justify-center gap-2 rounded-(--radius) transition-all active:scale-[0.98] ${VARIANT[v]} ${SIZE[s]} ${props.class ?? ""} ${
        props.disabled ? "opacity-40" : ""
      }`}
    >
      {props.icon ? <Icon name={props.icon} size={s === "sm" ? 16 : 20} tint={props.iconTint} /> : null}
      {typeof props.children === "string" ? (
        <Text class={`font-semibold text-center ${tc} ${SIZE_TEXT[s]}`}>{props.children}</Text>
      ) : (
        props.children
      )}
    </Button>
  );
}

// ---- Icon button (square, 48dp target) ----
export function IconButton(props: {
  name: IconName;
  onPress?: () => void;
  accessibilityLabel: string;
  tint?: string;
  class?: string;
  testID?: string;
}) {
  return (
    <Button
      onPress={props.onPress}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      class={`size-11 items-center justify-center rounded-full active:bg-foreground/5 ${props.class ?? ""}`}
    >
      <Icon name={props.name} size={22} tint={props.tint} />
    </Button>
  );
}

// ---- Card / surface ----
export function Card(props: { children: JSX.Element; class?: string; dimmed?: boolean }) {
  return (
    <View
      class={`rounded-card bg-card border border-border p-4 gap-3 ${
        props.dimmed ? "opacity-50" : ""
      } ${props.class ?? ""}`}
    >
      {props.children}
    </View>
  );
}

// ---- Section label ----
export function Label(props: { children: string; class?: string }) {
  return (
    <Text class={`text-xs font-semibold uppercase tracking-wide text-muted-foreground ${props.class ?? ""}`}>
      {props.children}
    </Text>
  );
}

// ---- Text field (filled, MD-style) ----
export function Field(props: {
  label?: string;
  value: string;
  onChange?: (v: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  masked?: boolean;
  keyboardType?: "default" | "number-pad" | "decimal-pad" | "email-address" | "phone-pad";
  returnKeyType?: "default" | "done" | "go" | "next" | "search" | "send";
  /** 提示系统该输入框填写的内容（自动填充），如 "username" / "current-password" / "off"。 */
  autoComplete?: AutoComplete;
  /** 交给系统的拼写/纠错（关掉可避免中文联想）。 */
  autoCorrect?: boolean;
  multiline?: boolean;
  testID?: string;
}) {
  return (
    <View class="gap-1.5">
      {props.label ? <Label>{props.label}</Label> : null}
      <View class="rounded-field border border-border bg-background px-3.5 min-h-[48px] justify-center py-1">
        <Input
          value={props.value}
          onChange={(e) => props.onChange?.(e.value)}
          onSubmit={() => props.onSubmit?.()}
          placeholder={props.placeholder ?? ""}
          masked={props.masked}
          keyboardType={props.keyboardType ?? "default"}
          returnKeyType={props.returnKeyType}
          autoComplete={props.autoComplete}
          autoCorrect={props.autoCorrect}
          multiline={props.multiline}
          testID={props.testID}
          autoCapitalize="none"
          class="text-base text-foreground"
        />
      </View>
    </View>
  );
}

// ---- DateField: 日期选择（系统原生选择器，易用） ----
// 移动端（Android/iOS）用系统自带日期选择器（nsh/mobile 的 DateTimePicker：Android 为
// 系统日期对话框、iOS 为系统滚轮/日历）；桌面/网页无原生控件，退回文本输入。
// 日期默认是空、必须主动选择：未选时值传空，字段下方提示「请选择日期」，提交时由页面校验拦截。
// 值以 "YYYY-MM-DD" 传入传出；未选为 ""。
export function DateField(props: {
  label?: string;
  value: string; // "YYYY-MM-DD"，"" 表示未选
  onChange: (v: string) => void;
  max?: string | null; // "YYYY-MM-DD"
  min?: string | null;
  testID?: string;
}) {
  // nsh/mobile's DateTimePicker renders nothing on desktop/web; use the text field there.
  const native = !platform.desktop && (platform.os === "android" || platform.os === "ios");
  return (
    <View class="gap-1.5">
      {props.label ? <Label>{props.label}</Label> : null}
      <If when={native}>
        {/* 原生系统选择器作为底层（真正负责接点击、弹出系统日期对话框）；
            未选日期时，在上面盖一层不透明「请选择日期」遮罩，把系统控件默认显示的「今天」文字挡住，
            遮罩 pointerEvents=none，点击仍穿透到下层原生控件。这样未选时不显示今天、点一下才弹出。 */}
        <View class="relative rounded-field">
          <View
            class={`rounded-field border bg-background min-h-[48px] justify-center px-1 ${
              props.value ? "border-border" : "border-dashed border-primary/40"
            }`}
          >
            <DateTimePicker
              mode="date"
              value={props.value || null}
              min={props.min ?? null}
              max={props.max ?? null}
              accessibilityLabel={props.label ?? "选择日期"}
              testID={props.testID}
              onChange={(e) => props.onChange(e.value)}
              class="min-h-[44px] w-full"
            />
          </View>
          <If when={!props.value}>
            <View
              class="rounded-field border border-dashed border-primary/40 bg-background px-3.5 flex-row items-center justify-between py-3"
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none" }}
            >
              <Text class="text-base text-muted-foreground">请选择日期</Text>
              <Icon name="calendar" size={18} tint={token("muted-foreground")} />
            </View>
          </If>
        </View>
      </If>
      <If when={!native}>
        <Field
          value={props.value}
          onChange={props.onChange}
          placeholder="YYYY-MM-DD"
          testID={props.testID}
        />
      </If>
    </View>
  );
}

// ---- Segmented control (type: 扣分 / 加分) ----
export function Segmented(props: {
  options: { value: string; label: string; icon?: IconName; tone?: "danger" | "success" }[];
  value: string;
  onChange: (v: string) => void;
  testID?: string;
}) {
  return (
    <View class="flex-row rounded-field bg-muted p-1 gap-1">
      <Each of={props.options} key={(o) => o.value}>
        {(o) => {
          const on = props.value === o().value;
          const onBg = o().tone === "success" ? "bg-success" : o().tone === "danger" ? "bg-danger" : "bg-primary";
          return (
            <Button
              onPress={() => props.onChange(o().value)}
              testID={props.testID ? `${props.testID}-${o().value}` : undefined}
              class={`flex-1 flex-row items-center justify-center gap-1.5 rounded-field py-2.5 min-h-[44px] transition-all ${
                on ? `${onBg} active:scale-[0.98]` : "bg-transparent"
              }`}
            >
              {o().icon ? (
                <Icon name={o().icon!} size={18} tint={on ? token("primary-foreground") : token("muted-foreground")} />
              ) : null}
              <Text class={`text-base font-semibold ${on ? "text-white" : "text-muted-foreground"}`}>
                {o().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}

// ---- Picker: styled single-choice select (phones: a bottom sheet) ----
export interface PickerItem {
  value: string;
  title: string;
  disabled?: boolean;
}
export function Picker(props: {
  items: PickerItem[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder: string;
  disabled?: boolean;
  title?: string;
  testID?: string;
}) {
  const chosen = () => props.items.find((i) => i.value === props.value)?.title;
  return (
    <Select
      items={props.items}
      value={props.value}
      placeholder={props.placeholder}
      disabled={props.disabled}
      accessibilityLabel={props.title ?? props.placeholder}
      onChange={(e) => props.onChange(e.value)}
      testID={props.testID}
      popupClass="bg-card rounded-t-sheet px-2 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]"
      listClass="max-h-[440px]"
      itemClass="px-4 py-3.5 rounded-field text-base text-foreground focus:bg-foreground/5 selected:bg-primary/10 selected:text-primary"
      groupClass="px-4 py-1.5 text-xs font-semibold text-muted-foreground"
      backdropClass="bg-black/40"
      trigger={
        <View
          class={`rounded-field border border-border bg-background px-3.5 min-h-[48px] flex-row items-center justify-between active:bg-foreground/5 ${
            props.disabled ? "opacity-50" : ""
          }`}
        >
          <Text
            class={`text-base flex-1 ${chosen() ? "text-foreground" : "text-muted-foreground"}`}
            style={{ numberOfLines: 1 }}
          >
            {chosen() || props.placeholder}
          </Text>
          <Icon name="chevronDown" size={18} tint={token("muted-foreground")} />
        </View>
      }
    />
  );
}

// ---- Score picker: fixed score levels, single choice (no free numeric input) ----
// 与服务器端 server/utils/score.ts 的 SCORE_LEVELS 完全一致：0.5 / 1 / 1.5 / 2（不含 0）
export const SCORE_LEVELS = ["0.5", "1", "1.5", "2"] as const;
export function ScorePicker(props: {
  value: string;
  onChange: (v: string) => void;
  tone?: "danger" | "success";
  disabled?: boolean;
  testIDPrefix?: string;
}) {
  const onBg = props.tone === "success" ? "bg-success" : "bg-danger";
  const prefix = props.testIDPrefix ?? "score";
  // 不用内层 Each：避免嵌套 Each 的缓存子节点不随 value 变化重渲染，
  // 导致选中态（红/绿高亮 + 白字）不刷新。四个档位固定，直接展开渲染。
  return (
    <View class="flex-row gap-2">
      {SCORE_LEVELS.map((l) => {
        const on = props.value === l;
        return (
          <Button
            onPress={() => { if (!props.disabled) props.onChange(l); }}
            disabled={props.disabled}
            testID={`${prefix}-${l}`}
            accessibilityLabel={`${l} 分`}
            class={`flex-1 items-center justify-center rounded-field py-2.5 min-h-[44px] border transition-all active:scale-[0.97] ${
              on ? `${onBg} border-transparent` : "bg-background border-border"
            } ${props.disabled ? "opacity-40" : ""}`}
          >
            <Text class={`text-base font-semibold ${on ? "text-white" : "text-foreground"}`}>
              {l}
            </Text>
          </Button>
        );
      })}
    </View>
  );
}

// ---- Empty state ----
export function Empty(props: { title: string; hint?: string; icon?: IconName }) {
  return (
    <View class="items-center justify-center py-20 gap-3">
      {props.icon ? (
        <View class="size-16 items-center justify-center rounded-full bg-muted">
          <Icon name={props.icon} size={30} tint={token("muted-foreground")} />
        </View>
      ) : null}
      <Text class="text-base font-medium text-foreground">{props.title}</Text>
      {props.hint ? <Text class="text-sm text-muted-foreground text-center px-8">{props.hint}</Text> : null}
    </View>
  );
}
