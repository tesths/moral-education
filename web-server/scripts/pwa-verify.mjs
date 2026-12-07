// PWA 视口 + 安装引导验证（Playwright headless）
// 用法: node scripts/pwa-verify.mjs
import { chromium, devices } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.PWA_BASE || 'http://localhost:3000'
const OUT = 'docs/pwa-screenshots'
mkdirSync(OUT, { recursive: true })

const results = []
function log(...a) { console.log(...a) }

async function login(page, account) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.fill('[data-testid="account"]', account)
  const inputs = page.locator('form input')
  await inputs.nth(1).fill(account)
  await page.click('[data-testid="login-btn"]')
  await page.waitForTimeout(1800)
}

async function run() {
  const exe = process.env.PW_CHROME || `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell`
  const browser = await chromium.launch({ executablePath: exe })

  // ---------- iPhone (Safari) ----------
  {
    const iphone = devices['iPhone 13']
    const ctx = await browser.newContext({ ...iphone, userAgent: iphone.userAgent })
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push(String(e)))

    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
    // PWA 元数据检查
    const meta = await page.evaluate(async () => {
      const out = {}
      out.manifest = document.querySelector('link[rel="manifest"]')?.href
      out.appleCapable = document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content
      out.appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content
      out.theme = document.querySelector('meta[name="theme-color"]')?.content
      out.appleIcon = document.querySelector('link[rel="apple-touch-icon"]')?.href
      const m = await fetch('/manifest.webmanifest').then(r => r.json())
      out.display = m.display; out.icons = m.icons.length; out.start = m.start_url
      await new Promise(r => setTimeout(r, 2200))
      const banner = document.querySelector('.pwa-install')
      out.banner = !!banner
      out.bannerText = banner ? banner.innerText.replace(/\n+/g, ' | ') : null
      return out
    })
    log('[iPhone] meta:', JSON.stringify(meta, null, 2))
    await page.screenshot({ path: `${OUT}/01-iphone-login-install.png`, fullPage: false })
    results.push({ device: 'iPhone-13', ...meta, errors: errs })

    // 登录后
    try {
      await login(page, '8193876')
      await page.screenshot({ path: `${OUT}/02-iphone-after-login.png` })
      const url = page.url()
      log('[iPhone] after login url:', url)
      results.push({ device: 'iPhone-13-after-login', url })

      // 依次截图各教师页（年级主任：工作台 / 整年级加减分 / 记录查询 / 周月统计）
      const pages = [
        ['/', 'workbench'],
        ['/grade-record', 'grade-record'],
        ['/records', 'records'],
        ['/stats', 'stats'],
      ]
      for (const [path, name] of pages) {
        await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' }).catch(() => {})
        await page.waitForTimeout(1800)
        await page.screenshot({ path: `${OUT}/iphone-${name}.png` })
        const title = await page.evaluate(() => document.title)
        log(`[iPhone] ${name} (${path}) title="${title}"`)
      }
      results.push({ device: 'iPhone-13-pages', pages: pages.map(p => p[1]) })
    } catch (e) { log('[iPhone] login err', e.message) }
    await ctx.close()
  }

  // ---------- Android (Chrome) ----------
  {
    const pixel = devices['Pixel 5']
    const ctx = await browser.newContext({ ...pixel, userAgent: pixel.userAgent })
    const page = await ctx.newPage()
    // 模拟 beforeinstallprompt：注入一个可被触发的事件
    await page.addInitScript(() => {
      window.__bipFired = false
      // 真实环境由浏览器触发，这里伪造事件并通过 preventDefault 缓存对象行为
      const fakeEvent = {
        preventDefault() {},
        prompt: async () => { window.__promptCalled = true },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      }
      // 在 DOMContentLoaded 后派发（此时 app 已注册监听）
      window.addEventListener('load', () => {
        setTimeout(() => {
          window.__bipFired = true
          window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), fakeEvent))
        }, 300)
      })
    })
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(2500)
    const android = await page.evaluate(() => {
      const b = document.querySelector('.pwa-install')
      const installBtn = [...document.querySelectorAll('button')].find(x => x.innerText.includes('立即安装'))
      return {
        banner: !!b,
        bannerText: b ? b.innerText.replace(/\n+/g, ' | ') : null,
        hasInstallBtn: !!installBtn,
        bipFired: window.__bipFired,
      }
    })
    log('[Android] ', JSON.stringify(android))
    await page.screenshot({ path: `${OUT}/03-android-login-install.png` })
    results.push({ device: 'Pixel-5', ...android })
    await ctx.close()
  }

  // ---------- Service worker + offline fallback ----------
  {
    const ctx = await browser.newContext({ ...devices['Pixel 5'] })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(2000)
    const sw = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const keys = await caches.keys()
      return { active: reg?.active ? 'active' : 'none', scope: reg?.scope, caches: keys }
    })
    log('[SW]', JSON.stringify(sw))
    results.push({ sw })
    // 离线导航回退
    await page.context().setOffline(true)
    const resp = await page.goto(`${BASE}/some-unknown-route`, { waitUntil: 'domcontentloaded' }).catch(e => String(e))
    const offlineText = await page.evaluate(() => document.body.innerText.slice(0, 80)).catch(() => '')
    log('[offline] text:', offlineText)
    results.push({ offline: offlineText })
    await page.context().setOffline(false)
    await ctx.close()
  }

  await browser.close()
  console.log('\n===== SUMMARY =====')
  console.log(JSON.stringify(results, null, 2))
}

run().catch((e) => { console.error(e); process.exit(1) })
