# 德育管理系统部署方案：Cloudflare Workers + Neon（直连版）

> 生成时间：2026-11-29（Asia/Shanghai）  
> 方案选择：**Cloudflare Workers**（非 Pages）+ Nitro `cloudflare_module` + **Neon 新建数据库** + `@neondatabase/serverless` **直连**（`DATABASE_URL` 密钥，不建 Hyperdrive）  
> 本文仅为方案文档，**未修改代码、未创建云资源、未执行部署**。

---

> 本文原为部署前方案；**实际落地记录见下一节**，下文 Wrangler 章节仅作原理参考。

## 0. 实际落地记录（2026-11-29）

- **Neon 项目**：`deyu-management`（ID `tiny-bread-75044745`，区域 `aws-ap-southeast-1`），表结构见 [db/schema.sql](../db/schema.sql)。
- **Cloudflare CLI**：使用新的 `cf`（1.0.0-rc.6），不是 Wrangler；项目配置见 [cloudflare.config.ts](../cloudflare.config.ts) 与 [wrangler.config.ts](../wrangler.config.ts)。
- **线上地址**：https://deyu-management.tesths.workers.dev
- **部署方式**：Nuxt 用 `DEPLOY_TARGET=cloudflare nuxt build` 生成 `.output`，再由 [scripts/write-cf-output.mjs](../scripts/write-cf-output.mjs) 转换成 `cf` 的 Build Output，最后 `cf deploy --prebuilt --secrets-file <file>`。
- **环境变量**：Worker Secrets `DATABASE_URL`（Neon 连接池串）、`NUXT_JWT_SECRET`（运行时注入 runtimeConfig）。
- **登录有效期**：JWT 30 天（`exp - iat = 2592000` 秒），localStorage 持久化。
- **本地**：无 `DATABASE_URL` 时自动使用 SQLite；`pnpm dev` / `pnpm test`（121 个测试）保持可用。
- **时区**：业务时间统一 `Asia/Shanghai`（[server/utils/time.ts](../server/utils/time.ts)）。

 redeploy 命令：
 ```bash
 pnpm build:cf && node scripts/write-cf-output.mjs
 cf deploy --prebuilt --secrets-file /path/to/secrets.env
 ```

---

## 1. 结论先行

当前项目是 **Nuxt 4 全栈应用**（Nitro server 路由），数据层使用 **Node 内置 `node:sqlite` + 本地文件 `data/deyu.db`**。这套数据层在 Cloudflare Workers 上**无法运行**，原因是：

- Workers 没有可写文件系统，`node:sqlite` 不可用；
- 现有 API 全部是**同步**代码（`db.prepare().get/all/run()`），Workers 上访问 Neon 必须是异步；
- SQLite 专有语法（`?` 占位符、`AUTOINCREMENT`、`datetime('now','localtime')`、`lastInsertRowid`、`PRAGMA` 迁移）需要改写为 Postgres；
- Workers 运行在全球 UTC 时区，而业务代码按**本地时间**生成 `YYYY-MM-DD HH:mm:ss` 字符串做周/月统计与「不允许未来日期」校验，需显式固定 `Asia/Shanghai`，否则统计口径会错。

因此部署 = **两件事**：① 把数据层迁到 Neon Postgres；② 按 Cloudflare 官方方式配置 Nuxt/Nitro 并部署。

**直连方案为什么可行**：`@neondatabase/serverless` 的 `neon()` 走 HTTP（`fetch`），Workers 原生支持，无需 TCP、无需 `nodejs_compat`、无需 Hyperdrive。当前项目的事务都是「预先知道所有 SQL」的批量操作，可用 `sql.transaction([...])` 非交互式事务覆盖，无需 WebSocket 交互式事务。

---

## 2. 目标架构

```
浏览器
  │ HTTPS
  ▼
Cloudflare Worker（Nitro cloudflare_module）
  ├── Workers Assets：.output/public（静态资源 / _nuxt）
  └── SSR + /api/*：.output/server/index.mjs
        │  @neondatabase/serverless（HTTP fetch）
        │  DATABASE_URL = Neon 连接池连接串（Worker Secret）
        ▼
Neon Postgres（新建项目；main 分支生产，dev 分支开发/预览）
```

