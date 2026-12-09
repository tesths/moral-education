// App-wide reactive state: auth + a lightweight toast + session idle timeout.
import { signal } from "nsh";
import { type User, loadSession, getUser, clearSession } from "./api";

export const authUser = signal<User | null>(null);
export const booted = signal(false);

// ---- 会话空闲超时（纯客户端）----
// 20 分钟内没有任何操作（触屏 / 回到前台）即自动退出登录并回到登录页，
// 用于强制学生每次使用都重新登录自己的账号，避免别人顶用已登录的机器。
export const IDLE_LIMIT_MS = 20 * 60 * 1000;
export const IDLE_TICK_MS = 15 * 1000;
let lastActivityAt = 0;
let idleTimer: number | undefined;

export type ToastKind = "success" | "error" | "info";
export interface ToastMsg {
  id: number;
  kind: ToastKind;
  text: string;
}

export const toasts = signal<ToastMsg[]>([]);
let toastSeq = 1;

export function toast(kind: ToastKind, text: string) {
  const id = toastSeq++;
  toasts.update((list) => [...list, { id, kind, text }]);
  setTimeout(() => {
    toasts.update((list) => list.filter((t) => t.id !== id));
  }, 2800);
}

export function dismissToast(id: number) {
  toasts.update((list) => list.filter((t) => t.id !== id));
}

// 记录一次「用户仍在操作」，重置空闲计时。
export function markActivity() {
  lastActivityAt = Date.now();
}

// 静默退出：清会话、回登录页，不弹提示。
let onAutoLogout: (() => void) | null = null;
export function setAutoLogoutHandler(fn: (() => void) | null) {
  onAutoLogout = fn;
}
function forceLogout() {
  stopIdleWatch();
  clearSession().finally(() => {
    authUser.set(null);
    onAutoLogout?.();
  });
}

// 检查是否已空闲超时。返回 true 表示已触发退出。
export function checkIdle(): boolean {
  if (!authUser()) return false;
  if (lastActivityAt && Date.now() - lastActivityAt >= IDLE_LIMIT_MS) {
    forceLogout();
    return true;
  }
  return false;
}

// 会话开始时启动计时与巡检；退出时停止。
export function startIdleWatch() {
  lastActivityAt = Date.now();
  stopIdleWatch();
  idleTimer = setInterval(() => {
    checkIdle();
  }, IDLE_TICK_MS);
}

export function stopIdleWatch() {
  if (idleTimer !== undefined) {
    clearInterval(idleTimer);
    idleTimer = undefined;
  }
}

export async function bootstrap() {
  await loadSession();
  const u = getUser();
  authUser.set(u);
  booted.set(true);
  if (u) startIdleWatch();
}

export function setUser(u: User | null) {
  authUser.set(u);
  if (u) {
    startIdleWatch();
  } else {
    stopIdleWatch();
  }
}

