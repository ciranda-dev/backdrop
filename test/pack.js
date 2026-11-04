import test from 'brittle'
import {
  packTensor,
  unpackTensor,
  packConv,
  packDepthwise,
  packBias,
  tensorLayout
} from '../lib/pack.js'

test('a tensor goes into slices of four channels and back', (t) => {
  const shape = { h: 2, w: 3, c: 6 }
  const data = Float32Array.from({ length: 36 }, (_, i) => i + 1)
  const packed = packTensor(data, shape)
  t.alike(tensorLayout(shape), { width: 6, height: 2, slices: 2 })
  // pixel (0, 1): channels 0-3 at texel (1, 0), channels 4-5 at texel (1 + 3, 0)
  t.alike(Array.from(packed.data.slice(4, 8)), [7, 8, 9, 10])
  t.alike(Array.from(packed.data.slice(16, 20)), [11, 12, 0, 0])
  t.alike(Array.from(unpackTensor(packed.data, shape)), Array.from(data))
})

// The shader's arithmetic, done in JS: mat4(w0, w1, w2, w3) * v over the packed texels
function convByTexels(packed, input, inC, outC) {
  const out = new Float32Array(outC)
  const sin = Math.ceil(inC / 4)
  for (let os = 0; os < Math.ceil(outC / 4); os++) {
    for (let s = 0; s < sin; s++) {
      for (let j = 0; j < 4; j++) {
        const v = input[s * 4 + j] ?? 0
        const texel = (os * packed.width + s * 4 + j) * 4
        for (let k = 0; k < 4; k++)
          if (os * 4 + k < outC) out[os * 4 + k] += packed.data[texel + k] * v
      }
    }
  }
  return out
}

test('convolution weights pack so that four texels make the mat4 of a 1 × 1 convolution', (t) => {
  const inC = 6
  const outC = 5
  const weights = Float32Array.from({ length: outC * inC }, (_, i) => ((i * 7) % 11) - 5)
  const input = Float32Array.from({ length: inC }, (_, i) => i * 0.5 - 1)
  const expected = new Float32Array(outC)
  for (let o = 0; o < outC; o++)
    for (let i = 0; i < inC; i++) expected[o] += weights[o * inC + i] * input[i]
  const packed = packConv(weights, outC, 1, 1, inC)
  t.is(packed.width, 8)
  t.is(packed.height, 2)
  t.alike(Array.from(convByTexels(packed, input, inC, outC)), Array.from(expected))
})

test('depthwise weights and the bias', (t) => {
  const weights = Float32Array.from({ length: 2 * 2 * 5 }, (_, i) => i)
  const packed = packDepthwise(weights, 2, 2, 5)
  t.is(packed.width, 4)
  t.is(packed.height, 2)
  // tap (1, 0) is index 2; channel 4 sits in slice 1, lane 0
  t.is(packed.data[(1 * 4 + 2) * 4 + 0], weights[2 * 5 + 4])
  const bias = packBias(Float32Array.of(1, 2, 3, 4, 5), 5)
  t.alike(Array.from(bias.data), [1, 2, 3, 4, 5, 0, 0, 0])
  t.alike(Array.from(packBias(null, 2).data), [0, 0, 0, 0])
})
