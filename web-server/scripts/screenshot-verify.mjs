// 截图验收脚本：启动带演示数据的服务，用真实 Chrome 逐页截图验证「年级主任加减分落到正副班 + 工作台/记录/统计」的展示，
// 并通过浏览器真实交互走一遍「正副班加减分提交 + 撤销」链路。
// 运行：cd web-server && pnpm build && node scripts/screenshot-verify.mjs
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(root, 'screenshots-verify')
await mkdir(outDir, { recursive: true })

const temp = await mkdtemp(join(tmpdir(), 'deyu-shot-'))
const env = { ...process.env, DEYU_DB: join(temp, 'demo.db'), HOST: '127.0.0.1', PORT: '0' }
delete env.DATABASE_URL
delete env.NUXT_DATABASE_URL
delete env.NITRO_PORT
delete env.NITRO_HOST
delete env.NITRO_UNIX_SOCKET

const server = spawn(process.execPath, ['.output/server/index.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] })
once(server, 'exit')

function appUrl() {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Node 构建启动超时')), 20_000)
    let output = ''
    server.stdout.on('data', (chunk) => {
      output = (output + chunk).slice(-2048)
      const m = output.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/)
      if (m) { clearTimeout(timer); resolve(m[0]) }
    })
    server.once('exit', (code) => { clearTimeout(timer); reject(new Error(`服务退出 (${code})，请先 pnpm build`)) })
  })
}

