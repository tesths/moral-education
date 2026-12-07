// 构建后处理：给 Nitro 生成的 .output/server/wrangler.json 注入
// Hyperdrive 绑定、nodejs_compat、Smart Placement，然后用 wrangler 从 .output/server 部署。
// 这样避免 cf Build Output v1 不支持 hyperdrive 的问题。
// 用法：node scripts/patch-wrangler.mjs   （再由 package.json 的 deploy:cf 调 wrangler）
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const p = join(process.cwd(), '.output', 'server', 'wrangler.json')
const d = JSON.parse(readFileSync(p, 'utf8'))
// pg 需要 nodejs_compat（cloudflare:sockets）
d.compatibility_flags = ['nodejs_compat']
// Hyperdrive 绑定（配置 id 见 Cloudflare Hyperdrive）
d.hyperdrive = [{ binding: 'HYPERDRIVE', id: '4e3de18641914905b7c58069e2ead5df' }]
// Smart Placement
d.placement = { mode: 'smart' }

// 自定义域（Custom Domain）：Worker 的门牌域名。
// 由 wrangler deploy 声明式创建，自动建 DNS 记录 + 证书，无需手动改 DNS。
// 命名规范：<站名>-worker.dididigu.com。香港 VPS 回源即打此域名。
d.routes = [
  { pattern: 'deyu-worker.dididigu.com', custom_domain: true },
]

writeFileSync(p, JSON.stringify(d, null, 2))
console.log('[patch-wrangler] injected hyperdrive + nodejs_compat + placement + routes into', p)
