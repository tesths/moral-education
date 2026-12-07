import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative, extname } from 'node:path'

const root = process.cwd()
const outRoot = join(root, '.cloudflare', 'output', 'v1')
const workerDir = join(outRoot, 'workers', 'default')
const bundleDir = join(workerDir, 'bundle')
const assetsDir = join(workerDir, 'assets')

await rm(outRoot, { recursive: true, force: true })
await mkdir(bundleDir, { recursive: true })

// 1. 复制 Nitro Worker bundle
await cp(join(root, '.output', 'server'), bundleDir, { recursive: true })

// 2. 生成模块清单（cf Build Output manifest）
const modules = {}
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) { await walk(full); continue }
    const rel = relative(bundleDir, full).split('\\').join('/')
    const ext = extname(entry.name).toLowerCase()
    let type = 'text'
    if (ext === '.mjs' || ext === '.js') type = 'esm'
    else if (ext === '.cjs') type = 'cjs'
    else if (ext === '.json') type = 'json'
    else if (ext === '.wasm') type = 'wasm'
    else if (ext === '.map') type = 'sourcemap'
    modules[rel] = { type }
  }
}
await walk(bundleDir)

// 3. 复制静态资源
await mkdir(assetsDir, { recursive: true })
await cp(join(root, '.output', 'public'), assetsDir, { recursive: true })

// 4. 写根配置
await writeFile(join(outRoot, 'config.json'), JSON.stringify({
  producer: { name: 'deyu-build-adapter', version: '1.0.0' },
  buildContext: { isPreview: false },
}))

// 5. 写 Worker 配置
await writeFile(join(workerDir, 'worker.config.json'), JSON.stringify({
  name: 'deyu-management',
  compatibilityDate: '2026-10-26',
  // pg 驱动需要 nodejs_compat（Hyperdrive 走原生 TCP 连接池）
  compatibilityFlags: ['nodejs_compat'],
  // 自定义域：deyu-worker 是香港 VPS 回源入口（橙云，走 CF 任播，稳定可达）。
  // deyu-stage 已改由 VPS 承载（灰云 A 记录指 VPS），不再作为 Worker 自定义域，避免冲突。
  // 注：当前实际部署走 pnpm deploy:cf（patch-wrangler.mjs 的 routes），本脚本为旧 cf CLI 路径保留。
  domains: ['deyu-worker.dididigu.com'],
  workersDev: true,
  observability: { enabled: true },
  // Smart Placement：让 Worker 跑到离 Neon(新加坡) 最近的数据中心执行。
  placement: { mode: 'smart' },
  // Hyperdrive：连接池靠近 Neon，复用完好的连接，消除「每次查询重新建连」的跨国抖动。
  hyperdrive: [
    { binding: 'HYPERDRIVE', id: '4e3de18641914905b7c58069e2ead5df' },
  ],
  manifest: {
    type: 'complete',
    mainModule: 'index.mjs',
    modules,
  },
}))

console.log(`Build Output written: ${outRoot} (${Object.keys(modules).length} modules)`)