---

## 3. 前置条件（已在本机确认）

| 项目 | 状态 |
|---|---|
| Node / pnpm | Node v24.18.0；项目使用 pnpm-lock.yaml |
| Neon CLI | 9.9.3，已登录（账号 `8e8f0ce4-...`）
| Wrangler | 4.152.0（全局），`~/.wrangler` 已有配置 |
| 现有 Neon 项目 | `checkclass-production`、`checkclass-staging` 等（**本次不使用**，按你的要求新建） |
| Git | 当前目录**不是 git 仓库**；建议先 `git init` 再改造，便于回滚 |

> 注意：现有 `checkclass-staging` 里是另一套应用的表（`users`、`transcriptions`、`alembic_version` 等），不要复用。

---

## 4. Neon 侧：新建数据库

### 4.1 创建项目（建议命令，执行时请不要把连接串打印到聊天里）

```bash
neon projects create \
  --name deyu-management \
  --region-id aws-ap-southeast-1 \
  --database deyu \
  --role deyu_owner \
  --no-secrets
```

- 区域建议 `aws-ap-southeast-1`（离国内用户较近，且 Neon 各后端能力齐全）；
- 记录返回的 `projectId`，下面用 `<PROJECT_ID>` 代替。

### 4.2 取两条连接串（用途不同）

```bash
# 应用用：连接池串 → 写入 Cloudflare Secret（不要回显）
neon connection-string --project-id <PROJECT_ID> --pooled

# 迁移/ Seed 用：直连串 → 本地一次性脚本使用（不要回显）
neon connection-string --project-id <PROJECT_ID>
```

- **Worker Secret 用连接池串**（Neon 官方建议应用流量走 pooling）；
- 不要使用连接池串执行 DDL 迁移/建表；DDL 用直连串或 Neon SQL Editor。

### 4.3 分支策略（可选但推荐）

- `main`：生产；
- `dev`（由 `main` 创建）：本地开发和自动化测试；
- 后续每个功能可开临时分支，`neon diff` 看结构差异。

---

## 5. Cloudflare 侧：Worker 与密钥

### 5.1 确认登录

```bash
wrangler whoami
```
若未登录会打开浏览器，请你在浏览器中完成授权（agent 不应代你登录）。

### 5.2 设置 Secrets（在部署前完成）

```bash
wrangler secret put DATABASE_URL   # 粘贴 4.2 的连接池串
wrangler secret put NUXT_JWT_SECRET # 生成一个强随机串，不要用 README 里的默认密钥
```

> **关键**：当前 `nuxt.config.ts` 在模块顶层读 `process.env.JWT_SECRET` 并写死进 `runtimeConfig`。Cloudflare 官方要求「环境变量在 handler 内通过 `useRuntimeConfig(event)` 读取，不能在模块顶层读」。改造时需把 `runtimeConfig` 改成：
> ```ts
> runtimeConfig: { jwtSecret: '', databaseUrl: '' }
> ```
> 然后由 Worker Secret `NUXT_JWT_SECRET` 在运行时覆盖 `jwtSecret`（Nitro 的 `NUXT_` 前缀映射）。`JWT_SECRET` 原变量名可保留给本地 Node 运行使用，但 Workers 上依赖 `NUXT_JWT_SECRET`。

