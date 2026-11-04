// The quality gallery (docs/quality): each test frame through the first pipeline ("before": the
// 3 × 3 bilateral upsample, no cleanup) and the current one ("after": CPU cleanup, colour guided
// filter, feathered edge), as input | mask | light | strong | picture, plus the time each takes
// and a short synthetic video. Run: electron bench/main.cjs gallery.html
import { parseModel } from '../lib/tflite.js'
import { planModel } from '../lib/graph.js'
import { createContext } from '../lib/gpu/gl.js'
import { Engine } from '../lib/gpu/engine.js'
import { Compositor } from '../lib/gpu/compositor.js'
import { percentile } from '../lib/governor.js'
import { MODEL_URL } from '../index.js'

const FRAMES = ['portrait', 'headset', 'curls', 'office', 'glasses']
const CONFIGS = {
  before: { refine: 'bilateral', cleanup: false, edge: [0.32, 0.68] },
  after: {}
}
const TILE = { w: 480, h: 270 }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const log = (line) => {
  document.getElementById('log').textContent += line + '\n'
  console.log(line)
}
const result = { configs: CONFIGS, timing: {} }

async function bitmap(url) {
  const response = await fetch(url)
  return await createImageBitmap(await response.blob())
}

async function save(name, canvas) {
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  await window.bench.save(name, new Uint8Array(await blob.arrayBuffer()))
}

function setup(bytes, options) {
  const canvas = new OffscreenCanvas(640, 360)
  const gl = createContext(canvas)
  const engine = new Engine(gl, planModel(parseModel(bytes)))
  const compositor = new Compositor(gl, engine, options)
  return { canvas, gl, engine, compositor }
}

async function ready(s) {
  while (!s.engine.ready() || !s.compositor.ready()) await sleep(2)
  s.engine.check()
  s.compositor.check()
}

// The frame drawn `times` times (the temporal smoothing and the cleanup's gate settle; a frame
// apart each, as a camera's are), then a copy of the canvas
async function draw(s, frame, mode, view = null, times = 6) {
  for (let i = 0; i < times; i++) {
    s.compositor.draw(frame, mode, 0, view)
    if (i < times - 1) await sleep(0)
  }
  return s.canvas.transferToImageBitmap()
}

// ms per frame as a call's worker spends it: upload, model, cleanup, refine, composite, waited
// for; a turn of the event loop between frames, as between a camera's
async function time(s, frame, mode, level = 0, runs = 160) {
  const px = new Uint8Array(4)
  const times = []
  const cpu = []
  for (let i = 0; i < runs + 20; i++) {
    const t = performance.now()
    s.compositor.draw(frame, mode, level)
    s.gl.readPixels(0, 0, 1, 1, s.gl.RGBA, s.gl.UNSIGNED_BYTE, px)
    new VideoFrame(s.canvas, { timestamp: i }).close()
    await sleep(0)
    if (i >= 20) {
      times.push(performance.now() - t)
      cpu.push(s.compositor.cleanupMs)
    }
  }
  return {
    p50: +percentile(times, 50).toFixed(2),
    p95: +percentile(times, 95).toFixed(2),
    cleanupP95: +percentile(cpu, 95).toFixed(2)
  }
}

const model = new Uint8Array(await (await fetch(MODEL_URL)).arrayBuffer())
const picture = await bitmap('../backgrounds/dusk.webp')
const setups = {}
for (const [name, options] of Object.entries(CONFIGS)) {
  setups[name] = setup(model, options)
  await ready(setups[name])
  setups[name].compositor.setImage(picture)
}

// 1. The gallery: one PNG per frame, before above after
for (const name of FRAMES) {
  const frame = await bitmap('../docs/quality/frames/' + name + '.png')
  const sheet = new OffscreenCanvas(TILE.w * 5 + 40, (TILE.h + 30) * 2 + 10)
  const g = sheet.getContext('2d')
  g.fillStyle = '#111'
  g.fillRect(0, 0, sheet.width, sheet.height)
  g.font = '16px system-ui'
  let row = 0
  for (const [config, s] of Object.entries(setups)) {
    s.compositor.reset()
    const tiles = [
      ['input', frame],
      ['mask', await draw(s, frame, 'light', 'mask')],
      ['light blur', await draw(s, frame, 'light')],
      ['strong blur', await draw(s, frame, 'strong')],
      ['picture (Dusk)', await draw(s, frame, 'image')]
    ]
    tiles.forEach(([label, image], column) => {
      const x = column * (TILE.w + 10)
      const y = row * (TILE.h + 40) + 26
      g.drawImage(image, x, y, TILE.w, TILE.h)
      g.fillStyle = '#ddd'
      g.fillText(config + ' · ' + label, x + 4, y - 8)
    })
    for (const [, image] of tiles.slice(1)) image.close()
    row++
  }
  await save('docs/quality/' + name + '.png', sheet)
  log('saved ' + name)
}

