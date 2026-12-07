# 香港 VPS 跳板加速方案（通用可复用版）

> 适用场景：站点部署在 Cloudflare（Workers/Pages），但**中国大陆访问 CF 路由烂、慢且抖**。
> 做法：大陆用户访问一个**解析到香港 VPS** 的入口域名，由 VPS 上的 Caddy 终结 TLS、缓存静态资源、并把动态请求反代回 CF 上的 Worker。
> 本文是 2026-11-30「德育管理」项目实战沉淀的可复用模板，把踩过的坑都标了出来。

---

## 0. 为什么这样能加速（先理解再动手）

关键认知：**加速的不是"绕过 CF"，而是把"大陆用户的最后一跳"钉在香港优质线路上。**

```
❌ 直连 CF：大陆用户 → CF 任意入口（常被调度到欧洲，如 AMS）→ Worker → DB    → 慢、抖、偶发超时
✅ 经 VPS ：大陆用户 → 香港 VPS（CN2 GIA，~50ms）→ 香港本地 CF 入口(HKG) → Worker → DB → 快且稳
```

证据（实测响应头即可判断走哪条）：
- 直连 CF：`cf-ray: ...-AMS`（被甩到阿姆斯特丹）。
- 经 VPS：`via: 2.0 Caddy`（确认经过 VPS）+ `cf-ray: ...-HKG` + `cf-placement: local-HKG`（回源走香港本地）。

实测收益（德育项目，交替采样 25/20/12 轮）：登录页约 **4.6×**、DB 统计接口约 **4.1×**、静态资源约 **2.7×** 更快；且直连 CF 出现 19s 最差和 25s 超时，VPS 最差 4.8s、0 失败。

> VPS 改不了 DB 本身的耗时（DB 在新加坡）。它优化的是"入口 → 源站"这段链路。DB 层抖动另用 Hyperdrive/连接池解决。

---

## 1. 架构与域名角色（务必分清两个域名）

以本项目为例：

| 域名 | DNS 指向 | 背后是谁 | 作用 |
|---|---|---|---|
| `deyu-stage.dididigu.com` | **香港 VPS IP**（灰云 DNS-only） | VPS 上的 Caddy → 反代回源 | **用户入口**（给大陆用户，走 VPS 加速） |
| `deyu-worker.dididigu.com` | **CF anycast IP**（橙云 proxied） | 你的 Worker（Custom Domain） | **回源目标**（VPS 打这个域名） |

### 为什么必须有「回源域名」这个第二域名？

1. **CF 铁律：Worker fetch 自己的 hostname 会 522。** VPS 回源不能直接打入口域名。
2. **`*.workers.dev` 在国内不可用**（实测 25s 超时 HTTP 000），不能做回源。
3. 所以要给 Worker 再挂一个**不同的、橙云、走 CF 任播的子域名**做回源，VPS 打它，从香港本地 CF 入口进，稳定。

### 命名规范（多站复用关键）

**`<站名>-worker.dididigu.com`**，例如 `deyu-worker`、`shop-worker`、`blog-worker`。
不要用 `origin` 这种泛名——一台 VPS 跳多个站时，`origin` 会语义冲突。

---

## 2. 前置条件

- [ ] 一台香港 VPS（Ubuntu 20.04+/Debian）：**有公网 IPv4**，80/443 未被占，线路越好效果越明显（CN2 GIA / 移动优化最佳）。
- [ ] 域名托管在 Cloudflare（本文以 `dididigu.com` 为例，NS 为 CF）。
- [ ] 本地装好 `wrangler`（`npx wrangler --version`）并已 `wrangler login`。
- [ ] 能 SSH 到 VPS（密钥登录）。

---

## 3. 标准执行流程（**先加后删，零中断**）

> 顺序很重要：**先把新入口链路全部验证通，最后才切换入口 DNS / 删除旧域名**。这样出问题随时能退。

### Step A. 给 Worker 加「回源域名」（声明式，推荐）

在项目的部署脚本里用 `routes` + `custom_domain: true` 声明，`wrangler deploy` 会自动创建 Custom Domain + DNS + 证书（**不要手动去 DNS 面板加记录**）。

以 `scripts/patch-wrangler.mjs` 为例（在生成 `.output/server/wrangler.json` 后注入）：

```js
// 回源域名（Custom Domain）。命名规范 <站名>-worker.dididigu.com
d.routes = [
  { pattern: 'deyu-worker.dididigu.com', custom_domain: true },
]
```

然后部署：`pnpm deploy:cf`（= build + patch + `wrangler deploy`）。

验证：
```bash
dig @1.1.1.1 +short deyu-worker.dididigu.com A      # 应返回两个 CF anycast IP
curl -sI https://deyu-worker.dididigu.com/login | grep -iE "x-powered-by|cf-ray"
# 期望：200 + x-powered-by: Nuxt（或你的框架标识）
```

