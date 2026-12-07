// 构建后处理：给 Nitro 生成的 .output/server/wrangler.json 注入
// nodejs_compat、Smart Placement，然后用 wrangler 从 .output/server 部署。
//
// 数据库连接方式：**不使用 Hyperdrive，改走 Neon HTTP 直连**。
// 原因：Hyperdrive→Neon 的 TCP 建连偶发失败（冷连接/Neon 计算唤醒/连接池抖动），
// 表现为 Worker 侧「每次都要真的读库的请求」偶发 500（如登录、管理接口），
// 且 self-heal。Neon HTTP 直连由 @neondatabase/serverless 通过 fetch 走 443，
// 更稳定、无需维护连接池；连接串由 Worker Secret `DATABASE_URL` 注入
// （server/utils/db.ts 在 HYPERDRIVE 缺失时会自动回退到 Neon HTTP 驱动）。
// 历史注：本脚本曾注入 hyperdrive 绑定，已移除；下方仍保留清理逻辑，避免旧产物残留绑定。
// 用法：node scripts/patch-wrangler.mjs   （再由 package.json 的 deploy:cf 调 wrangler）
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const p = join(process.cwd(), '.output', 'server', 'wrangler.json')
const d = JSON.parse(readFileSync(p, 'utf8'))
// pg 需要 nodejs_compat（cloudflare:sockets）；保留，兼容性无害
d.compatibility_flags = ['nodejs_compat']
// 明确不使用 Hyperdrive：删除任何残留绑定，强制走 Neon HTTP 直连
delete d.hyperdrive
// Smart Placement
d.placement = { mode: 'smart' }

// 自定义域（Custom Domain）：Worker 的门牌域名。
// 由 wrangler deploy 声明式创建，自动建 DNS 记录 + 证书，无需手动改 DNS。
// 命名规范：<站名>-worker.dididigu.com。香港 VPS 回源即打此域名。
d.routes = [
  { pattern: 'deyu-worker.dididigu.com', custom_domain: true },
]

writeFileSync(p, JSON.stringify(d, null, 2))
console.log('[patch-wrangler] injected nodejs_compat + placement + routes (NO hyperdrive, Neon HTTP direct) into', p)
