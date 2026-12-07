// Smoke test for retiring the browser student portal.
import assert from 'node:assert/strict'
import { launchChromium } from './_browser.mjs'

const BASE = process.env.PWA_BASE || 'http://127.0.0.1:3000'

async function run() {
  const browser = await launchChromium()
  try {
    const page = await browser.newPage()

    await page.goto(`${BASE}/student/login`, { waitUntil: 'networkidle' })
    await page.waitForURL(/\/login\?studentApp=android$/)
    await page.getByTestId('android-student-notice').waitFor()
    assert.equal(await page.locator('a[href="/student/login"]').count(), 0)

    await page.addInitScript(() => {
      localStorage.setItem('deyu_token', 'stale-student-token')
      localStorage.setItem('deyu_user', JSON.stringify({ role: 'student' }))
      localStorage.setItem('deyu_roles', JSON.stringify([{ role: 'student' }]))
    })
    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.waitForURL(/\/login\?studentApp=android$/)
    await page.getByTestId('android-student-notice').waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('deyu_token')), null)
    assert.equal(await page.evaluate(() => localStorage.getItem('deyu_user')), null)
    assert.equal(await page.evaluate(() => localStorage.getItem('deyu_roles')), null)

    console.log('Student web retirement smoke passed: old URL and stale session point to Android notice.')
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
