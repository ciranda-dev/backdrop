import test from 'brittle'
import crypto from 'crypto'
import fs from 'fs'
import { MODEL_SHA256, MODES } from '../index.js'
import { MODEL } from './helpers.js'

test('the shipped model is the one recorded (and in NOTICE)', (t) => {
  t.is(crypto.createHash('sha256').update(MODEL).digest('hex'), MODEL_SHA256)
  const notice = fs.readFileSync(new URL('../NOTICE', import.meta.url), 'utf8')
  t.ok(notice.includes(MODEL_SHA256))
})

test('the public modes', (t) => {
  t.alike(MODES, ['off', 'light', 'strong', 'image'])
  t.ok(Object.isFrozen(MODES))
})

test('the bundled pictures are small WebPs', (t) => {
  for (const name of ['mist', 'linen', 'lamp', 'dusk']) {
    const bytes = fs.readFileSync(new URL('../backgrounds/' + name + '.webp', import.meta.url))
    t.is(bytes.subarray(0, 4).toString(), 'RIFF')
    t.is(bytes.subarray(8, 12).toString(), 'WEBP')
    t.ok(bytes.length <= 150 * 1024)
  }
})
