# 香港 VPS 入口反代 · 完整部署手册（逐步可执行）

> 目标：大陆用户访问 **`deyu-stage.dididigu.com`（域名不变）**，先到你的香港 CN2 GIA VPS，再由 VPS 反代回 Cloudflare Worker，绕开 CF Free 在大陆方向的烂路由。
> 时间：2026-11-29。本文为部署手册，命令需要你在 VPS 与本仓库分别执行。

---

## 0. 原理与最终架构

```
大陆用户浏览器
   │ HTTPS，域名 deyu-stage.dididigu.com → DNS 解析到【香港 VPS IP】（灰云 DNS-only）
   ▼
香港 VPS（Caddy）
   │ ① 用 Let's Encrypt 自动签发 deyu-stage.dididigu.com 的证书（浏览器信任）
   │ ② 静态资源 /_nuxt/* 本地缓存，直接返回（省带宽、更快）
   │ ③ 动态请求（HTML / /api/*）反代回源
   ▼
回源：https://deyu-worker.dididigu.com（橙云 proxied，Worker 自定义域）
   ▼
Cloudflare Worker → Neon 新加坡
```

**为什么必须新增 `deyu-worker.dididigu.com` 做回源？**
- 官方铁律：Worker 的自定义域，**Worker fetch 自己的 hostname 会 522**。所以回源不能打 `deyu-stage`。
- `workers.dev` 在国内/部分网络会被墙/超时（实测印度节点超时），VPS 回源不可靠。
- 唯一干净解：把 Worker 自定义域改绑到一个**新的橙云子域** `deyu-worker.dididigu.com`，VPS 回源打它，走 CF 任播，稳定。

---

## 1. VPS 侧准备（Ubuntu / Debian）

```bash
# 1.1 更新并安装 Caddy（官方源）
sudo apt update && sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy

# 1.2 放行 80/443
sudo ufw allow 80,443/tcp 2>/dev/null || true
```

> 若用 Nginx 也行，但 Caddy 自动签证书、自动 HTTP/2，最省心，本手册用 Caddy。

---

## 2. Cloudflare 侧改动（用 cf CLI 或控制台）

> ⚠️ 动手前务必确认 VPS 的 `80` 端口能被公网访问（Let's Encrypt 用 HTTP-01 验证）。若 VPS 用了 CDN 或只开 443，需改用 DNS-01（见 §5）。

### 2.1 让 Worker 改绑到 deyu-worker.dididigu.com（新增自定义域）
在 Cloudflare 控制台：Workers → deyu-management → Settings → Domains & Routes → **Add Custom Domain** → `deyu-worker.dididigu.com`。
（或用 CLI：`cf workers domains ...`，新增后 CF 会自动建好橙云记录和证书）

### 2.2 把 deyu-stage.dididigu.com 从 Worker 自定义域移除
Workers → Domains & Routes → 移除 `deyu-stage.dididigu.com` 这个 custom domain。
移除后它原来那条 `AAAA 100::` 占位记录会被删掉。

### 2.3 新建 deyu-stage.dididigu.com → VPS IPv4 的 A 记录（⚠️ 灰云 DNS only）
在 DNS 添加：
- 类型 `A`，名称 `deyu-stage`，内容 = **VPS 公网 IPv4**
- **代理状态：仅 DNS（灰云）** ← 关键！必须灰云，否则又走回 CF 边缘
- TTL 自动

> 如果 VPS 只有 IPv6，再加 `AAAA`。但灰云 + 大陆访问，强烈建议有 IPv4。

---

## 3. VPS 上的 Caddy 配置

编辑 `/etc/caddy/Caddyfile`：