> ⚠️ **坑**：`wrangler deploy` 会按 `routes` 声明**对齐** Custom Domain——**列表里没有的域名会被删掉**。就是要这样删旧域名（见 Step D），但要清楚后果。

> ⚠️ **坑**：Custom Domain 创建后，本地递归 DNS 可能有 negative cache 让 `dig` 显示空，但 `@1.1.1.1`/权威 NS 已有。别被本地缓存误导。

### Step B. 把入口域名的 DNS 指向 VPS（灰云 DNS-only）

在 Cloudflare → 你的域名 → DNS → Records：
- 类型 `A`，名称 `deyu-stage`，内容 = **VPS 公网 IPv4**，**代理状态 = 仅 DNS（灰云）** ← 必须灰云，否则又走回 CF 边缘。
- 注意：若该入口域名原本是 Worker 的 Custom Domain，要先在 Worker 的 Domains & Routes 里移除它（或从 `routes` 声明里删掉再 deploy），否则冲突。

验证：`dig +short deyu-stage.dididigu.com A` 应返回**你的 VPS IP**。

### Step C. VPS 装 Caddy + 配反代

**C.1 安装 Caddy（官方源）：**
```bash
sudo apt update && sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
sudo ufw allow 22,80,443/tcp && sudo ufw enable
```

**C.2 Caddyfile（`/etc/caddy/Caddyfile`）——生产模板：**
```caddyfile
{
	email admin@yourdomain.com
}

deyu-stage.dididigu.com {
	log {
		output file /var/log/caddy/access.log { roll_size 10MiB  roll_keep 3 }
		format json
	}
	encode zstd gzip

	# 静态资源：VPS 本地磁盘镜像，命中即秒回，不回源跨洋（见 Step E）
	@static path /_nuxt/* /templates/*
	handle @static {
		root * /var/www/deyu-static
		header Cache-Control "public, max-age=31536000, immutable"
		file_server
	}

	# 动态请求：反代回 Worker 的回源域名
	handle {
		reverse_proxy https://deyu-worker.dididigu.com {
			header_up Host deyu-worker.dididigu.com
			header_up X-Forwarded-Proto https
		}
	}
}
```

> 若暂时不做静态本地镜像，把 `@static` 那段删掉，全部交给下面的 `handle` 反代即可（会稍慢但更简单）。

**C.3 校验并启动：**
```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy   # 或 restart
sudo systemctl enable caddy
sudo systemctl is-active caddy   # active
```

验证整链路：`curl -sI https://deyu-stage.dididigu.com/login | grep -iE "via|cf-ray"` → 应有 `via: 2.0 Caddy`。

### Step D. 确认稳定后，删除旧回源域名（可选）

若之前有旧回源名（如 `origin`），确认新链路跑了几天稳定后，从 `routes` 声明里删掉旧域名再 deploy，CF 会自动删其 Custom Domain 和 DNS 记录。

```js
d.routes = [{ pattern: 'deyu-worker.dididigu.com', custom_domain: true }]  // 只留新的
```

验证旧域名已失效：`dig @john.ns.cloudflare.com origin.dididigu.com A +short` → 空。

### Step E. （可选，强烈推荐）静态资源本地镜像

Nuxt/Vite 的 `/_nuxt/*` 是首屏大头。把这些带哈希的静态文件镜像到 VPS，让 Caddy 直接出盘，完全不回源：

`scripts/sync-static.sh`（构建后 `pnpm sync-static` 调用）：
```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
VPS="${VPS:-root@<VPS_IP>}"
DEST="/var/www/deyu-static"
tar -czf /tmp/nuxt-static.tgz -C .output/public _nuxt templates
scp -o BatchMode=yes -o ConnectTimeout=20 /tmp/nuxt-static.tgz "$VPS:/tmp/nuxt-static.tgz"
ssh -o BatchMode=yes "$VPS" "rm -rf $DEST/* && mkdir -p $DEST && tar -xzf /tmp/nuxt-static.tgz -C $DEST && du -sh $DEST"
```

> 部署流程串起来：`pnpm build:cf && wrangler deploy ... && bash scripts/sync-static.sh`（本项目的 `deploy:cf` 就是这么串的）。

---

## 4. 验证清单（部署后逐条过）

```bash
# 1. 回源域名通（VPS 角度/本机都可）
curl -sI https://deyu-worker.dididigu.com/login | head -5         # 200 + 框架标识

# 2. 入口直达 VPS（不是 CF 边缘代理）
curl -sI https://deyu-stage.dididigu.com/login | grep -iE "^(HTTP|via|cf-ray)"
#   → 有 via: 2.0 Caddy；cf-ray 落在 HKG 类；server: cloudflare（回源段仍是 CF，正常）

# 3. DNS 灰云确认
dig +short deyu-stage.dididigu.com A      # = VPS IP

# 4. 功能回归：登录 + 读数据库接口 + 写接口
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" -X POST https://deyu-stage.dididigu.com/api/auth/login \
  -H 'content-type: application/json' -d '{"account":"<账号>","password":"<密码>"}'

# 5. VPS 日志确认请求落在 VPS
ssh root@<VPS_IP> 'tail -5 /var/log/caddy/access.log'
```

