// The harness: an Electron window set up as a strict app's would be (sandboxed, file://, a CSP with no
// WebAssembly and nothing from the network) that runs bench.js, saves a picture of each mode and
// prints what it measured. ELECTRON=… node_modules/.bin/electron bench/main.cjs [seconds per mode]
const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('fs')
const path = require('path')

const seconds = Number(process.argv.find((a) => /^\d+$/.test(a)) || 10)
const page = process.argv.find((a) => a.endsWith('.html')) || 'index.html'
const out = path.join(__dirname, 'out')
fs.mkdirSync(out, { recursive: true })

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1300,
    height: 760,
    show: true,
    x: 20,
    y: 20,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs')
    }
  })
  const requests = []
  win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    requests.push(details.url)
    callback({})
  })
  win.webContents.on('console-message', (event) => console.log('[page]', event.message))
  ipcMain.handle('snap', async (_, name) => {
    const image = await win.webContents.capturePage()
    fs.writeFileSync(path.join(out, name + '.png'), image.toPNG())
  })
  ipcMain.handle('save', (_, name, bytes) => {
    const file = path.join(__dirname, '..', name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.from(bytes))
  })
  ipcMain.handle('done', (_, result) => {
    const external = requests.filter(
      (url) => !url.startsWith('file://') && !url.startsWith('devtools://')
    )
    result.requests = { total: requests.length, notFile: external }
    fs.writeFileSync(
      path.join(out, page.replace('.html', '') + '.json'),
      JSON.stringify(result, null, 2)
    )
    console.log(JSON.stringify(result, null, 2))
    // test:gpu: the engine as LiteRT has it, and every mode drew and ended as it should
    const golden = !result.golden || (result.golden.iou > 0.999 && result.golden.meanAbs < 0.001)
    const modes = (result.modes || []).every(
      (mode) => mode.states[0] === 'running' && mode.encoded > 0 && mode.cloneEnded === 'ended'
    )
    const ok = !result.error && golden && modes && external.length === 0
    if (!ok) console.error('bench: FAILED')
    app.exit(ok ? 0 : 1)
  })
  await win.loadFile(path.join(__dirname, page), { query: { seconds: String(seconds) } })
})