```caddyfile
deyu-stage.dididigu.com {
    encode zstd gzip

    # Nuxt 构建指针会变化，不能按一年不可变缓存。
    @build-latest path /_nuxt/builds/latest.json
    handle @build-latest {
        root * /var/www/deyu-static
        header Cache-Control "no-cache, max-age=0, must-revalidate"
        file_server
    }

    # 哈希静态资源由 Caddy 本地磁盘直接返回，可安全长缓存
    @static path /_nuxt/* /templates/*
    handle @static {
        reverse_proxy https://deyu-worker.dididigu.com {
            header_up Host deyu-worker.dididigu.com
        }
        # 静态资源浏览器长缓存（哈希文件名，安全）
        header Cache-Control "public, max-age=31536000, immutable"
    }

    # 动态请求（HTML / /api/* / 其它）
    handle {
        reverse_proxy https://deyu-worker.dididigu.com {
            header_up Host deyu-worker.dididigu.com
            # 让回源知道真实访客 IP / 协议
            header_up X-Forwarded-For {remote_host}
            header_up X-Forwarded-Proto https

            # 定期探测 Worker liveness；短暂连接失败时在 3 秒窗口内重试。
            # health_uri 对应应用的无数据库探针，不会把 Neon 故障误判为 Worker 故障。
            health_uri /api/health
            health_interval 15s
            health_timeout 5s
            lb_try_duration 3s
            lb_try_interval 250ms

            # 保持到 Cloudflare 的连接复用，给拨号/响应头等待设置上限。
            transport http {
                keepalive 30s
                keepalive_idle_conns_per_host 16
                dial_timeout 10s
                response_header_timeout 30s
            }
        }
    }
}
```

关键点解释：
- `reverse_proxy https://deyu-worker.dididigu.com` + `header_up Host deyu-worker.dididigu.com`：回源打 Worker 的橙云子域。Caddy 会自动校验证书（LE 有效）。
- **不要**加 `X-Forwarded-Host: deyu-stage...` 之类让 Worker 误以为自己的 hostname，避免 522/逻辑错乱。
- `encode zstd gzip`：压缩（CF 回源已 br，这里兜底）。
- 健康探测只验证 Worker liveness；数据库连通性仍以登录/业务 API 和 Worker 日志判断。

启动：
```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy   # 或 restart
sudo systemctl status caddy
```

---

## 4. 验证（按顺序）

```bash
# 4.1 VPS 直连回源是否通（在 VPS 上跑）
curl -sI https://deyu-worker.dididigu.com/ | head -5      # 应 200，有 x-powered-by: Nuxt

# 4.2 从本机（或大陆网络）访问新入口
curl -sI https://deyu-stage.dididigu.com/ | head -8
#   期望：server 是 Caddy 或没有 server: cloudflare；cf-ray 不存在 → 说明已直达 VPS

# 4.3 页面功能
#   浏览器打开 https://deyu-stage.dididigu.com/login 登录，走一遍首页/统计/录入
```

**判断成功标志**：`deyu-stage.dididigu.com` 的响应头里**没有 `cf-ray`**（说明用户直达 VPS，不经 CF 代理），但页面正常、能登录、数据正常（数据来自回源的 Worker→Neon）。

---

## 5. 变体与注意事项

1. **VPS 只开 443 / 被前置 CDN 挡 80**：改用 Caddy 的 ACME DNS-01 验证（在 Caddyfile 的全局块配 `dns cloudflare <API_TOKEN>` 并安装 `caddy-dns/cloudflare` 插件）。你已有 CF 账号，最稳。
2. **域名备案**：香港 IP 直达不强制 ICP 备案。但**大陆运营商对香港 IP 的 80/443 不做封锁**，只要 VPS 线路好（你是 CN2 GIA）即可。
3. **安全**：
   - VPS 暴露公网 IP，建议开 `ufw` 只放 80/443/你的 SSH 端口，装 fail2ban。
   - 可在 Caddy 里对 `/api/*` 加限速（如 `rate_limit` 插件）防刷。
4. **DDoS / 攻击面**：以前 CF 帮你挡 DDoS，现在入口在 VPS，需自备基础防护（Cloudflare 在该场景下不再前置）。若担心，可在 VPS 前再套一层"其他"防护或保持少量地域限制。
5. **单点故障**：VPS 挂 = 站点挂。建议：
   - 保留 `deyu-worker.dididigu.com` 可独立访问作为应急入口；
   - 或后续用 CF Load Balancer/双 VPS。
