// 学生端 Web 真实浏览器 E2E（Playwright headless）
// 覆盖：PWA登录页(两视口)、教师被拒、学生登录、录入联动+提交、我的-撤销、自动退出、pageerror、截图
import { chromium, devices } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = process.env.PWA_BASE || 'http://127.0.0.1:3100'
const OUT = 'docs/screenshots/student-live'
mkdirSync(OUT, { recursive: true })
const EXE = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell`

const STUDENT = { account: '文明礼仪监督员1', pw: '123456' }
const TEACHER = { account: '8222088', pw: '8222088' }

const results = []
const allPageErrors = []
function rec(step, data = {}) { results.push({ step, ...data }); console.log('>>', step, JSON.stringify(data)) }

async function attachErr(page, tag) {
  page.on('pageerror', (e) => { allPageErrors.push({ tag, error: String(e) }); console.log('  PAGEERROR[' + tag + ']', String(e)) })
}

// 关闭 PWA 安装引导（iOS 底部弹窗会遮挡底部按钮）。仅当存在时点「以后再说」或 ×。
async function dismissPwa(page) {
  try {
    const close = page.locator('.pwa-install__close')
    if (await close.count()) { await close.first().click({ timeout: 2000 }).catch(() => {}) }
  } catch {}
  try {
    const later = page.getByText('以后再说')
    if (await later.count()) { await later.first().click({ timeout: 2000 }).catch(() => {}) }
  } catch {}
  // 若还在，直接移除节点避免遮挡（不影响业务逻辑，仅测试交互）
  await page.evaluate(() => document.querySelectorAll('.pwa-install').forEach((n) => n.remove())).catch(() => {})
  await page.waitForTimeout(150)
}

async function fillLogin(page, acct, pw) {
  await page.locator('[data-testid="account"]').fill(acct)
  await page.locator('[data-testid="password"]').fill(pw)
  await page.locator('[data-testid="login-btn"]').click()
}

async function runViewportLogin(browser, deviceName) {
  const ctx = await browser.newContext({ ...devices[deviceName] })
  const page = await ctx.newPage()
  await attachErr(page, 'login-' + deviceName)
  const tag = deviceName === 'iPhone 13' ? 'iphone' : 'pixel'

  await page.goto(`${BASE}/student/login?pwa=1`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2600)
  const info = await page.evaluate(() => ({
    title: document.title,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    logo: !!document.querySelector('.stu-login__logo'),
    logoIcon192: !!document.querySelector('img[src="/icons/icon-192.png"]'),
    manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') || null,
    appleTouchIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || null,
    hasPwaBanner: !!document.querySelector('.pwa-install'),
    pwaBannerText: (document.querySelector('.pwa-install')?.innerText || '').replace(/\n+/g, ' | ').slice(0, 160) || null,
    accountField: !!document.querySelector('[data-testid="account"]'),
    passwordField: !!document.querySelector('[data-testid="password"]'),
    loginBtn: !!document.querySelector('[data-testid="login-btn"]'),
  }))
  await page.screenshot({ path: `${OUT}/01-login-${tag}.png`, fullPage: true })
  // 检查 manifest 实际可达 + 图标可达
  const manifestResp = await page.evaluate(async () => {
    try {
      const r = await fetch('/manifest.webmanifest'); const j = await r.json()
      return { ok: r.ok, name: j.name, icons: (j.icons || []).length, display: j.display }
    } catch (e) { return { ok: false, err: String(e) } }
  })
  rec('login-page-' + tag, { ...info, manifestResp })
  await ctx.close()
}

async function runTeacherRejected(browser) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  await attachErr(page, 'teacher-reject')
  await page.goto(`${BASE}/student/login`, { waitUntil: 'networkidle' })
  await fillLogin(page, TEACHER.account, TEACHER.pw)
  await page.waitForTimeout(1800)
  const errText = await page.locator('[data-testid="login-error"]').innerText().catch(() => null)
  const url = page.url()
  await page.screenshot({ path: `${OUT}/02-teacher-rejected.png`, fullPage: true })
  rec('teacher-rejected', { errorText: errText, stillOnLogin: url.includes('/student/login'), url })
  await ctx.close()
}

async function runStudentFlow(browser) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  await attachErr(page, 'student-flow')
  await page.goto(`${BASE}/student/login`, { waitUntil: 'networkidle' })
  await fillLogin(page, STUDENT.account, STUDENT.pw)
  await page.waitForTimeout(2200)
  const afterUrl = page.url()
  const token = await page.evaluate(() => localStorage.getItem('deyu_token'))
  await page.screenshot({ path: `${OUT}/03-record-page.png`, fullPage: true })
  rec('student-login', { url: afterUrl, tokenPresent: !!token, onRecord: afterUrl.includes('/student') })
  if (!token) { await ctx.close(); return }

  // 确保在录入页
  if (!page.url().includes('/student/record')) {
    await page.goto(`${BASE}/student/record`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
  }

  // 年级/班级联动
  const gradeSel = page.locator('[data-testid="grade-select"]')
  await gradeSel.waitFor({ state: 'visible' })
  await dismissPwa(page)
  const grades = await gradeSel.locator('option').evaluateAll((els) => els.map((o) => ({ v: o.value, t: o.textContent })).filter((o) => o.v))
  const classSel = page.locator('[data-testid="class-select"]')
  // 当前班级
  const classBefore = await classSel.locator('option').evaluateAll((els) => els.map((o) => o.value).filter(Boolean))
  // 切换到第二个年级（若有），验证班级列表变化
  let linkage = { note: '只有一个年级，无法验证跨年级联动' }
  if (grades.length >= 2) {
    const g0 = grades[0].v, g1 = grades[1].v
    await gradeSel.selectOption(g0)
    await page.waitForTimeout(500)
    const c0 = await classSel.locator('option').evaluateAll((els) => els.map((o) => o.value).filter(Boolean))
    await gradeSel.selectOption(g1)
    await page.waitForTimeout(500)
    const c1 = await classSel.locator('option').evaluateAll((els) => els.map((o) => o.value).filter(Boolean))
    linkage = { gradeCount: grades.length, g0Classes: c0, g1Classes: c1, classListChanged: JSON.stringify(c0) !== JSON.stringify(c1) }
  } else {
    linkage = { gradeCount: grades.length, grades: grades.map(g => g.t) }
  }
  const classAfter = await classSel.locator('option').evaluateAll((els) => els.map((o) => o.value).filter(Boolean))
  rec('grade-class-linkage', { ...linkage, classOptionsPresent: classAfter.length, classBefore })

  // 选项目：先选类型扣分（默认），选规则
  const ruleSel = page.locator('[data-testid="rule-select"]').first()
  await ruleSel.waitFor({ state: 'visible' })
  const rules = await ruleSel.locator('option').evaluateAll((els) => els.map((o) => ({ v: o.value, t: o.textContent })).filter((o) => o.v))
  if (rules.length === 0) {
    rec('rule-select', { error: '无扣分规则模板可选项' })
  } else {
    await ruleSel.selectOption(rules[0].v)
    await page.waitForTimeout(400)
    // 选分值档 score-0-*
    const scoreBtns = page.locator('[data-testid^="score-0-"]')
    const scoreCount = await scoreBtns.count()
    if (scoreCount > 0) await scoreBtns.first().click()
    await page.waitForTimeout(200)
    // 填理由
    const reasonInput = page.locator('.rec-entry input.rec-input').first()
    await reasonInput.fill('E2E真实浏览器测试-扣分理由')
    await page.waitForTimeout(200)
    const sumText = await page.locator('.rec-foot__sum').innerText().catch(() => null)
    await page.screenshot({ path: `${OUT}/04-record-filled.png`, fullPage: true })
    rec('record-filled', { rulesCount: rules.length, firstRule: rules[0].t, scoreLevels: scoreCount, sumText })

    // 提交（先关闭可能再次弹出的 PWA 引导，避免遮挡底部提交按钮）
    await dismissPwa(page)
    await page.locator('[data-testid="submit-btn"]').click({ timeout: 8000 })
    await page.waitForTimeout(2200)
    const toast = await page.locator('.rec-toast').innerText().catch(() => null)
    const toastOk = await page.locator('.rec-toast.is-ok').count().catch(() => 0)
    await page.screenshot({ path: `${OUT}/05-record-submitted.png`, fullPage: true })
    rec('record-submit', { toast, toastOk: toastOk > 0 })
  }

  // 我的页 + 撤销
  await page.goto(`${BASE}/student/mine`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1800)
  const rowCount = await page.locator('.mine-row').count().catch(() => 0)
  const mineEmpty = await page.locator('.mine-empty').count().catch(() => 0)
  await page.screenshot({ path: `${OUT}/06-mine.png`, fullPage: true })
  rec('mine-list', { rowCount, emptyState: mineEmpty > 0 })
  // 找一条未作废记录的可撤销按钮
  await dismissPwa(page)
  const voidBtns = page.locator('[data-testid^="void-"]')
  const voidCount = await voidBtns.count()
  if (voidCount > 0) {
    const firstVoidTestId = await voidBtns.first().getAttribute('data-testid')
    await voidBtns.first().click()
    await page.waitForTimeout(1800)
    const afterUrl = page.url()
    // 验证：作废标记出现 or 该按钮消失
    const stillHasBtn = await page.locator(`[data-testid="${firstVoidTestId}"]`).count()
    const voidBadge = await page.locator('.mine-row__void').count().catch(() => 0)
    const confirmModal = await page.locator('.confirm, [data-testid*="confirm"], .dialog').count().catch(() => 0)
    await page.screenshot({ path: `${OUT}/07-mine-voided.png`, fullPage: true })
    rec('mine-void', { voidBtnTestId: firstVoidTestId, stillHasBtn, voidBadgeCount: voidBadge, confirmModal, url: afterUrl })
  } else {
    rec('mine-void', { error: '无可撤销记录（void 按钮不存在）', rowCount, emptyState: mineEmpty > 0 })
  }

  await ctx.close()
}

async function runIdleLogout(browser) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  await attachErr(page, 'idle-logout')
  // 已登录后，用 ?idleSec=3 进入录入页验证自动退出（真实黑盒触发）
  await page.goto(`${BASE}/student/login`, { waitUntil: 'networkidle' })
  await fillLogin(page, STUDENT.account, STUDENT.pw)
  await page.waitForTimeout(2000)
  const tokenAfterLogin = await page.evaluate(() => localStorage.getItem('deyu_token'))
  rec('idle-base', { tokenPresent: !!tokenAfterLogin })

  // 用 3 秒空闲窗口访问学生端页面，等待超时
  await page.goto(`${BASE}/student/record?idleSec=3`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const onRecord = page.url().includes('/student/record')
  const tokenBeforeIdle = await page.evaluate(() => localStorage.getItem('deyu_token'))
  // 不产生任何活动，等待 idle 触发（3s 窗口 + tick 1s + 余量）
  let loggedOutUrl = null
  try {
    await page.waitForURL((u) => u.toString().includes('/student/login'), { timeout: 12000 })
    loggedOutUrl = page.url()
  } catch (e) {
    loggedOutUrl = page.url()
  }
  await page.waitForTimeout(800)
  const tokenAfterIdle = await page.evaluate(() => localStorage.getItem('deyu_token'))
  await page.screenshot({ path: `${OUT}/08-idle-logout.png`, fullPage: true })
  rec('idle-logout', {
    wasOnRecord: onRecord,
    tokenBeforeIdle: !!tokenBeforeIdle,
    redirectedToLogin: (loggedOutUrl || '').includes('/student/login'),
    finalUrl: loggedOutUrl,
    tokenAfterIdle: !!tokenAfterIdle,
    passed: (loggedOutUrl || '').includes('/student/login') && !tokenAfterIdle,
  })
  await ctx.close()
}

async function runDesktopScreenshots(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await attachErr(page, 'desktop')
  await page.goto(`${BASE}/student/login`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  await page.screenshot({ path: `${OUT}/09-desktop-login.png`, fullPage: true })
  await fillLogin(page, STUDENT.account, STUDENT.pw)
  await page.waitForTimeout(2200)
  await dismissPwa(page)
  await page.screenshot({ path: `${OUT}/10-desktop-record.png`, fullPage: true })
  rec('desktop', { url: page.url() })
  await ctx.close()
}

async function run() {
  const browser = await chromium.launch({ executablePath: EXE })
  try {
    await runViewportLogin(browser, 'iPhone 13')
    await runViewportLogin(browser, 'Pixel 5')
    await runTeacherRejected(browser)
    await runStudentFlow(browser)
    await runIdleLogout(browser)
    await runDesktopScreenshots(browser)
  } finally {
    await browser.close()
  }
  const out = { base: BASE, generatedAt: new Date().toISOString(), results, pageErrors: allPageErrors }
  writeFileSync('docs/screenshots/student-live/result.json', JSON.stringify(out, null, 2))
  console.log('\n===== DONE =====')
  console.log('pageErrors:', allPageErrors.length)
}

run().catch((e) => { console.error('FATAL', e); process.exit(1) })
