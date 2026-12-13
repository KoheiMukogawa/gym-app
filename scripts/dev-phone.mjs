// `npm run dev`: start Vite, then open the app inside a drawn iPhone 16 Pro in a Chrome
// app window. Its debug picker switches the same session between standalone iPhone,
// Safari-like iPhone and desktop layouts. `npm run dev:pc` starts Vite alone.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'vite'

// The simulated screen is the iPhone 16 Pro's 402x874 logical resolution. The app gets
// the usable area below the 59pt status bar. The body adds about 15pt of bezel, and the
// phone frame is rendered at 80% so it fits a laptop screen.
const VIEWPORT = { width: 402, height: 874 }
const STATUS_BAR = 59
const BEZEL = 15
const MARGIN = 12
const SCALE = 0.8
const TITLE_BAR = 32
const FRAME_PATH = '/__phone'
const CHROME = '/Applications/Google Chrome.app'
const COMPATIBLE_SDK = '/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk'
const mode = 'standalone'

const server = await createServer({ plugins: [phoneFramePage(mode)] })
await server.listen()
server.printUrls()
server.bindCLIShortcuts({ print: true })

const url = server.resolvedUrls?.local[0]
if (process.platform !== 'darwin') {
  console.log('  macOSではないため、スマホのウインドウは開きません。')
} else if (url && !openNativeWindow(url)) {
  console.log('  ネイティブウインドウを起動できなかったため、Chromeで開きます。')
  openChromeWindow(url)
}

function openNativeWindow(url) {
  const source = resolve('scripts/dev-window.swift')
  const cache = resolve('node_modules/.cache/dev-window')
  const moduleCache = resolve('node_modules/.cache/swift-modules')
  mkdirSync(moduleCache, { recursive: true })

  const needsBuild = !existsSync(cache) || statSync(source).mtimeMs > statSync(cache).mtimeMs
  if (needsBuild) {
    console.log('  ネイティブのデバッグウインドウを準備しています...')
    const sdkArgs = existsSync(COMPATIBLE_SDK) ? ['-sdk', COMPATIBLE_SDK] : []
    const build = spawnSync('xcrun', [
      'swiftc', source, ...sdkArgs,
      '-framework', 'Cocoa',
      '-framework', 'WebKit',
      '-o', cache,
    ], {
      stdio: 'inherit',
      env: { ...process.env, CLANG_MODULE_CACHE_PATH: moduleCache },
    })
    if (build.status !== 0) return false
  }

  const phoneWidth = Math.round((VIEWPORT.width + (BEZEL + MARGIN) * 2) * SCALE)
  const phoneHeight = Math.round((VIEWPORT.height + (BEZEL + MARGIN) * 2) * SCALE)
  const nativeUrl = new URL(`${FRAME_PATH}?mode=${mode}&native=1`, url)
  const child = spawn(cache, [nativeUrl.href, String(phoneWidth), String(phoneHeight)], { stdio: 'inherit' })
  child.on('error', (error) => console.error('  ネイティブウインドウを起動できませんでした:', error.message))
  return true
}

