import test from 'brittle'
import { gaussian, coverFit, BLUR, MODES } from '../lib/gpu/compositor.js'

test('Gaussian weights sum to one over both sides', (t) => {
  for (const sigma of [1, 2, 3.5]) {
    const w = gaussian(sigma)
    const sum = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0)
    t.ok(Math.abs(sum - 1) < 1e-9)
    t.is(w.length, Math.ceil(sigma * 3) + 1)
  }
})

test('a picture is cover-fitted, never stretched', (t) => {
  t.alike(coverFit(640, 360, 1280, 720), { scale: [1, 1], offset: [0, 0] })
  const tall = coverFit(640, 360, 1000, 1000)
  t.alike(tall.scale, [1, 0.5625])
  t.is(tall.offset[1], (1 - 0.5625) / 2)
  const wide = coverFit(640, 360, 2000, 500)
  t.is(wide.scale[0], 640 / 360 / 4)
})

test('the modes, and blur strengths as the plan sets them (≈ 4 px and ≈ 14 px at 640)', (t) => {
  t.alike(MODES, ['off', 'light', 'strong', 'image'])
  t.is(BLUR.light.sigma / BLUR.light.scale, 4)
  t.is(BLUR.strong.sigma / BLUR.strong.scale, 14)
})
