# Web 端 GitHub 推送自动部署

推送代码到 `main`（改动 `web-server/` 时）即可自动部署到 Cloudflare Workers，工作流文件：[`.github/workflows/web-deploy.yml`](../../.github/workflows/web-deploy.yml)。

流程：`pnpm test`（门禁，测试不过不部署）→ `pnpm build:cf` → `sync-static.sh`（静态资源镜像到香港 VPS，先同步静态资源，**带 3 次重试 + 递归内容校验**）→ `wrangler deploy`（Worker）→ `node scripts/verify-deploy-assets.mjs`（部署后自检线上引用的 /_nuxt 资源是否全 200）→ `verify-boot.mjs`（Chrome 从首页进入登录页，并核对本次构建 ID）。

> ⚠️ **顺序不能反**：必须先把新静态资源同步到 VPS，再部署 Worker。
> 若先部署 Worker（新 HTML 引用新 hash 的入口 JS）而 VPS 静态同步失败（如 SSH connection reset），
> Caddy 对 `/_nuxt/*` 只做 `file_server`（缺文件直接 404，不回源 Worker）→ 入口 JS 404 → **整页白屏**。
> 先同步的话：同步失败会在 Worker 部署前中止（线上保持旧 HTML + 旧资源，仍可用）；同步成功再换 HTML。
> 事故复盘见本文末尾「2026-12-14 白屏事故」。

> Worker 的运行时密钥 `DATABASE_URL`、`NUXT_JWT_SECRET` 已在 Cloudflare 侧持久化，部署不会清除，CI 里无需重复配置。

## 一次性配置：仓库 Secrets

在 GitHub 仓库 **Settings → Secrets and variables → Actions → New repository secret** 添加：

| 名称 | 必填 | 说明 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | ✅ | Cloudflare API Token，权限需含 **Workers Scripts:Edit**（编辑本账号 Worker）。在 Cloudflare 后台 My Profile → API Tokens → Create Token，用「Edit Cloudflare Workers」模板即可。 |
| `CLOUDFLARE_ACCOUNT_ID` | ✅ | `9aef1d0f1734f9f1f2f0f65e57037369` |
| `VPS_SSH_KEY` | ✅ | 能登录香港 VPS 的私钥（建议专用 deploy key，`ssh-keygen -t ed25519 -C deyu-deploy`，把公钥加到 VPS 的 `~/.ssh/authorized_keys`）。缺失时中止发布。 |
| `VPS_HOST` | 可选 | 默认 `root@45.125.19.193` |
| `VPS_KNOWN_HOSTS` | 可选 | VPS 的 known_hosts 行（`ssh-keyscan 45.125.19.193`）；留空则 CI 首次连接时自动 keyscan。 |

## 用 gh CLI 快速设置（推荐）

```bash
# Cloudflare API Token（粘贴你创建的 token）
gh secret set CLOUDFLARE_API_TOKEN -b '你的token'

# Account ID（已知）
gh secret set CLOUDFLARE_ACCOUNT_ID -b '9aef1d0f1734f9f1f2f0f65e57037369'

# 必需：VPS 同步
gh secret set VPS_SSH_KEY -b "$(cat ~/.ssh/deyu_deploy)"
gh secret set VPS_HOST -b 'root@45.125.19.193'
```

## 手动触发 / 查看

- 手动跑一次：仓库 **Actions → Web Deploy → Run workflow**，或 `gh workflow run web-deploy.yml`。
- 看日志：`gh run list --workflow=web-deploy.yml`、`gh run view <id> --log`。

## 注意

- 部署不修改 Worker 的运行时 Secret（`DATABASE_URL`/`NUXT_JWT_SECRET`）。
- 若同时保留旧的 `web-ci.yml`，它只做测试；`web-deploy.yml` 内也跑一次测试作为门禁。两者并存无冲突（可后续把 CI 合并）。
- 首次跑若 Cloudflare 步骤报鉴权错误，检查 `CLOUDFLARE_API_TOKEN` 是否含 **Workers Scripts:Edit** 且 Account 正确。

## 已启用（2026-12-09）