function openChromeWindow(url) {
  if (!existsSync(CHROME)) {
    console.log('  Google Chromeも見つからないため、ウインドウは開きません。')
    return
  }
  // A separate profile so the window size is honored even while normal Chrome is open.
  const profile = resolve('node_modules/.cache/dev-phone-chrome')
  prepareProfile(profile)
  const outer = (size) => Math.round((size + (BEZEL + MARGIN) * 2) * SCALE)
  spawn('open', [
    '-na', CHROME, '--args',
    `--app=${new URL(`${FRAME_PATH}?mode=${mode}`, url)}`,
    `--window-size=${outer(VIEWPORT.width)},${outer(VIEWPORT.height) + TITLE_BAR}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
  ], { stdio: 'ignore', detached: true }).unref()
}

function prepareProfile(profile) {
  const file = resolve(profile, 'Default/Preferences')
  let prefs = {}
  try {
    prefs = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    mkdirSync(resolve(profile, 'Default'), { recursive: true })
  }
  // Keep desktop at 100%. The phone itself is scaled with CSS so switching modes does
  // not leave the desktop preview zoomed out.
  prefs.partition = { ...prefs.partition, default_zoom_level: { x: 0 } }
  // Chrome reopens app windows at their last size, which would override --window-size.
  delete prefs.browser?.app_window_placement
  // A window closed by killing Chrome counts as a crash, and Chrome would restore it at its old size.
  prefs.profile = { ...prefs.profile, exit_type: 'Normal', exited_cleanly: true }
  writeFileSync(file, JSON.stringify(prefs))
  rmSync(resolve(profile, 'Default/Sessions'), { recursive: true, force: true })
}

function phoneFramePage(defaultMode) {
  return {
    name: 'dev-phone-frame',
    configureServer(devServer) {
      devServer.middlewares.use((req, res, next) => {
        if (new URL(req.url ?? '/', 'http://x').pathname !== FRAME_PATH) return next()
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        const requestUrl = new URL(req.url ?? '/', 'http://x')
        const requestedMode = requestUrl.searchParams.get('mode')
        const native = requestUrl.searchParams.get('native') === '1'
        res.end(frameHtml(['standalone', 'safari', 'desktop'].includes(requestedMode) ? requestedMode : defaultMode, native))
      })
    },
  }
}

// The frame keeps the app's path in its own URL (?path=), so Cmd+R reopens the same screen.
function frameHtml(mode, native) {
  const safari = mode === 'safari'
  const desktop = mode === 'desktop'
  const appHeight = VIEWPORT.height - STATUS_BAR
  const phoneWidth = Math.round((VIEWPORT.width + (BEZEL + MARGIN) * 2) * SCALE)
  const phoneHeight = Math.round((VIEWPORT.height + (BEZEL + MARGIN) * 2) * SCALE) + TITLE_BAR
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>Glog（iPhone 16 Pro${safari ? '・Safari' : ''}）</title>
<style>
  html, body { margin: 0; height: 100%; background: ${native ? 'transparent' : '#2a2a2e'}; overflow: hidden; }
  body { display: flex; box-sizing: border-box; align-items: center; justify-content: center; }
  .debug-picker {
    height: 32px;
    border: 0;
    border-radius: 18px;
    background: #000;
    color: #fff;
    font: 600 11px -apple-system, BlinkMacSystemFont, sans-serif;
    text-align: center;
  }
  .desktop-picker {
    position: fixed;
    z-index: 10;
    top: 7px;
    left: 50%;
    transform: translateX(-50%);
    padding: 0 28px 0 10px;
    border: 1px solid #68686d;
    background: #202024;
  }
  .phone-picker {
    position: absolute;
    z-index: 3;
    top: 10px;
    left: 50%;
    width: 132px;
    padding: 0 22px 0 10px;
    transform: translateX(-50%);
    appearance: auto;
  }
  .phone {
    padding: ${BEZEL}px;
    border-radius: 70px;
    background: #000;
    box-shadow: inset 0 0 0 3px #77767a, inset 0 0 0 4px #2b2b2e, 0 16px 40px rgba(0, 0, 0, .45);
    transform: scale(${SCALE});
  }
  .screen {
    position: relative;
    width: ${VIEWPORT.width}px;
    height: ${VIEWPORT.height}px;
    overflow: hidden;
    border-radius: 55px;
    background: #0a0a0b;
    color: #f7f7f8;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
  }
  .status-bar {
    position: relative;
    display: flex;
    height: ${STATUS_BAR}px;
    box-sizing: border-box;
    align-items: flex-start;
    justify-content: space-between;
    padding: 17px 27px 0;
    font-size: 15px;
    font-weight: 600;
    line-height: 20px;
    letter-spacing: -0.2px;
    user-select: none;
  }
  .status-icons { display: flex; height: 20px; align-items: center; gap: 7px; }
  .status-icons svg { display: block; fill: currentColor; }
  .phone iframe {
    display: block;
    width: ${VIEWPORT.width}px;
    height: ${appHeight}px;
    border: 0;
    background: #0a0a0b;
  }
  .safari-bar {
    position: absolute;
    z-index: 2;
    right: 34px;
    bottom: 18px;
    left: 34px;
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) 48px;
    gap: 7px;
    height: 50px;
    color: #111114;
    pointer-events: none;
    user-select: none;
  }
  .safari-control,
  .address-bar {
    border: 1px solid rgba(255, 255, 255, .58);
    background: rgba(248, 248, 250, .86);
    box-shadow: 0 3px 18px rgba(0, 0, 0, .18), inset 0 0 0 .5px rgba(0, 0, 0, .06);
    backdrop-filter: blur(20px) saturate(180%);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
  }
  .safari-control {
    display: grid;
    width: 48px;
    height: 48px;
    align-self: center;
    place-items: center;
    border-radius: 50%;
  }
  .safari-control svg,
  .address-bar svg { display: block; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
  .safari-control .more-icon { fill: currentColor; stroke: none; }
  .address-bar {
    display: grid;
    grid-template-columns: 38px minmax(0, 1fr) 38px;
    align-items: center;
    height: 50px;
    border-radius: 25px;
    font-size: 14px;
    font-weight: 500;
    letter-spacing: -.2px;
  }
  .address-icon { display: grid; height: 38px; place-items: center; }
  .address { overflow: hidden; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
  .desktop {
    width: 100vw;
    height: 100vh;
    padding-top: 44px;
    box-sizing: border-box;
    background: #0a0a0b;
  }
  .desktop iframe { display: block; width: 100%; height: 100%; border: 0; background: #0a0a0b; }
</style>
</head>
<body>
${desktop ? `<select class="debug-picker desktop-picker" aria-label="表示方式">
  <option value="standalone">iPhoneアプリ</option>
  <option value="safari">iPhone Safari</option>
  <option value="desktop" selected>PC</option>
</select><div class="desktop"><iframe title="Glog"></iframe></div>` : `<div class="phone"><div class="screen">
  <div class="status-bar">
    <span id="status-time">9:41</span>
    <select class="debug-picker phone-picker" aria-label="表示方式">
      <option value="standalone"${mode === 'standalone' ? ' selected' : ''}>iPhoneアプリ</option>
      <option value="safari"${mode === 'safari' ? ' selected' : ''}>iPhone Safari</option>
      <option value="desktop">PC</option>
    </select>
    <span class="status-icons">
      <svg width="18" height="12" viewBox="0 0 18 12"><rect x="1" y="8" width="3" height="4" rx="1"/><rect x="5.5" y="6" width="3" height="6" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="14.5" width="3" height="12" rx="1"/></svg>
      <svg width="17" height="12" viewBox="0 0 17 12"><path d="M8.5 12a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Zm4.3-4.1a6.1 6.1 0 0 0-8.6 0L5.8 9.5a3.8 3.8 0 0 1 5.4 0l1.6-1.6Zm3-3a10.3 10.3 0 0 0-14.6 0l1.6 1.6a8 8 0 0 1 11.4 0l1.6-1.6Z"/></svg>
      <svg width="27" height="13" viewBox="0 0 27 13"><rect x=".75" y=".75" width="22" height="11.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="2.5" y="2.5" width="18.5" height="8" rx="1.5"/><path d="M24 4.2c1.2.4 2 1.5 2 2.8s-.8 2.4-2 2.8V4.2Z"/></svg>
    </span>
  </div>
  <iframe title="Glog"></iframe>
  ${safari ? `<div class="safari-bar" aria-hidden="true">
    <span class="safari-control">
      <svg width="22" height="22" viewBox="0 0 24 24" stroke-width="2.6"><path d="m15 5-7 7 7 7"/></svg>
    </span>
    <div class="address-bar">
      <span class="address-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" stroke-width="2"><path d="M4 6h16M7 6v12M7 9h6M17 6v12M14 18h6"/></svg>
      </span>
      <span class="address" id="address">localhost</span>
      <span class="address-icon">
        <svg width="19" height="23" viewBox="0 0 24 28" stroke-width="2.2"><rect x="8" y="2" width="8" height="15" rx="4"/><path d="M5 13v1a7 7 0 0 0 14 0v-1M12 21v5M8 26h8"/></svg>
      </span>
    </div>
    <span class="safari-control">
      <svg class="more-icon" width="26" height="8" viewBox="0 0 26 8"><circle cx="3" cy="4" r="2.2"/><circle cx="13" cy="4" r="2.2"/><circle cx="23" cy="4" r="2.2"/></svg>
    </span>
  </div>` : ''}
</div></div>`}
<script>
  const frame = document.querySelector('iframe')
  const time = document.querySelector('#status-time')
  const address = document.querySelector('#address')
  const picker = document.querySelector('.debug-picker')
  const phone = document.querySelector('.phone')
  const updateTime = () => { if (time) time.textContent = new Intl.DateTimeFormat('ja-JP', { hour: 'numeric', minute: '2-digit', hour12: false }).format(new Date()) }
  if (time) {
    updateTime()
    setInterval(updateTime, 30000)
  }
  frame.src = new URLSearchParams(location.search).get('path') || '/'
  phone?.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || event.target.closest('.phone-picker, .safari-bar')) return
    const onBezel = event.target === phone
    const onStatusBar = Boolean(event.target.closest('.status-bar'))
    if (!onBezel && !onStatusBar) return
    event.preventDefault()
    window.webkit?.messageHandlers?.windowDrag?.postMessage({})
  })
  picker.addEventListener('change', () => {
    let path = '/'
    try { path = frame.contentWindow.location.pathname + frame.contentWindow.location.search + frame.contentWindow.location.hash } catch {}
    if (window.webkit?.messageHandlers?.windowMode) {
      window.webkit.messageHandlers.windowMode.postMessage({ mode: picker.value })
    } else if (picker.value === 'desktop') window.resizeTo(1280, 900)
    else window.resizeTo(${phoneWidth}, ${phoneHeight})
    location.href = '${FRAME_PATH}?mode=' + picker.value + '${native ? '&native=1' : ''}&path=' + encodeURIComponent(path)
  })
  setInterval(() => {
    let loc
    try { loc = frame.contentWindow.location } catch { return }
    if (loc.href === 'about:blank') return
    if (address) address.textContent = 'localhost' + (loc.pathname === '/' ? '' : loc.pathname)
    const next = '${FRAME_PATH}?mode=${mode}${native ? '&native=1' : ''}&path=' + encodeURIComponent(loc.pathname + loc.search + loc.hash)
    if (location.pathname + location.search !== next) history.replaceState(null, '', next)
  }, 300)
</script>
</body>
</html>
`
}
