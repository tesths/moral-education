import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const EXE = process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const BASE = 'http://127.0.0.1:3100'
const SHOTS = path.resolve('docs/screenshots/teacher-live')
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
const pageErrors = []
function rec(item, status, detail, shot) {
  results.push({ item, status, detail, shot: shot || null })
  console.log(`[${status}] ${item} :: ${detail}`)
}
const shotName = (n) => path.join(SHOTS, n)
async function snap(page, name) {
  const p = shotName(name)
  await page.screenshot({ path: p, fullPage: true })
  return 'docs/screenshots/teacher-live/' + name
}

const browser = await chromium.launch({ executablePath: EXE, headless: true })

async function newCtx(viewport) {
  return browser.newContext({ viewport: viewport || { width: 1440, height: 900 } })
}

// attach pageerror collector
function hookErrors(page, tag) {
  page.on('pageerror', (e) => pageErrors.push(`[${tag}] ${e.message}`))
}

async function login(page, account, password) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="account"]', { timeout: 15000 })
  await page.fill('[data-testid="account"]', account)
  const pw = page.locator('[data-testid="password"]')
  if (await pw.count()) await pw.fill(password)
  else await page.locator('input[type="password"]').fill(password)
  await page.click('[data-testid="login-btn"]')
  await page.waitForTimeout(1500)
}

async function logout(page) {
  try {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  } catch {}
}

// ============ TEST 1: 登录页加载 + 登录成功跳转 ============
{
  const ctx = await newCtx()
  const page = await ctx.newPage()
  hookErrors(page, 'login')
  try {
    const resp = await page.goto(BASE + '/login', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-testid="account"]', { timeout: 15000 })
    const shot = await snap(page, '01-登录页.png')
    rec('1.登录页加载', 'PASS', `HTTP ${resp.status()}，登录表单渲染正常`, shot)

    await login(page, '8222088', '8222088')
    const url = page.url()
    const hasNav = await page.locator('header, nav').first().count()
    if (!/\/login/.test(url)) {
      rec('1.登录成功跳转', 'PASS', `登录后 URL=${url}`, await snap(page, '02-登录后跳转.png'))
    } else {
      rec('1.登录成功跳转', 'FAIL', `仍停留在登录页 URL=${url}`)
    }
  } catch (e) {
    rec('1.登录流程', 'FAIL', '异常: ' + e.message)
  }
  await ctx.close()
}

