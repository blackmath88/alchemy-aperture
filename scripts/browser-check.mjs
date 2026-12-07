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
    viewport: { width: 1440, height: 900 },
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

  // Verify default Observing Workspace view & protocol preflight
  await page.locator('.preflight-strip').getByText(/SB-0001/).waitFor()
  await page.locator('.topology-compact-svg').waitFor()
  const hasSerif = await page.evaluate(() => {
    const elements = Array.from(document.querySelectorAll('h1, h2, h3, p, button, text'))
    return elements.some(el => {
      const ff = getComputedStyle(el).fontFamily.toLowerCase()
      return /\b(georgia|garamond|times|serif)\b/.test(ff) && !ff.includes('sans-serif')
    })
  })
  assert.equal(hasSerif, false)

  // Verify Pip-8 preflight refusal
  await page.getByRole('button', { name: /Pip-8/ }).click()
  await page.locator('.preflight-strip').getByText('Missing V filter · Blocked').waitFor()

  // Verify Institutional Bench lease controls
  await page.getByRole('button', { name: /Institutional Bench/ }).click()
  await page.getByRole('button', { name: 'Acquire lease (30s)' }).waitFor()

  // Verify offline synthetic SB-0001 light curve preview inside Observing Workspace
  await page.getByRole('button', { name: 'Preview synthetic curve' }).click()
  await page.locator('.analysis-block').getByText(/Timing residual:/).waitFor()

  // Verify View 2: Infrastructure & Research Inspector
  await page.getByRole('button', { name: 'Infrastructure & Research' }).click()
  await page.locator('.apparatus-svg').waitFor()
  await page.getByRole('button', { name: 'Archive2 (Mirror)' }).click()
  await page.locator('.graph-inspector').getByText('Archive2 (Mirror)').waitFor()
  await page.getByRole('button', { name: 'Simulate a resource plan' }).click()
  await page.locator('.simulation .trace').getByText('create storage').waitFor()
  await page.locator('.comparison-table').getByText('volume (1 → 2 archives)').waitFor()

  // Return to Observing Workspace and verify backend-unavailable error + recovery
  await page.getByRole('button', { name: 'Observing Workspace', exact: true }).click()
  await page.getByRole('button', { name: /Kestrel-30\s*Personal/ }).click()
  await page.getByRole('button', { name: /Preview plan/ }).click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.getByRole('button', { name: /Preview plan/ }).isEnabled(), true)

  // Capture clean default desktop (1440x900) and mobile (390x844) views
  await page.reload({ waitUntil: 'networkidle' })
  await mkdir('evidence/aperture', { recursive: true })
  await page.screenshot({ path: 'evidence/aperture/desktop.png', fullPage: true })
  await page.close()

  const mobilePage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  mobilePage.on('pageerror', error => errors.push(error.message))
  mobilePage.on('request', request => {
    if (!request.url().startsWith(`${origin}/`)) {
      offOrigin.push(request.url())
    }
  })
  await mobilePage.goto(`${origin}/`, { waitUntil: 'networkidle' })
  await mobilePage.locator('.preflight-strip').waitFor()
  assert.equal(
    await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  )
  await mobilePage.screenshot({ path: 'evidence/aperture/mobile.png', fullPage: true })
  await mobilePage.keyboard.press('Tab')
  assert.equal(await mobilePage.evaluate(() => document.activeElement?.tagName), 'BUTTON')
  await mobilePage.close()
  assert.deepEqual(errors, [])
  assert.deepEqual(offOrigin, [])
  const receipt = {
    product: 'APERTURE V2',
    browser: await browser.version(),
    mode: 'production preview without backend',
    viewports: {
      desktop: '1440x900',
      mobile: '390x844',
    },
    checks: [
      'identity and logo',
      'default Observing Workspace with protocol preflight and compact topology',
      'zero serif fonts verified in computed styles',
      'Pip-8 missing V filter preflight refusal',
      'offline synthetic SB-0001 light curve and timing residual',
      'Infrastructure & Research secondary view with interactive SVG graph and node inspector',
      'offline browser simulation',
      'five-axis comparison table',
      'institutional lease strip',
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