- 已配置 Secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`。
- 已用一次 push 实测跑通整条流水线：测试 → build:cf → `wrangler deploy`（Worker）全部成功；VPS 同步因未配置 `VPS_SSH_KEY` 自动跳过。
- 当时状态：**push 到 main（改动 web-server/）即自动部署 Worker**；如需同时把静态资源镜像到香港 VPS，再补 `VPS_SSH_KEY`（及可选 `VPS_HOST`/`VPS_KNOWN_HOSTS`）即可。
- 注意：所用 API Token 设了有效期（`expires_on` 约一周），到期前需在 Cloudflare 续期/重建并更新 Secret，否则部署会鉴权失败。

## VPS 静态同步已启用（2026-12-09）

- 生成专用 deploy 密钥 `~/.ssh/deyu_deploy`（ed25519），公钥已追加到 VPS `root@45.125.19.193:~/.ssh/authorized_keys`（不影响个人登录密钥）。
- 已配置 Secrets：`VPS_SSH_KEY`（专用私钥）、`VPS_HOST=root@45.125.19.193`、`VPS_KNOWN_HOSTS`（固定 host key）。
- 实测一次 `workflow_dispatch`：Worker 部署成功 + `[sync-static] 上传完成`，VPS `/var/www/deyu-static/_nuxt/` 文件已更新。
- 现状：**push 到 main（改动 web-server/）即自动：测试 → 构建 → 同步静态资源到香港 VPS → 部署 Cloudflare Worker → 部署后资源自检。**
- 安全提示：`deyu_deploy` 是专用密钥，泄露或需轮换时——从 VPS `authorized_keys` 删掉对应行、重新生成并更新 `VPS_SSH_KEY` Secret 即可。

## 排障：Worker 503「exceeded resource limits」与偶发 500（2026-12-09）

- **Cloudflare 账户是 Free 计划：Worker CPU 限额默认仅 10ms**，且 Free 计划**不支持** `limits.cpu_ms`（`wrangler deploy` 会报 `CPU limits are not supported for the Free plan`，code 100328）。若需长 CPU，须升级付费计划。
- **现象一：登录接口偶发 500**。根因：线上未配 Hyperdrive，走 `@neondatabase/serverless` HTTP 直连，跨国 fetch 偶发失败且旧代码无重试；冷启动 seed 一次抖动会把共享 `_seedDone` 打成 rejected、清空全局，导致同期并发一起 500。已在 `server/utils/db.ts` 对 Neon HTTP 查询做瞬时错误重试、seed 加重试、索引 DDL 容错。
- **现象二：密集压测后连续 503「Worker exceeded resource limits」**。这是 **Cloudflare 对短时高频请求触发的临时资源保护/惩罚**，不是持续故障；**冷几十秒~几分钟会自动恢复**。以真实节奏（单用户间隔 1.5~2s、多人 10 并发）实测：登录均 200，无 500/503。**切勿对线上做几十次/秒的压测**，否则会人为触发 503。
- 健康检查 `/api/health` 不读库，始终应 200；若它 200 但业务接口异常，多半是 DB 连接层或临时限流，而非 Worker 挂死。
- 本次线上版本已确认为 git 提交 `aba2f4c`（含上述 db 修复），与 GitHub main 一致。

## 2026-12-14 白屏事故（已修复 + 已加固）

- **现象**：访问 https://deyu-stage.dididigu.com/ 是白页，打开什么都没有。
- **根因**：`7f6e874` 的 `Web Deploy` 运行中，**「Deploy Worker to Cloudflare」成功**（Worker 的新 HTML 引用
  新入口 `/_nuxt/D1goFfPx.js`），但随后的 **「Sync static assets to VPS」因 SSH connection reset 失败**
  → VPS 的 `/var/www/deyu-static/_nuxt/` 缺 D1goFfPx.js → Caddy 对 `/_nuxt/*` 是本地 file_server，返回 404
  → 页面没有任何 JS 可执行 → 因为 SSR 首屏在等客户端恢复登录身份时是空白的，于是整页白屏。
- **当时处置**：`gh run rerun 49254305505 --failed` 重跑失败步骤，同步成功，页面恢复。
- **根治（避免再次发生）**：
  1. `.github/workflows/web-deploy.yml`：把 `Prepare SSH` + `Sync static assets to VPS` **移到 `Deploy Worker` 之前**；
     同步失败会 `exit 1` 直接中止 job（**不会**部署新 Worker，线上保持旧版可用）。
  2. 同步步骤 **3 次重试**（`sleep` 递增），`sync-static.sh` 同步后**递归比对远端文件内容**（`rsync -rcni`，包括子目录）。
  3. Worker 部署后新增 **`Verify deployed page assets`** 步骤（`web-server/scripts/verify-deploy-assets.mjs`）：
     抓线上 HTML，其引用的每个 `/_nuxt/*` 必须 200，否则 job 失败报警。
  4. `web-server/app/app.vue`：SSR 首屏等待登录身份时不再渲染空节点，而是显示「正在加载…」占位；
     若 10 秒内 app 还没起来，内联脚本把占位改成「页面加载失败，请点击下方链接刷新重试」。
     —— 即使再遇到 JS 资源加载失败，也**不再是白页**。