### 5.3 Wrangler 配置（新建 `wrangler.jsonc`）

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "deyu-management",
  "compatibility_date": "2026-11-29",
  "observability": { "enabled": true }
}
```

注意：
- **不要写 `main` / `assets`**：Nitro 构建时会生成 `.output/server/wrangler.json`，重复声明会冲突；
- **不要写 `hyperdrive`**：直连方案不需要；
- **不要手动加 `nodejs_compat`**：Nitro 的 cloudflare 预设会自行处理（其生成的 `no_nodejs_compat_v2` 是有意为之）；
- `.gitignore` 加入 `.wrangler`、`.dev.vars*`。

---

## 6. 代码改造清单（按文件）

### 6.1 依赖与脚本

`package.json`：
- 新增依赖：`pnpm add @neondatabase/serverless`
- 新增 devDependency：`pnpm add -D wrangler`
- scripts 增加：
  ```json
  "preview": "pnpm build && wrangler dev",
  "deploy": "pnpm build && wrangler deploy",
  "cf-typegen": "wrangler types"
  ```

### 6.2 `nuxt.config.ts`

```ts
export default defineNuxtConfig({
  compatibilityDate: '2026-11-29',           // 必须 >= 2025-07-17
  modules: ['@nuxt/ui', '@nuxt/test-utils/module'],
  nitro: {
    preset: 'cloudflare_module',            // Nuxt 3/4 用 Nitro v2 的 cloudflare_module
    cloudflare: { deployConfig: true, nodeCompat: true },
    experimental: { asyncContext: true },
  },
  runtimeConfig: { jwtSecret: '', databaseUrl: '' }, // 运行时由 NUXT_* Secret 注入
})
```

另需加入 Cloudflare 官方的 **`_headers` 缓存头修复 hook**（`nitro:init` → `compiled`，按路径 specificity 排序重写 `.output/public/_headers`，每条规则前加 `!` 覆盖），否则 `/_nuxt/builds/latest.json` 会出现两个 `Cache-Control`。原文见参考链接 [1]。

### 6.3 数据层 `server/utils/db.ts`（核心改造）

改为异步 Neon 适配器，例如：

```ts
import type { H3Event } from 'h3'
import { neon } from '@neondatabase/serverless'

export function getSql(event: H3Event) {
  const cfg = useRuntimeConfig(event)
  const url = cfg.databaseUrl || (event.context.cloudflare?.env as any)?.DATABASE_URL
  if (!url) throw createError({ statusCode: 500, statusMessage: 'DATABASE_URL 未配置' })
  return neon(url as string)
}
```

> 本地 Node 运行（vitest e2e / `node .output/server/index.mjs`）可用 `.env` 的 `NUXT_DATABASE_URL` 指向 dev 分支的池化串，或保留 SQLite 分支（见第 8 节）。若保留 SQLite 分支，必须用**动态 `import('node:sqlite')`**，不能在模块顶层静态 import，否则 Worker bundle 启动即失败。

### 6.4 全部 API 与 session 的调用方式改造

共 **约 25 个文件**需要把同步调用改成 `await`（清单来自代码检索）：

| 原写法 | 新写法 |
|---|---|
| `db.prepare('SELECT ... WHERE account=?').get(v)` | `(await sql.query('SELECT ... WHERE account=$1', [v])).rows[0]` |
| `db.prepare(sql).all(...params)` | `(await sql.query(sqlWith$n, params)).rows` |
| `db.prepare('INSERT ...').run(...).lastInsertRowid` | `(await sql.query('INSERT ... RETURNING id', params)).rows[0].id` |
| `db.exec('BEGIN') / COMMIT / ROLLBACK` | `await sql.transaction([...])`（所有 SQL 先构造成查询数组） |
| `?` 动态占位（如 `IN (${scope.map(() => '?')})`） | `$1,$2,...` 动态编号 |
| `datetime('now','localtime')` 默认值 | 由 JS 显式传入 `Asia/Shanghai` 时间串，或 DDL 用 `to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS')` |

涉及文件：
- `server/utils/session.ts`（`requireUser` 变 async；所有调用方需 `await requireUser/requireRole`）
- `server/api/auth/login.post.ts`、`auth/me.get.ts`
- `server/api/records/*`（index.get/post、batch.post、[id]/void.post）
- `server/api/stats/summary.get.ts`
- `server/api/admin/{grades,classes,students,users,rules}/*`

事务场景映射：
- `records/batch.post.ts` 的批量插入 → `sql.transaction(payload.map(...))`；
- `admin/rules/[id].delete.ts` 的「先 UPDATE records 再 DELETE rule」→ `sql.transaction([updateQ, deleteQ])`；
- 其他单条写操作直接 `await sql.query(...)`。

> `sql.query(text, params)` 是 `@neondatabase/serverless` v1+ 的常规参数化调用方式；`neon()` 返回的 `sql` 本身只能作为 tagged template 使用（直接 `sql(text, params)` 会报错）。模板拼接动态 SQL 时可用 `sql.unsafe()` 或先构造 `$n` 占位符文本。

