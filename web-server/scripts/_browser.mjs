// 跨平台 Playwright 浏览器路径解析器（供各 *-verify / *-e2e-live 脚本复用）
// 换电脑后无需改代码：优先环境变量，其次 playwright-core 自带的路径查询，再退回手工扫描缓存目录。
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

/**
 * 返回可用的 Chromium 可执行文件路径；找不到时返回 undefined（让 playwright 自己按默认策略找）。
 * 可用环境变量 PW_CHROME 直接指定。
 */
export function resolveChromium() {
  // 1) 显式指定
  if (process.env.PW_CHROME) return process.env.PW_CHROME

  // 2) playwright-core 自带的注册表（跨平台、跨机器最可靠）
  try {
    const p = chromium.executablePath()
    if (p && existsSync(p)) return p
  } catch { /* 未下载时会抛错，忽略 */ }

  // 3) 手工扫描本机缓存（mac / linux / win 常见位置），取最新版本目录里的 headless_shell / chrome
  const caches = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.HOME && join(process.env.HOME, 'Library/Caches/ms-playwright'), // macOS
    process.env.HOME && join(process.env.HOME, '.cache/ms-playwright'),          // Linux
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright'), // Windows
  ].filter(Boolean)

  for (const cache of caches) {
    if (!existsSync(cache)) continue
    const dirs = readdirSync(cache).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d)).sort().reverse()
    for (const d of dirs) {
      const candidates = [
        join(cache, d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
        join(cache, d, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'),
        join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
        join(cache, d, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        join(cache, d, 'chrome-linux', 'chrome'),
        join(cache, d, 'chrome-win', 'chrome.exe'),
        join(cache, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
      ]
      for (const c of candidates) if (existsSync(c)) return c
    }
  }
  return undefined
}

/** 启动 Chromium：自动解析 exe；解析不到就让 playwright 用默认。 */
export async function launchChromium(opts = {}) {
  const executablePath = resolveChromium()
  return chromium.launch(executablePath ? { ...opts, executablePath } : opts)
}