---

## 5. 性能对比测试方法（判断到底快没快）

**必须交替采样**（同一时刻两条路径轮流请求），排除时段波动：

```bash
URL_VPS="https://deyu-stage.dididigu.com/login"
URL_CF="https://deyu-worker.dididigu.com/login"   # 直连 CF 的对照
for i in $(seq 1 25); do
  curl -s -o /dev/null -m 25 -w "VPS %{time_starttransfer} %{time_total}\n" "$URL_VPS"
  curl -s -o /dev/null -m 25 -w "CF  %{time_starttransfer} %{time_total}\n" "$URL_CF"
done
```
分别算 p50 / p90 / 均值 / 最差、以及失败率。判断标准：**中位数和 P90 同步下降、失败率下降**才算真加速（个别轮次反转是网络抖动，正常）。

---

## 6. 多站点共用一台 VPS（关键需求）

一台 VPS 的 Caddy 可以同时跳几十个站，只需在 Caddyfile 里并列多个 `server` 块：

```caddyfile
deyu-stage.dididigu.com {
    handle { reverse_proxy https://deyu-worker.dididigu.com { header_up Host deyu-worker.dididigu.com } }
}

shop-stage.dididigu.com {
    handle { reverse_proxy https://shop-worker.dididigu.com { header_up Host shop-worker.dididigu.com } }
}

# 反代到非 CF 的普通源站也行：
api-stage.dididigu.com {
    handle { reverse_proxy https://api.example.com { header_up Host api.example.com } }
}
```

每个站独立：入口域名（灰云 A→VPS）+ 回源域名（橙云 Custom Domain 或任意 https 源站）。证书 Caddy 全自动签/续。

**约束（务必评估）：**
- **带宽**：小 VPS（如 1C1G/918M）共享带宽，多站大流量会互相拖累。
- **单点故障**：VPS 挂了所有跳板站一起挂 → 保留各站回源域名可独立访问作应急。
- **安全面**：入口全在 VPS，CF 不再帮挡 DDoS → ufw + fail2ban + 对 `/api` 限速。
- **不适合**：大文件下载、视频流、长连接、游戏加速（带宽扛不住）。

---

## 7. 回滚方案（5 分钟可退）

任一站出问题：
1. CF → DNS：删除该入口域名的灰云 A 记录。
2. 把入口域名**重新加回 Worker 自定义域**（写回 `routes` 再 deploy，或在控制台 Add Custom Domain）。
   - 此时代码回到"入口直连 CF"状态（验证：响应头出现 `cf-ray`，无 `via: Caddy`）。
3. VPS 侧 Caddyfile 改前记得备份：`cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak.$(date +%F-%H%M%S)`。

---

## 8. 常见坑汇总（血泪版）

| 坑 | 现象 | 解决 |
|---|---|---|
| workers.dev 做回源 | 国内 25s 超时 / HTTP 000 | 改用橙云 Custom Domain 子域回源 |
| Worker fetch 自己 hostname | 522 | 回源必须用**不同于入口**的域名 |
| 入口域名是橙云 | 又走 CF 边缘，没加速 | 入口必须是**灰云 DNS-only** 直指 VPS IP |
| 忘记 `header_up Host` | 回源 404 / 证书错 / 打不到 Worker | `reverse_proxy` 里加 `header_up Host <回源域名>` |
| `wrangler deploy` 删域名 | 不在 `routes` 里的自定义域被删 | 要保留的域名必须写进 `routes` |
| Custom Domain 刚建 DNS 查不到 | `dig` 本地空 | 查 `@1.1.1.1` 或权威 NS；等几十秒 |
| DB 接口仍慢 | 入口快了但 API 慢 | 这是 DB 往返，用 Hyperdrive/连接池优化，别怪 VPS |
| 静态没缓存 | 首屏仍慢 | 做 Step E 本地镜像 / 或靠 CF 边缘缓存 |

---

## 9. 一页速查（新项目照抄）

1. VPS：装 Caddy，`ufw allow 22,80,443`。
2. Worker：`patch-wrangler.mjs` 加 `routes:[{pattern:'<站>-worker.dom',custom_domain:true}]` → deploy。
3. CF DNS：入口 `<站>-stage.dom` 加**灰云 A → VPS IP**。
4. VPS Caddyfile：入口域名 → `reverse_proxy https://<站>-worker.dom { header_up Host ... }` → `caddy validate` → reload。
5. （可选）`sync-static.sh` 镜像静态资源。
6. 验证：`via: Caddy` + `cf-ray HKG` + 登录/API 200。
7. 交替采样对比 VPS vs 直连 CF，确认 p50/p90/失败率改善。

---
*本文由「德育管理」项目 2026-11-30 实战沉淀。*