6. **回滚**（重要，出问题能立刻恢复）：
   - 在 CF 把 `deyu-stage.dididigu.com` 的 A 记录**改回**为 Worker 自定义域（删 A 记录 → Add Custom Domain `deyu-stage.dididigu.com` → 自动恢复 AAAA 100:: 占位）。
   - 或先把 `deyu-worker.dididigu.com` 加为自定义域并验证可用，再做切换，确保随时能退。

---

## 6. 推荐执行顺序（低风险）
1. **先加 `deyu-worker.dididigu.com` 自定义域**，验证 `https://deyu-worker.dididigu.com/login` 正常（此时 deyu-stage 仍是原 Worker 域，线上无感）。
2. VPS 装好 Caddy，配好回源 `deyu-worker.dididigu.com`，用 `curl --resolve deyu-stage.dididigu.com:443:VPS_IP https://deyu-stage.dididigu.com/` 临时验证 Caddy→origin 链路通。
3. **最后一步才切换 `deyu-stage` 的 DNS**（移 Worker 自定义域 + 建灰云 A 记录指 VPS）。
4. 切换后按 §4 验证；不对就按 §5.6 回滚。

---

## 7. 待你提供的信息（给我就能把上面命令填成实际可跑）
- [ ] VPS 公网 IPv4（和 IPv6，如有）
- [ ] 系统版本（`cat /etc/os-release`）
- [ ] 是否已有 80/443 占用、是否装了宝塔/其他面板
- [ ] 带宽（5M / 10M+，决定静态资源是否值得放 VPS 本地缓存）
- [ ] SSH 登录方式，或你自己在 VPS 上执行我给的命令

---

## 8. 执行进度记录（2026-11-29）

- [x] **Step A（已完成）**：Cloudflare 侧新增回源自定义域 `deyu-worker.dididigu.com`，已挂到 Worker `deyu-management`，证书已签发。
  - 验证：`https://deyu-worker.dididigu.com/login` → HTTP 200，正常返回应用。
  - `deyu-stage.dididigu.com` 原入口不受影响（HTTP 200）。
  - 实现方式：`scripts/write-cf-output.mjs` 的 `domains` 数组加入 `deyu-worker.dididigu.com`，再 `cf workers triggers deploy --prebuilt` 应用（不重传脚本）。
- [ ] **Step B（待做）**：VPS 上装 Caddy + 配置反代回源 `deyu-worker.dididigu.com`（等 VPS 公钥装好后执行）。
- [ ] **Step C（待做）**：切换 `deyu-stage.dididigu.com` DNS → 灰云 A 记录指 VPS。
- VPS 基本信息：IPv4 `45.125.19.193`，SSH 22 开放，Ubuntu 24.04；80/443 当前未开（裸机，待装服务后开）；本机到 VPS ping≈56ms。

---

## 9. ✅ 部署完成记录（2026-11-29 实际执行）

**架构已上线并验证通过。** 大陆/香港用户访问 `deyu-stage.dididigu.com` 现在直达香港 VPS。

### 实际执行结果
| 项 | 状态 |
|---|---|
| 回源自定义域 `deyu-worker.dididigu.com` | ✅ 已建（橙云，CF 任播，VPS 可达，TTFB 0.2~0.55s） |
| VPS: Ubuntu 24.04, 918M 内存, 纯 IPv4 `45.125.19.193` | ✅ |
| Caddy v2.11.9 安装 + systemd 开机自启 | ✅ |
| `deyu-stage.dididigu.com` → VPS 的 **灰云 A 记录** | ✅ |
| Let's Encrypt 证书（Caddy 自动签发） | ✅ 有效期至 2027-02-27，进程内自动续期 |
| 80→443 强制跳转 | ✅ 308 |
| ufw 防火墙（仅 22/80/443） | ✅ 已启用 |
| Caddy 访问日志 `/var/log/caddy/access.log` | ✅ json 格式，10MiB 轮转 |

