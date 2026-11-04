import test from 'brittle'
import { halfToFloat } from '../lib/fp16.js'

test('half floats widen exactly', (t) => {
  t.is(halfToFloat(0x0000), 0)
  t.is(halfToFloat(0x3c00), 1)
  t.is(halfToFloat(0xc000), -2)
  t.is(halfToFloat(0x3555), 0.333251953125)
  t.is(halfToFloat(0x7bff), 65504)
  t.is(halfToFloat(0x0001), 2 ** -24, 'smallest subnormal')
  t.is(halfToFloat(0x7c00), Infinity)
  t.is(halfToFloat(0xfc00), -Infinity)
  t.ok(Number.isNaN(halfToFloat(0x7e00)))
})
