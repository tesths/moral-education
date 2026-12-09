# Web 端 GitHub 推送自动部署

推送代码到 `main`（改动 `web-server/` 时）即可自动部署到 Cloudflare Workers，工作流文件：[`.github/workflows/web-deploy.yml`](../../.github/workflows/web-deploy.yml)。

流程：`pnpm test`（门禁，测试不过不部署）→ `pnpm build:cf` → `wrangler deploy`（Worker）→ 可选 `sync-static.sh`（静态资源镜像到香港 VPS）。

> Worker 的运行时密钥 `DATABASE_URL`、`NUXT_JWT_SECRET` 已在 Cloudflare 侧持久化，部署不会清除，CI 里无需重复配置。

## 一次性配置：仓库 Secrets

在 GitHub 仓库 **Settings → Secrets and variables → Actions → New repository secret** 添加：

| 名称 | 必填 | 说明 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | ✅ | Cloudflare API Token，权限需含 **Workers Scripts:Edit**（编辑本账号 Worker）。在 Cloudflare 后台 My Profile → API Tokens → Create Token，用「Edit Cloudflare Workers」模板即可。 |
| `CLOUDFLARE_ACCOUNT_ID` | ✅ | `9aef1d0f1734f9f1f2f0f65e57037369` |
| `VPS_SSH_KEY` | 可选 | 能登录香港 VPS 的私钥（建议专用 deploy key，`ssh-keygen -t ed25519 -C deyu-deploy`，把公钥加到 VPS 的 `~/.ssh/authorized_keys`）。不配则该步跳过，只部署 Worker、不同步静态。 |
| `VPS_HOST` | 可选 | 默认 `root@45.125.19.193` |
| `VPS_KNOWN_HOSTS` | 可选 | VPS 的 known_hosts 行（`ssh-keyscan 45.125.19.193`）；留空则 CI 首次连接时自动 keyscan。 |

## 用 gh CLI 快速设置（推荐）

```bash
# Cloudflare API Token（粘贴你创建的 token）
gh secret set CLOUDFLARE_API_TOKEN -b '你的token'

# Account ID（已知）
gh secret set CLOUDFLARE_ACCOUNT_ID -b '9aef1d0f1734f9f1f2f0f65e57037369'

# 可选：VPS 同步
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
- 当前状态：**push 到 main（改动 web-server/）即自动部署 Worker**；如需同时把静态资源镜像到香港 VPS，再补 `VPS_SSH_KEY`（及可选 `VPS_HOST`/`VPS_KNOWN_HOSTS`）即可。
- 注意：所用 API Token 设了有效期（`expires_on` 约一周），到期前需在 Cloudflare 续期/重建并更新 Secret，否则部署会鉴权失败。

## VPS 静态同步已启用（2026-12-09）

- 生成专用 deploy 密钥 `~/.ssh/deyu_deploy`（ed25519），公钥已追加到 VPS `root@45.125.19.193:~/.ssh/authorized_keys`（不影响个人登录密钥）。
- 已配置 Secrets：`VPS_SSH_KEY`（专用私钥）、`VPS_HOST=root@45.125.19.193`、`VPS_KNOWN_HOSTS`（固定 host key）。
- 实测一次 `workflow_dispatch`：Worker 部署成功 + `[sync-static] 上传完成`，VPS `/var/www/deyu-static/_nuxt/` 文件已更新。
- 现状：**push 到 main（改动 web-server/）即自动：测试 → 构建 → 部署 Cloudflare Worker → 同步静态资源到香港 VPS。**
- 安全提示：`deyu_deploy` 是专用密钥，泄露或需轮换时——从 VPS `authorized_keys` 删掉对应行、重新生成并更新 `VPS_SSH_KEY` Secret 即可。

## 排障：Worker 503「exceeded resource limits」与偶发 500（2026-12-09）

- **Cloudflare 账户是 Free 计划：Worker CPU 限额默认仅 10ms**，且 Free 计划**不支持** `limits.cpu_ms`（`wrangler deploy` 会报 `CPU limits are not supported for the Free plan`，code 100328）。若需长 CPU，须升级付费计划。
- **现象一：登录接口偶发 500**。根因：线上未配 Hyperdrive，走 `@neondatabase/serverless` HTTP 直连，跨国 fetch 偶发失败且旧代码无重试；冷启动 seed 一次抖动会把共享 `_seedDone` 打成 rejected、清空全局，导致同期并发一起 500。已在 `server/utils/db.ts` 对 Neon HTTP 查询做瞬时错误重试、seed 加重试、索引 DDL 容错。
- **现象二：密集压测后连续 503「Worker exceeded resource limits」**。这是 **Cloudflare 对短时高频请求触发的临时资源保护/惩罚**，不是持续故障；**冷几十秒~几分钟会自动恢复**。以真实节奏（单用户间隔 1.5~2s、多人 10 并发）实测：登录均 200，无 500/503。**切勿对线上做几十次/秒的压测**，否则会人为触发 503。
- 健康检查 `/api/health` 不读库，始终应 200；若它 200 但业务接口异常，多半是 DB 连接层或临时限流，而非 Worker 挂死。
- 本次线上版本已确认为 git 提交 `aba2f4c`（含上述 db 修复），与 GitHub main 一致。
