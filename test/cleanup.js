import test from 'brittle'
import { createCleaner, regions, GATE_KEEP, GATE_FILL } from '../lib/cleanup.js'

const W = 40
const H = 30

function canvas() {
  return new Uint8Array(W * H)
}

function rect(mask, x0, y0, x1, y1, value) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * W + x] = value
}

test('regions are 4-connected', (t) => {
  const inside = Uint8Array.of(1, 0, 1, 0, 1, 0, 1, 1, 1)
  const { labels, sizes } = regions(3, 3, inside)
  t.is(sizes.length, 3, 'diagonals do not connect')
  t.is(labels[1], -1)
  t.is(sizes[labels[6]], 4)
})

test('the person stays, a stray island and a faint blotch go', (t) => {
  const mask = canvas()
  rect(mask, 10, 5, 30, 30, 230) // the person, touching the bottom
  rect(mask, 2, 2, 5, 5, 220) // an island: strong but far smaller
  rect(mask, 33, 3, 39, 12, 110) // a blotch: never reaches HIGH
  const out = createCleaner(W, H)(mask, canvas())
  t.is(out[15 * W + 20], 230)
  t.is(out[3 * W + 3], 0, 'island dropped')
  t.is(out[5 * W + 35], 0, 'blotch dropped')
})

test('a weak edge connected to a strong core stays (hysteresis), with its soft values', (t) => {
  const mask = canvas()
  rect(mask, 10, 5, 30, 30, 230)
  rect(mask, 30, 10, 34, 30, 90) // a weak band attached to the person
  rect(mask, 34, 10, 35, 30, 40) // below LOW, but within GROW of the kept region
  const out = createCleaner(W, H)(mask, canvas())
  t.is(out[20 * W + 31], 90)
  t.is(out[20 * W + 34], 40, 'the soft edge right beside it is kept as the model gave it')
})

test('a small enclosed hole is filled, a big one or one open to the edge is not', (t) => {
  const mask = canvas()
  rect(mask, 5, 5, 35, 30, 230)
  rect(mask, 15, 12, 17, 14, 10) // 4 px hole
  rect(mask, 20, 10, 34, 20, 10) // a 140 px hole: more than HOLE_RATIO of the frame
  const out = createCleaner(W, H)(mask, canvas())
  t.is(out[12 * W + 15], 255, 'small hole filled')
  t.is(out[15 * W + 27], 0, 'big hole kept as background')
})

test('two people of similar size both stay', (t) => {
  const mask = canvas()
  rect(mask, 2, 10, 15, 30, 230)
  rect(mask, 25, 12, 37, 30, 230)
  const out = createCleaner(W, H)(mask, canvas())
  t.is(out[20 * W + 5], 230)
  t.is(out[20 * W + 30], 230)
})

test('nobody in the frame: everything is background', (t) => {
  const mask = canvas()
  rect(mask, 0, 0, W, H, 100)
  const out = createCleaner(W, H)(mask, canvas())
  t.ok(out.every((v) => v === 0))
})

test('the gate: dropped, kept or filled, grown wider', (t) => {
  const mask = canvas()
  rect(mask, 10, 5, 30, 30, 230)
  rect(mask, 15, 12, 17, 14, 10)
  rect(mask, 2, 2, 4, 4, 220)
  const out = createCleaner(W, H)(mask, canvas(), true)
  t.is(out[20 * W + 20], GATE_KEEP)
  t.is(out[20 * W + 33], GATE_KEEP, 'grown by GATE_GROW')
  t.is(out[20 * W + 35], 0)
  t.is(out[12 * W + 15], GATE_FILL)
  t.is(out[3 * W + 3], 0)
})
