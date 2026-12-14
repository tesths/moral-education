// 从受保护的首页冷启动，只有客户端成功执行才会进入登录页。
import { readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { launchChromium } from './_browser.mjs'

const [, , baseUrl, manifest] = process.argv
const expected = manifest && JSON.parse(await readFile(manifest, 'utf8')).id
if (manifest && !expected) throw new Error('构建清单缺少 id')

const browser = await launchChromium({ channel: 'chrome' })
try {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const page = await browser.newPage()
    page.on('pageerror', error => console.error(error.message))
    page.on('requestfailed', request => console.error(request.url(), request.failure()?.errorText))
    try {
      const response = await page.goto(baseUrl, { waitUntil: 'commit' })
      if (response.status() !== 200) throw new Error(`首页 HTTP ${response.status()}`)
      const html = await response.text()
      const build = html.match(/\bbuildId["']?\s*:\s*["']([^"']+)/)?.[1]
      if (expected && build !== expected) throw new Error(`线上构建 ${build}，预期 ${expected}`)
      await page.waitForURL(new URL('/login', baseUrl).href, { waitUntil: 'domcontentloaded' })
      await page.getByTestId('login-btn').waitFor({ state: 'visible' })
      console.log(`[verify-boot] ${build} 首页启动成功，登录按钮可见`)
      break
    } catch (error) {
      if (attempt === 3) throw error
      console.error(`[verify-boot] 第 ${attempt} 次检查失败`, error.message)
      await sleep(5000)
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
