import test from 'brittle'
import { MODEL } from './helpers.js'

import { gpu } from './fakes.js'

const posted = []
let sent = 0
let sentAtStats = null
globalThis.postMessage = (message) => {
  if (message.type === 'stats' && sentAtStats === null) sentAtStats = sent
  posted.push(message)
}
globalThis.close = () => {}

const tick = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('frames received before the first composite are counted as dropped', async (t) => {
  gpu.linked = false
  await import('../lib/worker.js')
  const frame = () => ({ displayWidth: 640, displayHeight: 360, timestamp: 0, close() {} })
  const readable = new ReadableStream(
    {
      async pull(camera) {
        if (sent === 3) gpu.linked = true
        await tick(5)
        if (sentAtStats !== null || sent > 1000) return camera.close()
        sent++
        camera.enqueue(frame())
      }
    },
    { highWaterMark: 0 }
  )
  let output = 0
  const writable = new WritableStream({ write: () => output++ })
  const model = MODEL.buffer.slice(MODEL.byteOffset, MODEL.byteOffset + MODEL.byteLength)
  globalThis.onmessage({ data: { type: 'start', readable, writable, model, mode: 'light' } })
  const done = (message) => message.state === 'ended' || message.state === 'failed'
  while (!posted.some(done)) await tick(10)
  globalThis.onmessage({ data: { type: 'stop' } })

  t.absent(
    posted.find((message) => message.state === 'failed'),
    'the worker did not fail'
  )

  const stats = posted.find((message) => message.type === 'stats')
  t.ok(stats, 'stats were sent')
  t.ok(stats.dropped >= 3, 'the frames before the shaders linked were dropped')
  t.is(stats.processed, output, 'only composites went out')
  t.is(stats.processed + stats.dropped, sentAtStats, 'every frame read was counted')
})