// —— 直接走 HTTP API 准备数据 ——
async function jlogin(base, account, password) {
  const r = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ account, password }),
  })
  if (!r.ok) throw new Error(`login ${account} ${r.status}`)
  return (await r.json()).token
}
const auth = (t) => ({ authorization: `Bearer ${t}`, 'content-type': 'application/json' })
async function api(base, token, method, path, body) {
  const r = await fetch(`${base}${path}`, { method, headers: auth(token), body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text}`)
  return text ? JSON.parse(text) : null
}

async function prepareData(base) {
  const adminT = await jlogin(base, 'admin', 'admin123')
  const grades = await api(base, adminT, 'GET', '/api/admin/grades')
  const g1 = grades.find((g) => g.name === '一年级') || grades[0]
  const classes = await api(base, adminT, 'GET', '/api/admin/classes')
  const g1Classes = classes.filter((c) => c.grade_id === g1.id).sort((a, b) => a.id - b.id)

  const teachers = {} // classId -> { head, dep, className }
  let seq = 0
  for (const c of g1Classes.slice(0, 3)) {
    seq++
    const head = await api(base, adminT, 'POST', '/api/admin/users', {
      account: `shot_h${seq}`, name: `正班老师${seq}`, password: 'pw123', role: 'head_teacher', class_id: c.id,
    })
    const dep = await api(base, adminT, 'POST', '/api/admin/users', {
      account: `shot_d${seq}`, name: `副班老师${seq}`, password: 'pw123', role: 'deputy_head_teacher', class_id: c.id,
    })
    await api(base, adminT, 'PUT', `/api/admin/classes/${c.id}`, {
      name: c.name, grade_id: g1.id, head_teacher_user_id: head.id, deputy_head_teacher_user_id: dep.id,
    })
    teachers[c.id] = { head, dep, className: c.name }
  }

  const gdT = await jlogin(base, 'g1', '123456')
  await api(base, gdT, 'POST', '/api/records', { class_id: g1Classes[0].id, type: 'subtract', score: 2, reason: '卫生检查扣2分' })
  await api(base, gdT, 'POST', '/api/records', { class_id: g1Classes[1].id, type: 'add', score: 1, reason: '课间表扬加分' })
  await api(base, gdT, 'POST', '/api/records', { class_id: g1Classes[2].id, type: 'subtract', score: 1, reason: '仪容仪表扣分' })
  const t0 = teachers[g1Classes[0].id]
  await api(base, gdT, 'POST', '/api/records/teacher', { class_id: g1Classes[0].id, target_teacher_user_id: t0.head.id, type: 'add', score: 2, reason: '班级管理突出' })
  await api(base, gdT, 'POST', '/api/records/teacher', { class_id: g1Classes[0].id, target_teacher_user_id: t0.dep.id, type: 'subtract', score: 1, reason: '两休纪律' })

  return { teachers, headAccount: 'shot_h1' }
}

const errors = []
async function shot(page, name) {
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, `${name}.png`), fullPage: true })
  console.log('  📸', name)
}

async function login(page, base, account, passcode) {
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' })
  await page.getByTestId('account').fill(account)
  await page.getByTestId('password').fill(passcode)
  await page.getByTestId('login-btn').click()
  await page.waitForLoadState('networkidle')
}

// 从 USelect 弹出的 option 列表中，点击第一个匹配 predicate 的项
async function pickOption(page, predicate) {
  const opts = page.locator('[role="option"]')
  const n = await opts.count()
  for (let i = 0; i < n; i++) {
    const t = await opts.nth(i).textContent()
    if (t && predicate(t)) { await opts.nth(i).click(); return true }
  }
  return false
}

let browser
try {
  const base = await appUrl()
  console.log('server:', base)
  const data = await prepareData(base)
  console.log('data ready:', Object.keys(data.teachers).length, 'staffed classes')

  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })

  // —— 年级主任 ——
  await login(page, base, 'g1', '123456')
  await page.waitForTimeout(800)
  await shot(page, '01-年级主任-工作台')

  await page.goto(`${base}/grade-record`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await shot(page, '02-年级主任-整年级加减分-常规')
  await page.getByTestId('mode-teacher').click()
  await page.waitForTimeout(700)
  await shot(page, '03-年级主任-整年级加减分-正副班')

  // —— UI 真实提交一条正副班扣分 ——
  await page.getByTestId('teacher-class-select').click()
  await page.waitForTimeout(300)
  await pickOption(page, (t) => /一2班/.test(t))
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '扣分', exact: true }).click() // 演示库只有扣分项
  await page.getByTestId('teacher-rule-select').click()
  await page.waitForTimeout(300)
  await pickOption(page, (t) => !/自定义/.test(t)) // 选一个真实扣分项，自动带出默认分值
  await page.waitForTimeout(300)
  const dbg = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="teacher-submit-btn"]')
    const sel = (t) => document.querySelector(`[data-testid="${t}"]`)?.textContent?.trim()
    return { disabled: btn?.disabled, class: sel('teacher-class-select'), target: sel('teacher-target-select'), score: sel('teacher-score'), rule: sel('teacher-rule-select') }
  })
  console.log('  UI 提交前状态:', JSON.stringify(dbg))
  if (dbg.disabled) errors.push('提交按钮仍禁用：' + JSON.stringify(dbg))
  await page.getByTestId('teacher-submit-btn').click()
  await page.waitForTimeout(1000)
  const okMsg = await page.getByTestId('batch-submit-msg').textContent().catch(() => '')
  console.log('  UI 提交回执:', (okMsg || '').trim())
  if (!/已为正\/副班主任提交/.test(okMsg || '')) errors.push('UI 正副班提交未出现成功回执: ' + okMsg)
  await shot(page, '03b-年级主任-正副班-UI提交后')

  // —— UI 撤销刚提交的记录 ——
  page.once('dialog', (d) => d.accept())
  const voidBtns = page.locator('[data-testid^="void-teacher-btn-"]')
  const beforeCount = await page.locator('tbody tr').count()
  if (await voidBtns.count()) {
    await voidBtns.first().click()
    await page.waitForTimeout(1000)
    const afterCount = await page.locator('tbody tr').count()
    console.log('  UI 撤销：记录行', beforeCount, '->', afterCount)
    if (afterCount !== beforeCount - 1) errors.push('UI 撤销后记录数未减少')
  } else {
    errors.push('UI 未找到撤销按钮')
  }
  await shot(page, '03c-年级主任-正副班-撤销后')

  // —— 记录查询 ——
  await page.goto(`${base}/records`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  await shot(page, '04-记录查询-班级视角')
  await page.getByTestId('target-teacher').click()
  await page.waitForTimeout(800)
  await shot(page, '05-记录查询-正副班教师视角')

  // —— 周月统计 ——
  await page.goto(`${base}/stats`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await shot(page, '06-周月统计-教师维度')

  // —— 班主任 ——
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' })
  await page.evaluate(() => localStorage.clear())
  await login(page, base, data.headAccount, 'pw123')
  await page.waitForTimeout(900)
  await shot(page, '07-班主任-工作台')
  const ownCount = await page.getByTestId('my-own-score').count()
  console.log('  班主任「我的分数」卡片存在:', ownCount)
  if (ownCount !== 1) errors.push('班主任工作台缺少「我的分数」卡片')

} catch (e) {
  console.error('FAILED:', e.message)
  process.exitCode = 1
} finally {
  if (browser) await browser.close().catch(() => {})
  server.kill('SIGTERM')
  if (errors.length) {
    console.log('\n⚠️ 检查未通过：')
    for (const e of errors) console.log(' -', e)
    process.exitCode = 1
  } else {
    console.log('\n✅ 全部检查通过，无页面 JS 错误')
  }
  console.log('截图目录:', outDir)
}
