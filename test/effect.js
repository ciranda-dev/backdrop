import test from 'brittle'
import { createBackdrop, BackdropError } from '../index.js'
import { MODEL } from './helpers.js'
import './fakes.js'

class Track {
  constructor(kind = 'video') {
    this.kind = kind
    this.readyState = 'live'
  }

  stop() {
    this.readyState = 'ended'
  }
}

class Worker {
  constructor() {
    this.posted = []
    this.terminated = false
    Worker.last = this
  }

  postMessage(message) {
    this.posted.push(message)
  }

  terminate() {
    this.terminated = true
  }

  emit(data) {
    this.onmessage({ data })
  }
}

globalThis.MediaStreamTrackProcessor = class {
  constructor({ track }) {
    this.track = track
    this.readable = { cancelled: false, cancel: async () => (this.readable.cancelled = true) }
  }
}
globalThis.MediaStreamTrackGenerator = class extends Track {
  constructor({ kind }) {
    super(kind)
    this.writable = {}
  }
}
globalThis.Worker = Worker

async function attach(options) {
  const backdrop = await createBackdrop({ model: MODEL })
  const camera = new Track()
  const effect = backdrop.attach(camera, options)
  const states = []
  effect.on('state', ({ state, reason }) => states.push(reason ? state + ':' + reason : state))
  await new Promise((resolve) => setImmediate(resolve))
  return { backdrop, camera, effect, worker: Worker.last, states }
}

function stopsOnItsOwn(t, { backdrop, effect, worker }) {
  t.is(effect.track.readyState, 'ended', 'the output track ended')
  t.absent(backdrop.effects.has(effect), 'the backdrop let it go')
  t.ok(
    worker.posted.some((message) => message.type === 'stop'),
    'the worker was told to stop'
  )
  return new Promise((resolve) => setTimeout(resolve, 1100)).then(() =>
    t.ok(worker.terminated, 'the worker was terminated')
  )
}

test('a failed effect stops as stop() does', async (t) => {
  const run = await attach({ stopSource: true })
  run.worker.emit({ type: 'state', state: 'running' })
  run.worker.emit({ type: 'state', state: 'failed', reason: 'slow' })
  t.is(run.effect.state, 'failed')
  t.alike(run.states, ['running', 'failed:slow'], 'no ended after failed')
  t.is(run.camera.readyState, 'ended', 'stopSource stopped the camera')
  const err = await run.effect.check().catch((err) => err)
  t.is(err.code, 'slow')
  await stopsOnItsOwn(t, run)
})

test('an effect that fails before its first frame rejects ready and stops', async (t) => {
  const run = await attach({ stopSource: true })
  run.worker.emit({ type: 'state', state: 'failed', reason: 'unsupported', message: null })
  const err = await run.effect.ready.catch((err) => err)
  t.ok(err instanceof BackdropError)
  t.is(err.code, 'unsupported')
  t.is(run.camera.readyState, 'ended', 'stopSource stopped the camera')
  await stopsOnItsOwn(t, run)
})

test('an effect whose camera ended stops as stop() does', async (t) => {
  const run = await attach({ stopSource: true })
  run.worker.emit({ type: 'state', state: 'running' })
  run.camera.stop()
  run.worker.emit({ type: 'state', state: 'ended', reason: null, message: null })
  t.alike(run.states, ['running', 'ended'])
  await stopsOnItsOwn(t, run)
})

test('check() rejects once the input ended', async (t) => {
  const { effect, worker } = await attach()
  worker.emit({ type: 'state', state: 'running' })
  const pending = effect.check({ durationMs: 10 })
  worker.emit({ type: 'state', state: 'ended', reason: null, message: null })
  const ended = await pending.catch((err) => err)
  t.is(ended.message, 'The background effect stopped')
  const err = await effect.check().catch((err) => err)
  t.ok(err instanceof BackdropError)
  t.is(err.code, 'ended')
})

test('stop() ends the effect once', async (t) => {
  const { backdrop, camera, effect, worker, states } = await attach()
  effect.track.stop()
  effect.stop()
  t.alike(states, ['ended:stopped'])
  t.is(camera.readyState, 'live', "the camera is the host's without stopSource")
  t.absent(backdrop.effects.has(effect))
  t.is(worker.posted.filter((message) => message.type === 'stop').length, 1)
  await t.exception(effect.ready, /stopped/)
})

test('without stopSource a failure leaves the camera to the host', async (t) => {
  const run = await attach()
  run.worker.emit({ type: 'state', state: 'failed', reason: 'broken', message: null })
  t.is(run.effect.track.readyState, 'ended')
  t.is(run.camera.readyState, 'live')
  const err = await run.effect.check().catch((err) => err)
  t.is(err.code, 'broken')
})

test('the worker answering stop() changes nothing', async (t) => {
  const { effect, worker, states } = await attach()
  effect.stop()
  worker.emit({ type: 'state', state: 'ended', reason: null, message: null })
  t.alike(states, ['ended:stopped'])
  const err = await effect.check().catch((err) => err)
  t.is(err.code, 'stopped')
})

test('destroy() stops every effect', async (t) => {
  const backdrop = await createBackdrop({ model: MODEL })
  const effects = [backdrop.attach(new Track()), backdrop.attach(new Track())]
  backdrop.destroy()
  t.is(backdrop.effects.size, 0)
  for (const effect of effects) t.is(effect.track.readyState, 'ended')
})

test('an effect stopped before it started lets go of the camera frames', async (t) => {
  const createImageBitmap = globalThis.createImageBitmap
  t.teardown(() => (globalThis.createImageBitmap = createImageBitmap))
  globalThis.createImageBitmap = () => new Promise(() => {})
  const backdrop = await createBackdrop({ model: MODEL })
  const effect = backdrop.attach(new Track(), { mode: 'image', image: {} })
  effect.stop()
  await new Promise((resolve) => setImmediate(resolve))
  t.ok(effect.processor.readable.cancelled)
})

test('a model that cannot be fetched rejects with a BackdropError', async (t) => {
  const fetch = globalThis.fetch
  t.teardown(() => (globalThis.fetch = fetch))
  const replies = [
    () => Promise.reject(new TypeError('Failed to fetch')),
    () => ({ status: 404 }),
    () => ({ ok: true, arrayBuffer: () => Promise.reject(new Error('aborted')) })
  ]
  for (const reply of replies) {
    globalThis.fetch = async () => reply()
    const model = 'https://example.com/model.tflite'
    const err = await createBackdrop({ model }).catch((err) => err)
    t.ok(err instanceof BackdropError)
    t.is(err.code, 'model')
  }
})

test('attach() refuses a track that ended', async (t) => {
  const backdrop = await createBackdrop({ model: MODEL })
  const camera = new Track()
  camera.stop()
  t.exception(() => backdrop.attach(camera), /has ended/)
  t.exception(() => backdrop.attach(new Track('audio')), /video track/)
  t.is(backdrop.effects.size, 0)
})