### 6.5 日期/时区（高风险点）

`server/utils/recordDate.ts` 当前用 `new Date().getFullYear()/getHours()`（依赖进程本地时区）。Workers 始终是 UTC，直接部署会导致：
- 「今天」与用户实际日期不一致（差 8 小时，跨日时尤其明显）；
- 周/月统计（`date(r.created_at)`）与业务日期错位。

改造建议：统一用 `Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', ... })` 或直接 `new Date(Date.now() + 8 * 3600_000)` 生成北京时间串，并让 `created_at` 默认值也保持同一口径。

---

## 7. Schema / 数据迁移

### 7.1 DDL（在 Neon SQL Editor 或本地 psql 用直连串执行一次）

把 SQLite schema 翻译为 Postgres（`created_at` 保持 `TEXT` 存北京时间串，以兼容现有 `date(r.created_at)` 查询）：

```sql
CREATE TABLE IF NOT EXISTS grades (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS classes (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  grade_id INTEGER NOT NULL REFERENCES grades(id),
  head_teacher_user_id INTEGER
);
CREATE TABLE IF NOT EXISTS students (
  id BIGSERIAL PRIMARY KEY,
  student_no TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  class_id INTEGER NOT NULL REFERENCES classes(id)
);
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  account TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','principal','moral_director','grade_director','head_teacher','student')),
  grade_id INTEGER REFERENCES grades(id),
  class_id INTEGER REFERENCES classes(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS')
);
CREATE TABLE IF NOT EXISTS rule_items (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('add','subtract')),
  default_score INTEGER NOT NULL DEFAULT 1,
  category TEXT,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS records (
  id BIGSERIAL PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id),
  student_id INTEGER REFERENCES students(id),
  rule_item_id INTEGER REFERENCES rule_items(id),
  custom_rule_name TEXT,
  type TEXT NOT NULL CHECK (type IN ('add','subtract')),
  score INTEGER NOT NULL,
  reason TEXT,
  recorder_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_records_class ON records(class_id);
CREATE INDEX IF NOT EXISTS idx_records_created ON records(created_at);
```

> SQLite 的 `PRAGMA` / `sqlite_master` 迁移逻辑（`migrateUsersRoleConstraint`、`migrateRecordsCustomRuleName`）在 Postgres 中不再需要，改为在仓库里保留一份 `db/schema.sql` 作为唯一结构来源，变更用编号迁移脚本管理。

### 7.2 初始数据

`server/utils/db.ts` 中的 `seed()` 含 6 个年级、34 个班、每班 3 名演示学生、10 个扣分项、8 个账号及少量演示记录。二选一：

- **推荐**：写一个一次性 Node 脚本（复用 `bcryptjs` 生成密码哈希），用直连串把 seed 数据写入 Neon；
- 或把 `seed()` 改造成 `ensureSeed(sql)`，首次启动时执行（注意并发启动的幂等性，用 `INSERT ... ON CONFLICT DO NOTHING`）。

生产 PostgreSQL 不得使用公开的演示账号或默认密码；服务端空库会拒绝启动业务 API，必须先通过受控迁移初始化数据。演示账号只允许存在于本地 SQLite 开发库。

### 7.3 历史数据（可选）

若要保留现有 `data/deyu.db` 的真实数据，可用 `pgloader` 或自写导出脚本（SQLite → CSV/JSON → Postgres）；若只是演示数据，直接重新 seed 更简单。

---

## 8. 本地开发与测试策略（两种可选）

| 方案 | 做法 | 优点 | 代价 |
|---|---|---|---|
| A. 双模式（推荐） | `getSql()` 检测到 Worker/有 `DATABASE_URL` 走 Neon；本地 Node/vitest 仍动态加载 `node:sqlite` | 现有 114 个测试与 `pnpm dev` 零改动继续可用；Worker bundle 不静态引用 `node:sqlite` | `db.ts` 内需维护两套查询实现或一个兼容层 |
| B. 全量切 Neon | 本地 `.env` 配 `NUXT_DATABASE_URL` 指向 Neon `dev` 分支；e2e 测试也连该分支 | 代码只有一套路径，最接近生产 | 测试依赖外网/凭据；e2e 需要分支数据隔离与清理 |