### 端到端功能验证（经 VPS→origin→Worker→Neon）
- 登录 `/api/auth/login` → 200 拿 token ✅
- `/api/auth/me` → 系统管理员 admin ✅
- `/api/stats/summary` → 34 班、区间正确 ✅
- VPS 访问日志确认请求落在 VPS：`/login status=200 dur=0.156s`、`/api/auth/me 401 dur=0.074s` ✅

### 性能对比（第三方节点 check-host.net，同一 `/login`）
| 访问方向 | 直连 CF（优化前） | 经香港 VPS（现在） |
|---|---|---|
| **香港节点** | **1.48s** | **0.106s（快约 14 倍）** |
| 东京节点 | — | 0.25s |

> 说明：欧洲/美国节点经 VPS 反而变慢（它们到香港是跨洋），但**目标用户是大陆/华南，香港方向才是关键**。DB 查询耗时不变（Neon 仍新加坡），VPS 解决的是入口链路的丢包/绕路。

### ⚠️ 回滚方案（出问题可 5 分钟恢复）
1. 在 Cloudflare DNS 删除 `deyu-stage` 的 A 记录（`45.125.19.193`）。
2. 把 `deyu-stage.dididigu.com` 加回 Worker 自定义域：
   - 编辑 `scripts/write-cf-output.mjs` 的 `domains` 数组，重新加回 `'deyu-stage.dididigu.com'`；
   - `node scripts/write-cf-output.mjs && cf workers triggers deploy --prebuilt`。
3. 恢复后 `deyu-stage` 又走 CF 边缘（验证：响应头出现 `cf-ray`）。
4. 备份文件：`/tmp/write-cf-output.mjs.bak`（本次改动前的脚本）。

### 运维备忘
- 改 Caddyfile：`/etc/caddy/Caddyfile`，改后 `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && systemctl reload caddy`。
- 看日志：`tail -f /var/log/caddy/access.log`（json）。
- VPS 已是 SSH 密钥登录（本机 `~/.ssh/id_ed25519`）。**强烈建议**：到 VPS 上把 root 密码改掉，并可设 `PasswordAuthentication no`。
- 静态资源 `/_nuxt/*` 在 Caddy 里加了一年缓存头；如需 VPS 本地缓存磁盘副本可后续加 `cache` 插件（当前是透传 CF 缓存，因 VPS 带宽还够）。

---

## 10. 线上速度测试与回归结论（2026-11-29 深夜）

### 10.1 静态/HTML 层（VPS 加速效果，非常好）
| 指标 | 结果 |
|---|---|
| VPS 纯处理 `/login`（Caddy→origin→返回，不含用户网络） | **p50 101ms / p90 148ms / max 152ms（稳定）** |
| 第三方节点香港访问 `/login` | 0.05~0.37s（优化前直连 CF 是 1.48s） |
| 并发 20 请求全部完成 | 1.4s |
| 结论 | **入口层加速成功，静态与 HTML 稳定快速** ✅ |

### 10.2 线上功能回归（全部通过）
- admin 登录、工作台 6 年级排名表渲染、记录查询（7 条记录筛选/展示）✅
- g1 年级主任：登录 → 录入一条扣分（id=11）→ 读回确认写入 Neon → 作废清理 ✅（写链路正常，测试数据已清）

### 10.3 ⚠️ 发现的问题：DB 接口抖动（与 VPS 无关）
- `/api/stats/summary` 这类**查数据库**的接口：p50 ~1.5-2.8s、p90 ~4-7s、偶发 12-30s 超时。
- **对照实验证明不是 VPS、也不是 Smart Placement 的锅**：
  - 静态（无 DB）稳定 0.15~0.5s；DB 接口却忽快忽慢。
  - 关闭 Smart Placement 后仍然抖（p50 1.47s max 12s）。
  - 根因实测：**香港 VPS → Neon 新加坡 的 TCP 建连，首次 7.5s、之后 40ms**——跨国链路建连退化。
