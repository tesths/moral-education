// 部署后自检：抓线上首页 HTML，确认它引用的所有 /_nuxt/* 资源都能 200。
//
// 背景（2026-12-14 白屏事故）：
//   Worker 先换了新 HTML（引用新 hash 的入口 /_nuxt/D1goFfPx.js），
//   但 VPS 的静态资源镜像同步失败 → Caddy 对 /_nuxt/* 返回 404 → 整页白屏。
//   这里做最后一道哨兵：任何一个引用资源不是 200，就让部署 job 失败报警。
//
// 用法：node scripts/verify-deploy-assets.mjs [baseUrl]
//   默认 baseUrl = https://deyu-stage.dididigu.com

const base = (process.argv[2] || 'https://deyu-stage.dididigu.com').replace(/\/$/, '')

async function fetchWithTimeout(url, init = {}, ms = 20000) {
  return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) })
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

async function checkOnce() {
  const res = await fetchWithTimeout(base + '/', { redirect: 'manual' })
  if (res.status !== 200) return { ok: false, why: `root HTTP ${res.status}` }
  const html = await res.text()
  const refs = [...new Set([...html.matchAll(/_nuxt\/[A-Za-z0-9_.-]+\.(?:js|css)/g)].map((m) => m[0]))]
  if (!refs.length) return { ok: false, why: '首页 HTML 没有引用任何 /_nuxt 资源，可能不是 Nuxt 页面' }
  const bad = []
  async function checkAsset(ref) {
    try {
      const r = await fetchWithTimeout(base + '/' + ref, { redirect: 'manual' })
      const type = r.headers.get('content-type')?.split(';')[0].trim() || ''
      const validType = ref.endsWith('.css') ? type === 'text/css' : /^(application|text)\/(java|ecma)script$/.test(type)
      const bytes = (await r.arrayBuffer()).byteLength
      if (r.status !== 200 || !validType || !bytes) bad.push(`${r.status} ${type} ${bytes}B ${ref}`)
    } catch (e) {
      bad.push(`ERR ${ref} ${e?.message || e}`)
    }
  }
  for (let i = 0; i < refs.length; i += 4) {
    await Promise.all(refs.slice(i, i + 4).map(checkAsset))
  }
  return bad.length ? { ok: false, why: '线上资源异常: ' + bad.join(', ') } : { ok: true, count: refs.length }
}

// 网络抖动 / 部署刚生效需要一点时间 → 最多重试 6 次。
let last
for (let attempt = 1; attempt <= 6; attempt++) {
  try {
    last = await checkOnce()
    if (last.ok) {
      console.log(`[verify-deploy-assets] OK: ${last.count} 个 /_nuxt 资源全部 200`)
      process.exit(0)
    }
  } catch (e) {
    last = { ok: false, why: e?.message || String(e) }
  }
  console.error(`[verify-deploy-assets] attempt ${attempt} 未通过: ${last.why}`)
  if (attempt < 6) await sleep(10000)
}
console.error(`[verify-deploy-assets] 自检失败: ${last?.why || 'unknown'}`)
process.exit(1)
