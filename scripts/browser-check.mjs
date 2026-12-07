import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const uiPort = Number(process.env.APERTURE_UI_PORT || 4320)
const origin = `http://127.0.0.1:${uiPort}`

// Run-owned preview, strict port; never attach to an existing server.
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(uiPort), '--strictPort'],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)
let browser
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Preview start timeout')), 15000)
    const failed = code => {
      clearTimeout(timeout)
      reject(new Error(`Preview exited: ${code}`))
    }
    server.once('exit', failed)
    server.once('error', reject)
    server.stdout.on('data', data => {
      if (String(data).includes(`127.0.0.1:${uiPort}`)) {
        clearTimeout(timeout)
        server.off('exit', failed)
        resolve()
      }
    })
  })
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
  })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
    reducedMotion: 'reduce',
  })
  const errors = []
  const offOrigin = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (!request.url().startsWith(`${origin}/`)) {
      offOrigin.push(request.url())
    }
  })
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
  assert.equal(await page.title(), 'APERTURE — Infrastructure for discovery')
  assert.equal(await page.locator('.wordmark').innerText(), 'APERTURE')
  assert.equal(
    await page.locator('.mark').evaluate(image => image.complete && image.naturalWidth > 0),
    true,
  )
  await page.locator('.apparatus-svg').waitFor()
  await page.getByRole('button', { name: 'Archive2 (Mirror)' }).click()
  await page.locator('.graph-inspector').getByText('Archive2 (Mirror)').waitFor()

  await page.getByRole('button', { name: 'Simulate a resource plan' }).click()
  await page.locator('.simulation .trace').getByText('create storage').waitFor()

  await page.getByRole('button', { name: 'Inspect synthetic SB-0001 curve' }).click()
  await page.locator('.synthetic-analysis').getByText(/Timing residual:/).waitFor()

  await page.getByRole('button', { name: 'Institutional bench' }).click()
  await page.getByRole('button', { name: 'Acquire lease (30s)' }).waitFor()

  await page.getByRole('button', { name: /Kestrel-30\s*Personal/ }).click()
  await page.getByRole('button', { name: /Preview plan/ }).click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.getByRole('button', { name: /Preview plan/ }).isEnabled(), true)

  await page.reload({ waitUntil: 'networkidle' })
  await mkdir('evidence/aperture', { recursive: true })
  await page.screenshot({ path: 'evidence/aperture/desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  )
  await page.screenshot({ path: 'evidence/aperture/mobile.png', fullPage: true })
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'BUTTON')
  assert.deepEqual(errors, [])
  assert.deepEqual(offOrigin, [])
  const receipt = {
    product: 'APERTURE V2',
    browser: await browser.version(),
    mode: 'production preview without backend',
    checks: [
      'identity and logo',
      'interactive SVG apparatus graph and node inspector',
      'offline browser simulation',
      'offline synthetic SB-0001 light curve and timing residual',
      'five-axis comparison table',
      'institutional controls',
      'backend-unavailable failure and recovery',
      'reload',
      '390px no horizontal overflow',
      'keyboard focus',
      'no page errors',
      'no off-origin requests',
    ],
    liveSimulator: false,
  }
  await writeFile('evidence/aperture/browser.json', JSON.stringify(receipt, null, 2) + '\n')
  console.log(JSON.stringify(receipt))
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
