// Retakes every dashboard screenshot, in English and Spanish, against the
// fictitious network of _demo_server.mjs. Build the frontend first, then:
//   node docs/screenshots/_capture.mjs [name ...]
// Drives an installed Edge/Chrome over the DevTools protocol (BROWSER=path to
// override); needs Node 22+ and no packages.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startDemo } from './_demo_server.mjs'

const OUT = fileURLToPath(new URL('.', import.meta.url))
const BROWSER = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge'].find((p) => p && existsSync(p))
if (!BROWSER) throw new Error('no Edge/Chrome found: set BROWSER')

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const click = (sel, i = 0) => `document.querySelectorAll(${JSON.stringify(sel)})[${i}].click()`
// Tools: run the first three, ping, traceroute and HTTP timing.
const RUN_TOOLS = `for (const form of [...document.querySelectorAll('main form')].slice(0, 3)) form.requestSubmit()`
// The 3D charts are as tall as the window, and these windows are taller than a screen.
const STAGE = `document.head.append(Object.assign(document.createElement('style'), { textContent: '.stage { min-height: 47rem }' }))`
// name: [tab, viewport height, script to run first, element to crop to]
const SHOTS = {
  dashboard: ['resumen', 900],
  live: ['live', 1400],
  devices: ['dispositivos', 1200],
  map: ['mapa', 1320],
  security: ['seguridad', 1400],
  analytics: ['analitica', 1560],
  tools: ['herramientas', 1560, RUN_TOOLS],
  integrations: ['integraciones', 1520],
  system: ['sistema', 1280],
  terminal: ['resumen', 900, click('[data-tour=terminal] button'), '[data-tour=terminal]'],
  'device-profile': ['dispositivos', 900, 'OPEN_PROFILE', '[role=dialog]'],
}

const server = await startDemo()
// One origin per language: both run at once and the language is kept in
// localStorage, so on a shared origin they would overwrite each other.
const base = (lang) => `http://${lang === 'es' ? 'localhost' : '127.0.0.1'}:${server.address().port}`
const profile = mkdtempSync(join(tmpdir(), 'netscan-shots-'))
const browser = spawn(BROWSER, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
const exited = new Promise((ok) => browser.on('exit', ok))

async function shoot(lang, names, port) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((ok) => (ws.onopen = ok))
  let id = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.method === 'Runtime.exceptionThrown') console.warn(lang, 'page error:', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split('\n')[0])
    if (m.id) (m.error ? pending.get(m.id)[1](new Error(m.error.message)) : pending.get(m.id)[0](m.result)), pending.delete(m.id)
  }
  const cdp = (method, params = {}) => new Promise((ok, no) => (pending.set(++id, [ok, no]), ws.send(JSON.stringify({ id, method, params }))))
  const run = async (expression) => {
    const res = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (res.exceptionDetails) throw new Error(`${lang}: ${res.exceptionDetails.exception?.description}`)
    return res.result.value
  }
  await cdp('Page.enable')
  await cdp('Runtime.enable')
  // Both tabs behave as the one in front, or the charts would wait to be seen.
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  // Still frames: no entrance animations, no scroll-driven fades.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  for (const name of names) {
    const [tab, height, script, crop] = SHOTS[name]
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height, deviceScaleFactor: 2, mobile: false })
    const setup = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear();for (const [k, v] of Object.entries({ netscan_lang: '${lang}', netscan_tour_v1: 'done', netscan_tab: '${tab}' })) localStorage.setItem(k, v)` })
    await cdp('Page.navigate', { url: `${base(lang)}/?${name}` })
    await sleep(1000)
    await run(STAGE)
    await sleep(1500)
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: setup.identifier })
    if (script === 'OPEN_PROFILE') {
      await run(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('docker-01')).click()`)
      await sleep(1200)
      await run(`(() => { const t = document.querySelectorAll('[data-testid=device-tabs] [role=tab]')[4]; t.focus(); t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); t.blur() })()`)
      await sleep(600)
    } else if (script) {
      await run(script)
      await sleep(1000)
    }
    await run('document.fonts.ready.then(() => true)')
    const clip = crop && (await run(`(() => { const b = document.querySelector(${JSON.stringify(crop)}).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height } })()`))
    // Rendered at 2x and scaled down, which smooths the 3D edges.
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip: { ...(clip ?? { x: 0, y: 0, width: 1440, height }), scale: 0.5 } })
    writeFileSync(join(OUT, `${name}${lang === 'es' ? '.es' : ''}.png`), Buffer.from(data, 'base64'))
    console.log(lang, name)
  }
  ws.close()
}

try {
  const portFile = join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100)
  const port = readFileSync(portFile, 'utf8').split('\n')[0]
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS)
  await Promise.all(['en', 'es'].map((lang) => shoot(lang, names, port)))
} finally {
  browser.kill()
  await exited
  server.closeAllConnections()
  server.close()
  await sleep(500)
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
