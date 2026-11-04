// What the harness runs (bench/main.cjs): the GPU engine against LiteRT's output on the portrait
// (test/fixtures, see scripts/fixtures.js), the model alone timed, then each mode on a synthetic
// 640 × 360 camera at 24 fps for a few seconds, its output read and encoded as VP8 the way a
// call does, with the effect's own stats. No camera, no network.
import { createBackdrop, MODEL_URL } from '../index.js'
import { parseModel } from '../lib/tflite.js'
import { planModel } from '../lib/graph.js'
import { createContext } from '../lib/gpu/gl.js'
import { Engine } from '../lib/gpu/engine.js'
import { packTensor, unpackTensor } from '../lib/pack.js'
import { percentile } from '../lib/governor.js'

const seconds = Number(new URLSearchParams(location.search).get('seconds') || 10)
const log = (line) => {
  document.getElementById('log').textContent += line + '\n'
  console.log(line)
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const result = { ua: navigator.userAgent, seconds }

async function bytes(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(url + ': ' + response.status)
  return await response.arrayBuffer()
}

// 1. The engine against LiteRT
async function golden() {
  const plan = planModel(parseModel(new Uint8Array(await bytes(MODEL_URL))))
  const canvas = new OffscreenCanvas(16, 16)
  const gl = createContext(canvas)
  const dbg = gl.getExtension('WEBGL_debug_renderer_info')
  result.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  const started = performance.now()
  const engine = new Engine(gl, plan)
  while (!engine.ready()) await sleep(2)
  engine.check()
  result.engineInitMs = Math.round(performance.now() - started)
  let input
  let expected
  try {
    input = new Float32Array(await bytes('../test/fixtures/portrait/input.f32'))
    expected = new Float32Array(await bytes('../test/fixtures/portrait/mask.f32'))
  } catch {
    log('no portrait fixtures: run scripts/fixtures.js (skipping the golden check)')
  }
  if (input) {
    engine.write(packTensor(input, engine.inputShape))
    engine.run()
    const got = unpackTensor(engine.read(plan.output), engine.outputShape)
    let max = 0
    let sum = 0
    let inter = 0
    let union = 0
    for (let i = 0; i < got.length; i++) {
      const d = Math.abs(got[i] - expected[i])
      max = Math.max(max, d)
      sum += d
      const a = got[i] > 0.5
      const b = expected[i] > 0.5
      if (a && b) inter++
      if (a || b) union++
    }
    result.golden = {
      maxAbs: +max.toFixed(5),
      meanAbs: +(sum / got.length).toFixed(6),
      iou: +(inter / union).toFixed(5)
    }
    log('golden vs LiteRT: ' + JSON.stringify(result.golden))
  }
  // the model alone, each run waited for (readPixels of one pixel)
  const px = new Float32Array(4)
  const times = []
  gl.bindFramebuffer(gl.FRAMEBUFFER, engine.output.framebuffer)
  for (let i = 0; i < 240; i++) {
    const t = performance.now()
    engine.run()
    gl.bindFramebuffer(gl.FRAMEBUFFER, engine.output.framebuffer)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px)
    if (i >= 40) times.push(performance.now() - t)
  }
  result.modelOnly = {
    p50: +percentile(times, 50).toFixed(2),
    p95: +percentile(times, 95).toFixed(2),
    runs: times.length,
    passes: engine.passes.length
  }
  log('model alone: ' + JSON.stringify(result.modelOnly))
  engine.destroy()
}