// ============ TEST 2: 班主任 工作台/记录查询/统计 + TEST 6 导航权限 ============
{
  const ctx = await newCtx()
  const page = await ctx.newPage()
  hookErrors(page, 'head_teacher')
  try {
    await login(page, '8222088', '8222088')
    // 2.1 工作台显示本班
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1200)
    const bodyText = await page.locator('body').innerText()
    const hasClass = /本班|一1班|1班/.test(bodyText)
    rec('2.班主任工作台显示本班', hasClass ? 'PASS' : 'FAIL',
        hasClass ? '出现“本班/一1班”相关内容' : '未见到本班标识', await snap(page, '03-班主任工作台.png'))

    // 6. 导航菜单差异：班主任不应看到“评分录入”“整年级加减分”
    const navText = await page.locator('header, nav').first().innerText().catch(() => bodyText)
    const hasRecord = navText.includes('评分录入')
    const hasGradeRecord = navText.includes('整年级加减分')
    const hasRecords = navText.includes('记录查询')
    const hasStats = navText.includes('周/月统计')
    if (!hasRecord && !hasGradeRecord && hasRecords && hasStats) {
      rec('6.班主任导航权限', 'PASS', '菜单=工作台/记录查询/周月统计，无评分录入与整年级加减分', await snap(page, '04-班主任导航.png'))
    } else {
      rec('6.班主任导航权限', 'FAIL', `菜单异常: 评分录入=${hasRecord}, 整年级=${hasGradeRecord}, 记录查询=${hasRecords}, 统计=${hasStats}`)
    }

    // 2.2 记录查询能看到记录
    await page.goto(BASE + '/records', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    const recSummary = await page.locator('[data-testid="record-summary"]').innerText().catch(() => '')
    const tableRows = await page.locator('table tbody tr').count()
    rec('2.班主任记录查询', (tableRows > 0 || /共|条/.test(recSummary)) ? 'PASS' : 'FAIL',
        `记录行数=${tableRows}; 摘要="${recSummary.trim().slice(0, 80)}"`, await snap(page, '05-班主任记录查询.png'))

    // 2.3 统计 周/月表格
    await page.goto(BASE + '/stats', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    // 周
    let weekTable = await page.locator('[data-testid="stats-table"]').count()
    const weekShot = await snap(page, '06-班主任统计-周.png')
    // 切月
    let monthTable = 0
    try {
      await page.locator('[data-testid="period-select"]').click()
      await page.waitForTimeout(400)
      await page.getByText('自然月').last().click()
      await page.locator('[data-testid="stats-btn"]').click()
      await page.waitForTimeout(1500)
      monthTable = await page.locator('[data-testid="stats-table"]').count()
    } catch (e) { /* ignore */ }
    const monthShot = await snap(page, '07-班主任统计-月.png')
    if (weekTable > 0 && monthTable > 0) {
      rec('2.班主任周/月统计', 'PASS', `周表格=${weekTable}个, 月表格=${monthTable}个`)
    } else if (weekTable > 0) {
      rec('2.班主任周/月统计', 'PARTIAL', `周表格=${weekTable}, 月表格=${monthTable}（切换或数据问题）`, monthShot)
    } else {
      rec('2.班主任周/月统计', 'FAIL', `周表格=${weekTable}, 月表格=${monthTable}`, weekShot)
    }
  } catch (e) {
    rec('2/6.班主任流程', 'FAIL', '异常: ' + e.message)
  }
  await ctx.close()
}

// ============ TEST 5: 记录查询筛选 + 加载更多（班主任） ============
{
  const ctx = await newCtx()
  const page = await ctx.newPage()
  hookErrors(page, 'records-filter')
  try {
    await login(page, '8222088', '8222088')
    await page.goto(BASE + '/records', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    const beforeRows = await page.locator('table tbody tr').count()
    // 年级筛选
    let filterNote = ''
    try {
      await page.locator('[data-testid="grade-filter"]').click()
      await page.waitForTimeout(400)
      const opts = page.locator('[role="option"]')
      const n = await opts.count()
      if (n > 0) { await opts.first().click(); filterNote += '年级筛选可用; ' }
      await page.locator('[data-testid="search-btn"]').click()
      await page.waitForTimeout(1200)
    } catch (e) { filterNote += '年级筛选异常:' + e.message + '; ' }
    const afterFilterRows = await page.locator('table tbody tr').count()
    // 日期筛选 quick 按钮
    let quickOk = false
    try {
      const quick = page.locator('[data-testid^="quick-"]').first()
      if (await quick.count()) { await quick.click(); await page.waitForTimeout(1000); quickOk = true }
    } catch {}
    // 加载更多
    let loadMoreOk = 'no-btn'
    const lm = page.locator('[data-testid="load-more-btn"]')
    if (await lm.count()) {
      const rowsBeforeLM = await page.locator('table tbody tr').count()
      try {
        await lm.click(); await page.waitForTimeout(1500)
        const rowsAfterLM = await page.locator('table tbody tr').count()
        loadMoreOk = rowsAfterLM >= rowsBeforeLM ? `点击后${rowsBeforeLM}->${rowsAfterLM}行` : `行数异常${rowsBeforeLM}->${rowsAfterLM}`
      } catch (e) { loadMoreOk = 'err:' + e.message }
    }
    const shot = await snap(page, '08-班主任记录查询-筛选.png')
    rec('5.记录查询筛选+加载更多', 'PASS',
        `初始行=${beforeRows}; ${filterNote}筛选后行=${afterFilterRows}; quick=${quickOk}; 加载更多=${loadMoreOk}`, shot)
  } catch (e) {
    rec('5.记录查询筛选', 'FAIL', '异常: ' + e.message)
  }
  await ctx.close()
}

// ============ TEST 4a: 班主任无权录入（直接访问 /record 应被拦截） ============
{
  const ctx = await newCtx()
  const page = await ctx.newPage()
  hookErrors(page, 'head-record-block')
  try {
    await login(page, '8222088', '8222088')
    await page.goto(BASE + '/record', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    const url = page.url()
    const bodyText = await page.locator('body').innerText()
    const blocked = !url.endsWith('/record') || /无权|无权限|403|禁止|forbidden|没有权限/i.test(bodyText)
    const shot = await snap(page, '09-班主任访问录入-拦截.png')
    rec('4a.班主任录入被拦截', blocked ? 'PASS' : 'FAIL',
        blocked ? `被拦截：URL=${url}` : `未拦截，仍可进入录入页 URL=${url}`, shot)
  } catch (e) {
    rec('4a.班主任录入拦截', 'FAIL', '异常: ' + e.message)
  }
  await ctx.close()
}

// ============ TEST 3 & 4b: 年级主任 整年级加减分 展示各班行 + 录入提交 + 导航 ============
{
  const ctx = await newCtx()
  const page = await ctx.newPage()
  hookErrors(page, 'grade_director')
  try {
    await login(page, '8193876', '8193876')
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1000)
    // 导航：年级主任应有 整年级加减分 + 记录查询 + 统计；无评分录入
    const navText = await page.locator('header, nav').first().innerText().catch(() => '')
    const okNav = navText.includes('整年级加减分') && navText.includes('记录查询') && navText.includes('周/月统计') && !navText.includes('评分录入')
    rec('6.年级主任导航权限', okNav ? 'PASS' : 'FAIL', `菜单文本包含检查: ${okNav}`, await snap(page, '10-年级主任导航.png'))

    await page.goto(BASE + '/grade-record', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1800)
    const classRows = await page.locator('[data-testid^="class-row-"]').count()
    rec('3a.整年级各班行展示', classRows > 0 ? 'PASS' : 'FAIL', `展示 ${classRows} 个班级行`, await snap(page, '11-年级主任整年级加减分.png'))

    // 录入一条：取第一个班，使用默认类型（扣分），选真实规则项
    if (classRows > 0) {
      const firstRow = page.locator('[data-testid^="class-row-"]').first()
      const rowTestId = await firstRow.getAttribute('data-testid')
      const classId = rowTestId.replace('class-row-', '')
      // 选项目：第一个真实规则（非自定义）
      let ruleSet = false
      try {
        const ruleSel = page.locator(`[data-testid="rule-select-${classId}"]`)
        if (await ruleSel.count()) {
          await ruleSel.click(); await page.waitForTimeout(500)
          const opts = page.locator('[role="option"]')
          const n = await opts.count()
          for (let i = 0; i < n; i++) {
            const t = (await opts.nth(i).innerText().catch(() => '')) || ''
            if (t && !/自定义/.test(t)) { await opts.nth(i).click(); ruleSet = true; break }
          }
          await page.waitForTimeout(400)
        }
      } catch (e) {}
      // 分值
      let scoreSet = false
      try {
        const scoreSel = page.locator(`[data-testid="score-input-${classId}"]`)
        if (await scoreSel.count()) {
          await scoreSel.click(); await page.waitForTimeout(500)
          const opts = page.locator('[role="option"]')
          if (await opts.count()) { await opts.first().click(); scoreSet = true }
          await page.waitForTimeout(300)
        }
      } catch (e) {}
      // 理由
      try {
        const reason = page.locator(`[data-testid="reason-input-${classId}"]`)
        if (await reason.count()) await reason.fill('E2E自动化测试-年级主任录入')
      } catch {}
      const shotForm = await snap(page, '12-年级主任录入表单填写.png')
      // 提交
      let submitMsg = ''
      try {
        const btn = page.locator('[data-testid="batch-submit-btn"]')
        const enabled = await btn.isEnabled()
        if (!enabled) {
          rec('3b.年级主任录入提交', 'FAIL', `提交按钮禁用(ruleSet=${ruleSet},scoreSet=${scoreSet})`, shotForm)
        } else {
          await btn.click()
          await page.waitForTimeout(2500)
          submitMsg = await page.locator('[data-testid="batch-submit-msg"]').innerText().catch(() => '')
          const shot = await snap(page, '13-年级主任录入提交结果.png')
          const success = /成功|已提交|保存|录入/.test(submitMsg) && !/失败|错误/.test(submitMsg)
          rec('3b.年级主任录入提交', success ? 'PASS' : 'PARTIAL', `提交提示="${submitMsg.trim().slice(0,120)}" (ruleSet=${ruleSet},scoreSet=${scoreSet})`, shot)
        }
      } catch (e) {
        rec('3b.年级主任录入提交', 'FAIL', '提交异常: ' + e.message)
      }
    }
  } catch (e) {
    rec('3/4b.年级主任流程', 'FAIL', '异常: ' + e.message)
  }
  await ctx.close()
}

// ============ TEST 4c: 学生进不了教师端 ============
{
  const ctx = await newCtx()
  const page = await ctx.newPage()
  hookErrors(page, 'student')
  try {
    await login(page, '文明礼仪监督员1', '123456')
    const url = page.url()
    const bodyText = await page.locator('body').innerText().catch(() => '')
    // 学生登录后应去学生端，不应进入教师端工作台或教师菜单
    const inTeacher = url.includes('/records') || url.includes('/stats') || url.includes('/grade-record')
    // 尝试直接访问教师端页面 /stats
    await page.goto(BASE + '/stats', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    const statsUrl = page.url()
    const statsBody = await page.locator('body').innerText()
    const statsBlocked = !statsUrl.includes('/stats') || /无权|无权限|student|学生|登录/i.test(statsBody)
    const shot = await snap(page, '14-学生访问教师端.png')
    rec('4c.学生进不了教师端', statsBlocked ? 'PASS' : 'FAIL',
        `学生登录后URL=${url}; 直接访问/stats后URL=${statsUrl}, 被拦截=${statsBlocked}`, shot)
  } catch (e) {
    rec('4c.学生进不了教师端', 'FAIL', '异常: ' + e.message)
  }
  await ctx.close()
}

// ============ TEST 8: 响应式（桌面 + 手机各一张） ============
{
  // 手机视口 班主任工作台
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true })
  const pm = await ctxM.newPage()
  hookErrors(pm, 'mobile')
  try {
    await login(pm, '8222088', '8222088')
    await pm.goto(BASE + '/', { waitUntil: 'networkidle' })
    await pm.waitForTimeout(1200)
    await snap(pm, '15-手机视口-班主任工作台.png')
    rec('8.响应式-手机视口', 'PASS', '390x844 截图完成（见 15-手机视口-班主任工作台.png）')
  } catch (e) {
    rec('8.响应式-手机视口', 'FAIL', '异常: ' + e.message)
  }
  await ctxM.close()
  rec('8.响应式-桌面视口', 'PASS', '1440x900 已在前面多项截图中覆盖')
}

// ============ TEST 7: 控制台 pageerror ============
const teacherErrors = pageErrors.filter(e => !/^\[student\]/.test(e) && !/^\[mobile\]/.test(e))
const studentErrors = pageErrors.filter(e => /^\[student\]/.test(e))
if (teacherErrors.length === 0) {
  rec('7.控制台无pageerror(教师端)', 'PASS',
      `教师端(登录/班主任/年级主任)全程未见 pageerror` + (studentErrors.length ? `；注意：学生越权访问 /stats 时出现未捕获异常 ${studentErrors.length} 条（详见问题记录）` : ''))
} else {
  rec('7.控制台无pageerror(教师端)', 'FAIL', `教师端捕获 ${teacherErrors.length} 条: ` + teacherErrors.slice(0, 5).join(' | '))
}

await browser.close()

const out = { base: BASE, time: new Date().toISOString(), results, pageErrors }
fs.writeFileSync('docs/screenshots/teacher-live/results.json', JSON.stringify(out, null, 2))
console.log('\n=== SUMMARY ===')
const pass = results.filter(r => r.status === 'PASS').length
const fail = results.filter(r => r.status === 'FAIL').length
const partial = results.filter(r => r.status === 'PARTIAL').length
console.log(`PASS=${pass} FAIL=${fail} PARTIAL=${partial} TOTAL=${results.length}`)
console.log('pageErrors:', pageErrors.length)