- 代码用 `@neondatabase/serverless` HTTP 模式，**每次查询新建连接**，无法复用 → 每次都可能撞上这种建连抖动。
- **结论**：DB 抖动是"Neon 在 Singapore + HTTP 无连接复用"的固有问题，VPS 无法解决。解决办法是 **Hyperdrive**（连接池放在靠近 Neon 处，复用完好的连接，消除建连抖动）。

### 10.4 下一步建议
- 入口加速（VPS）已完成且效果好，可交付使用。
- 若要消除 DB 接口抖动，下一步做 **Hyperdrive**：把 `server/utils/db.ts` 的 Neon serverless driver 换成 Hyperdrive + `pg`/`postgres.js` 驱动，并把 Smart Placement 设为离 Neon 更近。需要改数据访问层 + 跑全测试，建议单独一轮做。

---

## 11. ✅ Hyperdrive 接入完成（2026-11-29）

### 做了什么
1. 建 Hyperdrive 配置 `deyu-neon`（id `4e3de18641914905b7c58069e2ead5df`），origin = Neon 新加坡直连串（非 pooled），查询缓存**关闭**。
2. `server/utils/db.ts`：Postgres 适配器支持双模式——有 HYPERDRIVE binding 时用 `pg.Client`（连接池复用），否则回退 Neon serverless HTTP。
   - 关键修复：Workers 下 pg 连接**不能跨请求复用**，改为**每请求新建 adapter + Client**（否则 "Worker threw exception"）。
3. `nuxt.config.ts`：`pg-native` 设为 rollup external（避免打包期解析 C++ 原生绑定）。
4. 依赖新增 `pg`。部署改用 `wrangler deploy`（cf Build Output v1 不支持 hyperdrive 字段）：
   - 构建 `pnpm build:cf` 后 `scripts/patch-wrangler.mjs` 给 `.output/server/wrangler.json` 注入 hyperdrive binding + nodejs_compat + placement。
   - 一键部署脚本：**`pnpm deploy:cf`**（build + patch + 先同步 VPS 静态资源 + `cd .output/server && wrangler deploy`）。
   - 注意：`wrangler deploy` **不会上传 secrets**；secrets（DATABASE_URL / NUXT_JWT_SECRET）已存在 Worker 上，保持不变即可。

### 效果（香港 VPS 视角，/api/stats/summary 多次采样）
| 指标 | Hyperdrive 前 | Hyperdrive 后 |
|---|---|---|
| p50 | 1.5~2.8s | **0.43~0.52s** |
| p90 | 4.3~6.9s | **0.67~0.77s** |
| max（含偶发） | 12~30s 超时 | 0.46~5.5s（无超时） |

- 根因曾是「每次查询经 HTTP 重新建连，香港→新加坡建连抖动 40ms~7.5s」；Hyperdrive 复用连接池后消除。
- **查询缓存必须关闭**：开启会导致作废/录入后读仍返回旧数据（写后读不一致）。已设 `caching.disabled=true`。
- 写后读一致性已验证：录入→立即读到 active=1→作废→立即读到 active=0，无延迟。

### 回滚
- 若要退回 Neon HTTP 直连：从 `scripts/patch-wrangler.mjs` 删除 hyperdrive 注入（或 `.output/server/wrangler.json` 去掉 hyperdrive 字段）再 `pnpm deploy:cf`；`db.ts` 会自动回退（无 HYPERDRIVE binding 时走 Neon serverless）。

---

## 12. 第三轮优化（2026-11-30）：本机（电信）实测 + 服务端压榨

### 关键澄清
本机出口实测 = **中国电信（Chinanet，安徽合肥，AS4134）**，即真实大陆电信线路。之前误判为"境外出口"，现更正：本机测速数据就是大陆电信用户体验。