// 2. A synthetic camera: the portrait in a busy room, moving a little, 640 × 360 at 24 fps
async function camera() {
  const canvas = document.getElementById('source')
  const g = canvas.getContext('2d')
  let photo = null
  try {
    photo = await createImageBitmap(
      new Blob([await bytes('../test/fixtures/portrait/portrait.jpg')])
    )
  } catch {}
  const t0 = performance.now()
  function draw() {
    const t = (performance.now() - t0) / 1000
    // the room: shelves of coloured books, a window, a lamp
    g.fillStyle = '#6b5b4a'
    g.fillRect(0, 0, 640, 360)
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `hsl(${(i * 47 + row * 90) % 360} 55% ${35 + ((i * 13) % 30)}%)`
        g.fillRect(i * 16, 40 + row * 80, 12, 60)
      }
    }
    g.fillStyle = '#cfe8ff'
    g.fillRect(480, 30, 130, 120)
    g.fillStyle = '#222'
    g.font = 'bold 28px system-ui'
    g.fillText('PRIVATE NOTE 4417', 30, 345)
    if (photo) {
      const h = 360 * (1.0 + 0.04 * Math.sin(t * 0.9))
      const w = (photo.width / photo.height) * h
      const x = 320 - w / 2 + 40 * Math.sin(t * 0.7)
      g.drawImage(photo, x, 360 - h + 10, w, h)
    } else {
      g.fillStyle = '#e0b090'
      g.beginPath()
      g.arc(320 + 40 * Math.sin(t), 150, 60, 0, Math.PI * 2)
      g.fill()
      g.fillRect(230 + 40 * Math.sin(t), 210, 180, 160)
    }
    requestAnimationFrame(draw)
  }
  draw()
  return canvas.captureStream(24).getVideoTracks()[0]
}

function picture() {
  const c = new OffscreenCanvas(1280, 720)
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, 0, 0, 720)
  grad.addColorStop(0, '#3a3f8f')
  grad.addColorStop(1, '#c78b6b')
  g.fillStyle = grad
  g.fillRect(0, 0, 1280, 720)
  return c.transferToImageBitmap()
}

// 3. Each mode, its output read and encoded as a call does
async function run(backdrop, source, mode) {
  const track = source.clone()
  const effect = backdrop.attach(track, {
    mode,
    image: mode === 'image' ? picture() : null,
    stopSource: true,
    gpuTiming: true
  })
  const video = document.getElementById('out')
  video.srcObject = new MediaStream([effect.track])
  const stats = []
  effect.on('stats', (s) => stats.push(s))
  const states = []
  effect.on('state', (s) => states.push(s.state + (s.reason ? ':' + s.reason : '')))
  const started = performance.now()
  await effect.ready
  const firstFrameMs = Math.round(performance.now() - started)
  // the call's path: a clone of the output, read and encoded as VP8
  const clone = effect.track.clone()
  const reader = new MediaStreamTrackProcessor({ track: clone }).readable.getReader()
  let encoded = 0
  let read = 0
  const encoder = new VideoEncoder({
    output: () => encoded++,
    error: (e) => log('encoder ' + e.message)
  })
  encoder.configure({
    codec: 'vp8',
    width: 640,
    height: 360,
    bitrate: 600000,
    framerate: 24,
    latencyMode: 'realtime'
  })
  ;(async () => {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      read++
      if (encoder.encodeQueueSize <= 2) encoder.encode(value)
      value.close()
    }
  })()
  const check = await effect.check({ durationMs: 2000 })
  await sleep(seconds * 1000 - 2000)
  await window.bench.snap('mode-' + mode)
  const last = stats.filter((s) => s.p95 !== null)
  const tail = last.slice(-Math.max(1, last.length - 2)) // the first seconds warm up
  const all = tail.map((s) => s.p95)
  const out = {
    mode,
    firstFrameMs,
    check,
    p50: last.length
      ? percentile(
          tail.map((s) => s.p50),
          50
        )
      : null,
    p95: last.length ? Math.max(...all) : null,
    p95median: last.length ? percentile(all, 50) : null,
    gpuP50: last.at(-1)?.gpuP50 ?? null,
    gpuP95: last.at(-1)?.gpuP95 ?? null,
    fps: last.at(-1)?.fps ?? null,
    level: last.at(-1)?.level ?? null,
    processed: last.at(-1)?.processed ?? null,
    dropped: last.at(-1)?.dropped ?? null,
    read,
    encoded,
    states
  }
  effect.stop()
  clone.stop()
  await sleep(300)
  out.statesAfterStop = states.slice()
  out.cloneEnded = clone.readyState
  encoder.close()
  log(JSON.stringify(out))
  return out
}

try {
  await golden()
  const source = await camera()
  const backdrop = await createBackdrop()
  result.modes = []
  for (const mode of ['light', 'strong', 'image', 'off'])
    result.modes.push(await run(backdrop, source, mode))
} catch (err) {
  result.error = err.stack || String(err)
  log('ERROR ' + result.error)
}
await window.bench.done(result)