**建议选 A**：用 async 兼容层保留 `prepare(sql) → { get, all, run }` 形态，内部按环境分发；Worker 构建时不静态 `import` SQLite 模块。这样 vitest 配置（覆盖率排除 `db.ts`/`session.ts`）无需变动。

---

## 9. 构建、本地验证与部署

```bash
pnpm install
pnpm cf-typegen                 # wrangler types，生成绑定类型（可选）
pnpm preview --port 8787        # build + wrangler dev（本地 Workers 运行时）
```

本地验证清单：
1. `curl -I http://localhost:8787/_nuxt/builds/latest.json` → **只有一个** `Cache-Control: public, max-age=1, immutable`；
2. 浏览器打开登录页，用 seed 账号登录；
3. 调 `/api/auth/me`、`/api/records`、`/api/stats/summary?period=week`，确认数据正常；
4. 在 `nuxt dev` 下确认 server 路由能读到 `event.context.cloudflare.env`（`compatibilityDate >= 2025-07-17`）；
5. 跑一遍 `pnpm test`（若选方案 A，应仍全绿）。

部署（**本方案不执行，需你确认后手动运行**）：

```bash
pnpm deploy     # = pnpm build && wrangler deploy
```

部署后：
- 在 Cloudflare dashboard 配置自定义域 / DNS（本方案不改 DNS）；
- 再次验证登录、录入、统计三条主链路；
- `wrangler tail` 观察 Worker 日志。

---

## 10. 风险与注意事项

1. **时区**是最大的隐性坑：Workers 为 UTC，必须显式固定 `Asia/Shanghai`（见 6.5）。
2. **HTTP 驱动事务**：`sql.transaction([...])` 是非交互式的，要求所有查询提前构造；当前两处事务都能满足。若以后需要「读后写」的交互式事务，才需要换 `Pool`/`Client` + WebSocket（Cloudflare 上必须在一个请求内创建并关闭）。
3. **64 MB 请求/响应上限**：本应用数据量远低于此，可忽略。
4. **瞬时连接抖动**：建议对 HTTP 查询加简单重试（2~3 次指数退避）。
5. **`node:sqlite` 静态 import**：必须消除，否则 Worker 启动失败。
6. **默认密钥**：`deyu-dev-secret-change-me` 和演示密码不可带入生产。
7. **Wrangler 配置冲突**：不要在 `wrangler.jsonc` 写 `main`/`assets`/`hyperdrive`/`nodejs_compat`。
8. **缓存头叠加**：务必加入官方 hook，否则静态资源缓存策略异常。

---

## 11. 需要你手动确认/完成的事项

- [ ] 创建 Neon 新项目（第 4 节）并给出 `<PROJECT_ID>`（连接串不要贴到聊天）
- [ ] 确认 Cloudflare 账号已登录（`wrangler whoami`）
- [ ] 设置 `DATABASE_URL`、`NUXT_JWT_SECRET` 两个 Secret
- [ ] 确认采用本地开发策略 A（双模式）还是 B（全量 Neon）
- [ ] 确认生产 PostgreSQL 未创建本地演示账号
- [ ] 确认后再执行 `pnpm deploy`

---

## 12. 参考链接

1. Cloudflare：Migrate Nuxt from Vercel to Workers（含 `cloudflare_module` 配置、缓存头修复 hook）— https://developers.cloudflare.com/workers/static-assets/migration-guides/vercel-to-workers/nuxt/
2. Cloudflare：Workers 连接 Neon（直连 `@neondatabase/serverless` 步骤）— https://developers.cloudflare.com/workers/databases/third-party-integrations/neon/
3. Neon：Serverless driver（HTTP `neon()`、`sql.transaction()`、Workers 下 Pool/Client 限制）— https://neon.com/docs/serverless/serverless-driver
4. Nitro v2 Cloudflare 部署文档 — https://github.com/nitrojs/nitro/blob/v2/docs/2.deploy/20.providers/cloudflare.md
5. Neon：连接池与连接串 — https://neon.com/docs/connect/connection-pooling
