// API client for 德育管理系统 backend.
// All protected endpoints take `Authorization: Bearer <token>`.
// Base URL is configurable; defaults to the staging deployment.

import { Storage } from "nsh";

export const DEFAULT_BASE_URL = "https://deyu-stage.dididigu.com";
const FALLBACK_BASE_URL = "https://deyu-worker.dididigu.com";
const REQUEST_TIMEOUT_MS = 15000;

const BASE_KEY = "deyu.baseUrl";
const TOKEN_KEY = "deyu.token";
const USER_KEY = "deyu.user";

export type Role =
  | "admin"
  | "principal"
  | "moral_director"
  | "grade_director"
  | "head_teacher"
  | "deputy_head_teacher"
  | "student";

export interface RoleInfo {
  id: number;
  role: Role;
  grade_id: number | null;
  class_id: number | null;
  grade_name?: string | null;
  class_name?: string | null;
  enabled?: number;
}

export interface User {
  id: number;
  account: string;
  name: string;
  role: Role;
  grade_id: number | null;
  class_id: number | null;
  roleId: number;
  allRoles?: RoleInfo[];
}

export interface LoginResult {
  token: string;
  user: User;
  roles: RoleInfo[];
  currentRoleId: number;
}

export interface Grade {
  id: number;
  name: string;
}
export interface ClassInfo {
  id: number;
  name: string;
  grade_id: number;
  grade_name?: string;
  head_teacher_name?: string | null;
}
export interface RuleItem {
  id: number;
  name: string;
  type: "add" | "subtract";
  category?: string | null;
  default_score?: number | null;
  enabled?: number;
}
export interface RecordRow {
  id: number;
  class_id: number;
  class_name: string;
  student_id?: number | null;
  rule_item_id?: number | null;
  rule_name?: string | null;
  custom_rule_name?: string | null;
  category?: string | null;
  type: "add" | "subtract";
  score: number;
  reason?: string | null;
  recorder_user_id: number;
  recorder_name?: string;
  recorder_role?: Role;
  status: "active" | "void";
  created_at: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// --- session state kept in memory + Storage ---
let baseUrl = DEFAULT_BASE_URL;
let token: string | null = null;
let currentUser: User | null = null;

export function getBaseUrl() {
  return baseUrl;
}
export function setBaseUrl(url: string) {
  baseUrl = url.replace(/\/+$/, "");
}
export function getToken() {
  return token;
}
export function getUser() {
  return currentUser;
}

export async function loadSession(): Promise<void> {
  const savedBase = await Storage.getItem(BASE_KEY);
  if (savedBase) baseUrl = savedBase;
  const t = await Storage.getItem(TOKEN_KEY);
  const u = await Storage.getItem(USER_KEY);
  if (t && u) {
    token = t;
    try {
      currentUser = JSON.parse(u) as User;
    } catch {
      currentUser = null;
    }
  }
}

async function persist(base: string, t: string, u: User) {
  baseUrl = base.replace(/\/+$/, "");
  token = t;
  currentUser = u;
  await Storage.setItem(BASE_KEY, baseUrl);
  await Storage.setItem(TOKEN_KEY, t);
  await Storage.setItem(USER_KEY, JSON.stringify(u));
}

export async function clearSession(): Promise<void> {
  token = null;
  currentUser = null;
  await Storage.removeItem(TOKEN_KEY);
  await Storage.removeItem(USER_KEY);
}

// Abort timed-out requests so a dead route does not leave native networking
// work running after the UI has already reported a failure.
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (timedOut) throw new ApiError(0, "网络超时，请检查网络");
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "网络连接失败，请检查网络或服务器地址");
  } finally {
    clearTimeout(timer);
  }
}

function isGatewayFailure(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 526);
}

function canUseFallback(allowFallback: boolean): boolean {
  return allowFallback && baseUrl === DEFAULT_BASE_URL;
}

// The Worker hostname bypasses the Hong Kong VPS entrance. Only explicitly
// selected calls may use it; record mutations are never retried automatically.
interface FetchResult {
  response: Response;
  base: string;
}

