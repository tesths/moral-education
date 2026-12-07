import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { launchChromium } from './_browser.mjs'

// Run against a fresh demo database. The browser checks include writes.
const root = dirname(dirname(fileURLToPath(import.meta.url)))
const temp = await mkdtemp(join(tmpdir(), 'deyu-browser-'))
const env = { ...process.env, DEYU_DB: join(temp, 'demo.db'), HOST: '127.0.0.1', PORT: '0' }
delete env.DATABASE_URL
delete env.NUXT_DATABASE_URL
delete env.NITRO_PORT
delete env.NITRO_HOST
delete env.NITRO_UNIX_SOCKET
const server = spawn(process.execPath, ['.output/server/index.mjs'], {
  cwd: root,
  env,
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exited = once(server, 'exit')
let browser

function appUrl() {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Node 构建启动超时')), 15_000)
    server.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`Node 构建退出 (${code})，请先运行 pnpm build`))
    })
    let output = ''
    server.stdout.on('data', (chunk) => {
      output = (output + chunk).slice(-1024)
      const url = output.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/) // Nitro prints the bound port.
      if (url) {
        clearTimeout(timer)
        resolve(url[0])
      }
    })
  })
}

async function login(page, account, passcode) {
  await page.getByTestId('account').fill(account)
  await page.getByPlaceholder('请输入密码').fill(passcode)
  await page.getByTestId('login-btn').click()
}

try {
  const base = await appUrl()
  browser = await launchChromium()
  const errors = []
  async function open(viewport) {
    const page = await browser.newPage({ viewport, serviceWorkers: 'block' })
    page.setDefaultTimeout(8_000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (/hydration.*mismatch/i.test(message.text())) errors.push(message.text())
    })
    return page
  }

  const teacher = await open({ width: 1440, height: 900 })
  await teacher.goto(`${base}/login`)
  await login(teacher, 'g1', 'invalid-passcode')
  await teacher.getByTestId('login-error').waitFor()
  await login(teacher, 'g1', '123456')
  await teacher.waitForURL(`${base}/`)
  await teacher.locator('a[href="/"]:visible').filter({ hasText: '工作台' }).waitFor()
  await teacher.goto(`${base}/mine`)
  await teacher.waitForURL(`${base}/`)
  await teacher.locator('a[href="/"]:visible').filter({ hasText: '工作台' }).waitFor()

  const student = await open({ width: 390, height: 844 })
  await student.clock.install()
  // Verify first login with SSR already visible and client JS still loading.
  await student.route('**/_nuxt/*.js', async (route) => {
    await new Promise(resolve => setTimeout(resolve, 250))
    await route.continue()
  })
  await student.goto(`${base}/login`, { waitUntil: 'commit' })
  await login(student, 's1001', '123456')
  await student.waitForURL(`${base}/record`)
  await student.unrouteAll({ behavior: 'wait' })
  await student.getByTestId('grade-select').locator('option').nth(1).waitFor({ state: 'attached' })
  assert.deepEqual(await student.getByTestId('grade-select').locator('option:not([disabled])').allTextContents(), ['一年级'])
  await student.getByTestId('grade-select').selectOption({ label: '一年级' })
  await student.getByTestId('class-select').selectOption({ index: 1 })
  await student.getByTestId('rule-select').first().selectOption({ index: 1 })
  await student.getByPlaceholder('如：走廊追逐打闹').fill('统一登录浏览器验收')
  await student.getByTestId('submit-btn').click()
  await student.getByText('已提交 1 条扣分', { exact: true }).waitFor()
  await student.getByRole('link', { name: '我的', exact: true }).click()
  await student.waitForURL(`${base}/mine`)
  const record = student.locator('.mine-row').filter({ hasText: '统一登录浏览器验收' })
  await record.waitFor()
  assert.equal(await student.locator('.mine-row').count(), 1)
  await record.getByRole('button', { name: '撤销这条记录' }).click()
  await record.getByText('已作废', { exact: true }).waitFor()

  await student.goto(`${base}/admin`)
  await student.waitForURL(`${base}/record`)
  await student.getByTestId('grade-select').locator('option').nth(1).waitFor({ state: 'attached' })
  await student.clock.fastForward(21 * 60_000)
  await student.waitForURL(`${base}/login`)
  await student.getByTestId('login-btn').waitFor()
  assert.equal(await student.evaluate(() => localStorage.getItem('deyu_token')), null)

  const adminSession = await teacher.request.post(`${base}/api/auth/login`, {
    data: { account: 'admin', password: 'admin123' },
  })
  assert.ok(adminSession.ok())
  const { token } = await adminSession.json()
  const created = await teacher.request.post(`${base}/api/admin/users`, {
    headers: { authorization: `Bearer ${token}` },
    data: {
      account: 'browser-multi', name: '浏览器多身份测试', password: 'browser-demo-pass',
      roles: [
        { role: 'grade_director', grade_id: 1, is_primary: true },
        { role: 'student', grade_id: 1 },
      ],
    },
  })
  assert.ok(created.ok(), await created.text())
  await login(student, 'browser-multi', 'browser-demo-pass')
  await student.waitForURL(`${base}/`)
  await student.getByTestId('role-switcher').click()
  await student.getByRole('menuitemcheckbox', { name: /文明礼仪监督员/ }).click()
  await student.waitForURL(`${base}/record`)
  await student.getByRole('button', { name: '切换身份' }).click()
  await student.getByRole('menuitem', { name: /年级主任/ }).click()
  await student.waitForURL(`${base}/`)
  await student.getByTestId('role-switcher').waitFor()

  for (const path of ['/student', '/student/login', '/student/record', '/student/mine']) {
    const response = await teacher.request.get(`${base}${path}`)
    assert.equal(response.status(), 404, path)
  }
  assert.deepEqual(errors, [])
  console.log('Chromium 验收通过（桌面教师和手机监督员）：统一登录、角色与旧链接隔离、录分和撤销、双向角色切换、退出登录。')
} finally {
  await browser?.close()
  server.kill()
  await exited
  await rm(temp, { recursive: true, force: true })
}