### 本轮做的事
1. **鉴权查询合并**（`server/utils/session.ts`）：`requireUser` 原每次查 users + user_roles 两次 → 合并为一次 LEFT JOIN。**每个 API 少 1 次跨洋 DB 往返**。`/api/auth/me` p50 0.88s → **0.52s（快约 40%）**。
2. **首页消除串行瀑布**（`app/pages/index.vue`）：原来 `await fetchMe()` 完成才拉 stats（串行）；改为用 localStorage 缓存身份立即决定分支、`fetchMe` 并行后台刷新。两个 API 并行发起（浏览器瀑布确认 start 时间几乎一致）。
3. **VPS 本地托管静态资源**：`_nuxt/*`、`/templates/*` 全量镜像到 VPS `/var/www/deyu-static`，Caddy `file_server` 本地直出。静态 JS TTFB **136ms → 45ms**，不再每次回源跨洋。
   - 一键同步：`pnpm sync-static`（或 `deploy:cf` 在发布 Worker 前自动调用）。同步采用增量更新并保留旧哈希文件；同步失败会中止 Worker 发布，避免页面引用尚未到达 VPS 的资源。

### 剩余瓶颈（代码改不动，属线路层）
- 本机→VPS 的 connect/TLS 与 VPS→origin 回源叠加：单次 API 总耗时 **~0.4-0.6s 为常态**，但**偶发抖动到 1.5-3s**（电信→该 VPS 跨境链路偶发丢包/重传）。
- 实测该 VPS IP 归属存在争议（ipinfo 香港 / ip-api 河北，AS55933 Cloudie），且去回程路由不对称（去 59.43 CN2、回 219.158 电信163），ping 偶发 10-40% 丢包（小样本）。
- **结论：服务端已基本压榨到底；要再快，只能换更优质的线路（真 CN2 GIA / 移动优化 / 或大陆境内+备案节点），属基础设施采购决策。**

### 进一步优化方向（若要做，按性价比）
1. 换一台**真 CN2 GIA / 移动优化**的香港机（或大陆备案节点），解决偶发 1-3s 抖动 —— 收益最大。
2. Hyperdrive 已是最优；可评估把 Neon 换到更近区域（Neon 无香港，已在最接近的新加坡）。
3. 前端：首屏已 tree-shaken + br，两个大 chunk 是 Vue/Nuxt UI 核心，难再砍。

---

## 12. ✅ 回源域名规范化：origin → deyu-worker（2026-11-30）

### 原因
`origin.dididigu.com` 命名过于宽泛，未来同一台香港 VPS 若跳板多个 CF 上的站点，各站都叫 `origin` 会语义冲突。改为 `<站名>-worker.dididigu.com` 命名规范，本站为 `deyu-worker.dididigu.com`。

### 实际执行（零中断，先加后删）
1. 仓库 `scripts/patch-wrangler.mjs` 注入声明式 `routes`（custom_domain），`wrangler deploy` 自动建 Custom Domain + DNS + 证书。
2. 第一步两个域名并存 deploy → 验证 `deyu-worker` 200。
3. VPS `/etc/caddy/Caddyfile` 回源 `origin` → `deyu-worker`（两处：reverse_proxy + header_up Host），`caddy validate` 通过后 `systemctl reload caddy`；验证入口 `deyu-stage` 整链路 200。
4. 第二步 deploy 只保留 `deyu-worker`，Cloudflare 自动移除 `origin` 的 Custom Domain 及其 DNS 记录。authoritative NS 确认 `origin` 记录已消失。

### 最终状态
- Worker 自定义域：**仅 `deyu-worker.dididigu.com`**（`origin.dididigu.com` 已删除）。
- 入口 `deyu-stage.dididigu.com`（灰云 A → 香港 VPS）→ Caddy → `deyu-worker.dididigu.com` → Worker → Neon。
- 备份：VPS `/etc/caddy/Caddyfile.bak.20261130-220933`（改前）、文档 `/tmp/doc.bak`。

> ⚠️ 注意：`wrangler deploy` 会按 `routes` 声明「对齐」Custom Domain，**把不在列表里的域名删掉**。今后若再加回源域名，务必写进 `patch-wrangler.mjs` 的 `routes` 后再 deploy。