async function fetchWithFallback(
  path: string,
  init: RequestInit,
  allowFallback: boolean,
): Promise<FetchResult> {
  const primaryUrl = baseUrl + path;
  if (!canUseFallback(allowFallback)) {
    return { response: await fetchWithTimeout(primaryUrl, init), base: baseUrl };
  }

  let primaryResponse: Response | undefined;
  let primaryError: unknown;
  try {
    primaryResponse = await fetchWithTimeout(primaryUrl, init);
    if (!isGatewayFailure(primaryResponse.status)) {
      return { response: primaryResponse, base: baseUrl };
    }
  } catch (e) {
    primaryError = e;
  }

  try {
    return {
      response: await fetchWithTimeout(FALLBACK_BASE_URL + path, init),
      base: FALLBACK_BASE_URL,
    };
  } catch {
    if (primaryError) throw primaryError;
    // Preserve the original gateway response so the caller can show its
    // status/message if both routes are unavailable.
    return { response: primaryResponse!, base: baseUrl };
  }
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const { method = "GET", body, auth = true } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    const result = await fetchWithFallback(
      path,
      {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      method === "GET",
    );
    res = result.response;
    // Keep the current session on the working route after a VPS gateway
    // failure. The persisted preference remains unchanged for the next boot.
    if (result.base !== baseUrl && baseUrl === DEFAULT_BASE_URL) {
      baseUrl = result.base;
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "网络连接失败，请检查网络或服务器地址");
  }

  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = (await res.json()) as any;
      msg = data?.statusMessage || data?.message || msg;
    } catch {
      /* ignore body parse */
    }
    if (res.status === 401) {
      await clearSession();
    }
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as unknown as T;
  return (await res.json()) as T;
}

// --- endpoints ---

export async function login(account: string, password: string, base?: string): Promise<LoginResult> {
  const targetBase = (base || baseUrl).replace(/\/+$/, "");
  // login must not depend on stored token
  let res: Response;
  let resolvedBase = targetBase;
  try {
    // Login is safe to repeat at the alternate host because it creates no
    // application record; this also lets users sign in if the VPS is offline.
    if (targetBase === DEFAULT_BASE_URL) {
      const currentBase = baseUrl;
      baseUrl = targetBase;
      try {
        const result = await fetchWithFallback(
          "/api/auth/login",
          {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ account, password, portal: "student" }),
          },
          true,
        );
        res = result.response;
        resolvedBase = result.base;
      } finally {
        // Preserve a successful fallback route for the session. Otherwise
        // the first post-login request would immediately hit the failed VPS.
        if (resolvedBase === targetBase) baseUrl = currentBase;
      }
    } else {
      res = await fetchWithTimeout(targetBase + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ account, password, portal: "student" }),
      });
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "网络连接失败，请检查网络或服务器地址");
  }
  if (!res.ok) {
    let msg = res.status === 401 ? "账号或密码错误" : `登录失败 (${res.status})`;
    try {
      const d = (await res.json()) as any;
      msg = d?.statusMessage || d?.message || msg;
    } catch {
      /* */
    }
    throw new ApiError(res.status, msg);
  }
  const data = (await res.json()) as LoginResult;
  await persist(resolvedBase, data.token, data.user);
  return data;
}

export function getGrades(): Promise<Grade[]> {
  return request<Grade[]>("/api/admin/grades");
}
export function getClasses(): Promise<ClassInfo[]> {
  return request<ClassInfo[]>("/api/admin/classes");
}
export function getRules(): Promise<RuleItem[]> {
  return request<RuleItem[]>("/api/admin/rules?enabled=1");
}

export interface CreateRecordInput {
  class_id: number;
  type: "add" | "subtract";
  score: number;
  rule_item_id?: number | null;
  custom_rule_name?: string | null;
  reason?: string | null;
  date?: string | null;
}
export function createRecord(input: CreateRecordInput): Promise<{ id: number }> {
  return request<{ id: number }>("/api/records", { method: "POST", body: input });
}

export interface RecordsQuery {
  from?: string;
  to?: string;
  grade_id?: number;
  class_id?: number;
  type?: "add" | "subtract";
  limit?: number;
  offset?: number;
}
export function getRecords(q: RecordsQuery = {}): Promise<RecordRow[]> {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== null && v !== "") parts.push(`${k}=${encodeURIComponent(String(v))}`);
  }
  const qs = parts.length ? `?${parts.join("&")}` : "";
  return request<RecordRow[]>("/api/records" + qs);
}

export function voidRecord(id: number): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/records/${id}/void`, { method: "POST" });
}

// --- helpers ---
export function isSupervisor(user: User | null): boolean {
  return user?.role === "student";
}

// Today's date as YYYY-MM-DD in local time.
export function todayStr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
