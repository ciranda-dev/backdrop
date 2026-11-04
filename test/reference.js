import test from 'brittle'
import { runPlan, resizeCoords } from '../lib/reference.js'
import { shipped, synthetic, fixture, maxAbs } from './helpers.js'

test('the CPU reference matches LiteRT on the synthetic input (test/fixtures, scripts/oracle.py)', (t) => {
  const bytes = fixture('synthetic-mask.u16')
  const expected = new Float32Array(144 * 256)
  for (let i = 0; i < expected.length; i++) expected[i] = bytes.readUInt16LE(i * 2) / 65535
  const out = runPlan(shipped().plan, synthetic())
  const diff = maxAbs(out, expected)
  t.ok(diff < 1e-4, 'max difference ' + diff)
})

test('the CPU reference matches LiteRT on the portrait, when fetched', (t) => {
  const input = fixture('portrait/input.f32')
  const mask = fixture('portrait/mask.f32')
  if (!input || !mask) {
    t.comment('no portrait fixtures: node scripts/fixtures.js && python scripts/oracle.py portrait')
    t.pass()
    return
  }
  const f32 = (b) => new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4)
  const out = runPlan(shipped().plan, f32(input))
  t.ok(maxAbs(out, f32(mask)) < 1e-4)
})

const step = (fields) => ({ act: null, ...fields })

test('a convolution by hand', (t) => {
  // 1 × 3 × 3 × 1 input, a 2 × 2 kernel of ones, stride 1, VALID, bias 0.5
  const plan = {
    input: 0,
    output: 1,
    shapes: new Map([
      [0, { h: 3, w: 3, c: 1 }],
      [1, { h: 2, w: 2, c: 1 }]
    ]),
    steps: [
      step({
        kind: 'conv',
        input: 0,
        output: 1,
        weights: Float32Array.of(1, 1, 1, 1),
        bias: Float32Array.of(0.5),
        kh: 2,
        kw: 2,
        strideH: 1,
        strideW: 1,
        dilationH: 1,
        dilationW: 1,
        padTop: 0,
        padLeft: 0
      })
    ]
  }
  const out = runPlan(plan, Float32Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9))
  t.alike(Array.from(out), [12.5, 16.5, 24.5, 28.5])
})

test('a transpose convolution spreads each pixel over its kernel', (t) => {
  const plan = {
    input: 0,
    output: 1,
    shapes: new Map([
      [0, { h: 1, w: 2, c: 1 }],
      [1, { h: 2, w: 4, c: 1 }]
    ]),
    steps: [
      step({
        kind: 'tconv',
        input: 0,
        output: 1,
        weights: Float32Array.of(1, 2, 3, 4),
        bias: Float32Array.of(0),
        kh: 2,
        kw: 2,
        strideH: 2,
        strideW: 2,
        padTop: 0,
        padLeft: 0
      })
    ]
  }
  const out = runPlan(plan, Float32Array.of(1, 10))
  t.alike(Array.from(out), [1, 2, 10, 20, 3, 4, 30, 40])
})

test('resize coordinates follow TFLite with half pixel centres', (t) => {
  t.alike(resizeCoords(0, 9, 18, false, true), { lower: 0, upper: 0, t: -0.25 })
  t.alike(resizeCoords(1, 9, 18, false, true), { lower: 0, upper: 1, t: 0.25 })
  t.alike(resizeCoords(17, 9, 18, false, true), { lower: 8, upper: 8, t: 0.25 })
  t.alike(resizeCoords(3, 4, 8, false, false), { lower: 1, upper: 2, t: 0.5 })
  t.alike(resizeCoords(7, 4, 8, true, false), { lower: 3, upper: 3, t: 0 })
})
