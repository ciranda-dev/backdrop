import test from 'brittle'
import { MODEL } from './helpers.js'

let linked = false

function fakeGL() {
  const constants = new Map()
  const gl = new Proxy(
    {},
    {
      get(target, name) {
        if (name in target || typeof name !== 'string') return target[name]
        if (/^[A-Z0-9_]+$/.test(name)) {
          if (!constants.has(name)) constants.set(name, constants.size + 1)
          return constants.get(name)
        }
        return () => ({})
      }
    }
  )
  return Object.assign(gl, {
    getExtension: () => gl,
    getProgramParameter: (program, name) => name !== gl.COMPLETION_STATUS_KHR || linked,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    isContextLost: () => false
  })
}

globalThis.OffscreenCanvas = class {
  addEventListener() {}
  getContext() {
    return fakeGL()
  }
}
globalThis.VideoFrame = class {
  close() {}
}
const posted = []
globalThis.postMessage = (message) => posted.push(message)
globalThis.close = () => {}

const tick = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('frames received before the first composite are counted as dropped', async (t) => {
  await import('../lib/worker.js')
  let camera
  const readable = new ReadableStream({ start: (controller) => (camera = controller) })
  const frame = () => ({ displayWidth: 640, displayHeight: 360, timestamp: 0, close() {} })
  let output = 0
  const writable = new WritableStream({ write: () => output++ })
  const model = MODEL.buffer.slice(MODEL.byteOffset, MODEL.byteOffset + MODEL.byteLength)
  globalThis.onmessage({ data: { type: 'start', readable, writable, model, mode: 'light' } })

  for (let i = 0; i < 3; i++) {
    camera.enqueue(frame())
    await tick(5)
  }
  linked = true
  await tick(20)
  let stats = null
  for (let i = 0; i < 200 && !stats; i++) {
    camera.enqueue(frame())
    await tick(10)
    stats = posted.find((message) => message.type === 'stats')
  }
  camera.close()
  globalThis.onmessage({ data: { type: 'stop' } })

  t.ok(stats, 'stats were sent')
  t.is(stats.dropped, 3, 'the three frames before the shaders linked')
  t.is(stats.processed, output, 'every other frame went out')
})