// 2. Time per option, on the busiest frame
const busy = await bitmap('../docs/quality/frames/curls.png')
for (const [config, s] of Object.entries(setups)) {
  for (const mode of ['light', 'strong', 'image']) {
    result.timing[config + ' ' + mode] = await time(s, busy, mode)
  }
}
for (const level of [1, 2, 3]) {
  result.timing['after light, level ' + level] = await time(setups.after, busy, 'light', level)
}
log(JSON.stringify(result.timing, null, 1))

// 3. The models alone (no drawing): the landscape model shipped and the square general one
async function modelOnly(bytes) {
  const gl = createContext(new OffscreenCanvas(16, 16))
  const engine = new Engine(gl, planModel(parseModel(bytes)))
  while (!engine.ready()) await sleep(2)
  engine.check()
  const px = new Float32Array(4)
  const times = []
  for (let i = 0; i < 220; i++) {
    const t = performance.now()
    engine.run()
    gl.bindFramebuffer(gl.FRAMEBUFFER, engine.output.framebuffer)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px)
    if (i >= 20) times.push(performance.now() - t)
  }
  engine.destroy()
  return {
    p50: +percentile(times, 50).toFixed(2),
    p95: +percentile(times, 95).toFixed(2),
    passes: engine.passes.length
  }
}
result.models = { landscape: await modelOnly(model) }
try {
  const general = new Uint8Array(
    await (await fetch('./out/selfie_segmentation.tflite')).arrayBuffer()
  )
  result.models.general = await modelOnly(general)
} catch (err) {
  log('no general model in bench/out: ' + err.message)
}
log(JSON.stringify(result.models))

// 4. A short synthetic video: the curls frame panned and zoomed for 4 s at 24 fps, input beside
// the result (light blur, then the picture), recorded as WebM
async function video() {
  const s = setups.after
  s.compositor.reset()
  const out = document.createElement('canvas')
  out.width = 1280
  out.height = 360
  const g = out.getContext('2d')
  const stream = out.captureStream(24)
  const recorder = new MediaRecorder(stream, {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 3000000
  })
  const chunks = []
  recorder.ondataavailable = (event) => chunks.push(event.data)
  recorder.start()
  const source = new OffscreenCanvas(640, 360)
  const sg = source.getContext('2d')
  const photo = await bitmap('../docs/quality/frames/curls.png')
  const times = []
  for (let i = 0; i < 96; i++) {
    const t = i / 24
    const zoom = 1.08 + 0.06 * Math.sin(t * 1.3)
    const dx = 30 * Math.sin(t * 0.9)
    const dy = 12 * Math.sin(t * 1.7)
    sg.drawImage(photo, -((zoom - 1) * 320) + dx, -((zoom - 1) * 180) + dy, 640 * zoom, 360 * zoom)
    const frame = new VideoFrame(source, { timestamp: i * 41666 })
    const started = performance.now()
    s.compositor.draw(frame, i < 48 ? 'light' : 'image', 0)
    const result = s.canvas.transferToImageBitmap()
    times.push(performance.now() - started)
    g.drawImage(frame, 0, 0)
    g.drawImage(result, 640, 0)
    frame.close()
    result.close()
    await sleep(41)
  }
  recorder.stop()
  await new Promise((resolve) => (recorder.onstop = resolve))
  const blob = new Blob(chunks, { type: 'video/webm' })
  await window.bench.save('docs/quality/video.webm', new Uint8Array(await blob.arrayBuffer()))
  return {
    frames: times.length,
    p50: +percentile(times, 50).toFixed(2),
    p95: +percentile(times, 95).toFixed(2)
  }
}
result.video = await video()
log('video ' + JSON.stringify(result.video))
await window.bench.done(result)
