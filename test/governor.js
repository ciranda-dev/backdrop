import test from 'brittle'
import { createGovernor, createCheck, percentile, STEP_DOWN_MS, CHECK_MS } from '../lib/governor.js'

test('percentiles', (t) => {
  t.is(percentile([], 50), null)
  t.is(percentile([5], 95), 5)
  t.is(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50), 5)
  t.is(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10)
})

function feed(governor, ms, from, to, every = 41.7) {
  let now = from
  for (; now < to; now += every) governor.record(typeof ms === 'function' ? ms(now) : ms, now)
  return now
}

test('fast frames: level 0, stats from the window', (t) => {
  const g = createGovernor()
  const end = feed(g, 6, 0, 3000)
  const stats = g.stats(end)
  t.is(stats.level, 0)
  t.is(stats.p50, 6)
  t.is(stats.p95, 6)
  t.ok(stats.fps > 23 && stats.fps < 25)
  t.is(g.failed, null)
})

test('slow frames step the level down, one per window, and never past 3', (t) => {
  const g = createGovernor()
  feed(g, STEP_DOWN_MS + 10, 0, 2500)
  t.is(g.level, 1)
  feed(g, STEP_DOWN_MS + 10, 2500, 20000)
  t.is(g.level, 3)
  t.is(g.failed, null, 'slow but over 12 fps is not a failure')
})

test('steady again: a level back up after 30 s', (t) => {
  const g = createGovernor()
  let now = feed(g, 40, 0, 2100)
  t.is(g.level, 1)
  now = feed(g, 8, now, now + 29000)
  t.is(g.level, 1)
  feed(g, 8, now, now + 3000)
  t.is(g.level, 0)
})

test('under 12 fps for 5 s fails; a fast frame in between forgives', (t) => {
  const g = createGovernor()
  let now = feed(g, 120, 0, 4000, 120)
  t.is(g.failed, null)
  now = feed(g, 5, now, now + 2500, 41.7)
  now = feed(g, 120, now, now + 4500, 120)
  t.is(g.failed, null, 'the clock started again')
  feed(g, 120, now, now + 1500, 120)
  t.is(g.failed, 'slow')
})

test('drops are counted, reset starts over', (t) => {
  const g = createGovernor()
  g.drop()
  g.drop()
  feed(g, 40, 0, 2600)
  t.is(g.stats(2600).dropped, 2)
  g.reset()
  t.is(g.level, 0)
})

test('the first check: a verdict after its time', (t) => {
  const check = createCheck({ durationMs: 2000 })
  t.absent(check.done(0))
  for (let now = 0; now <= 2000; now += 40) check.add(now < 1000 ? 8 : 12, now)
  t.ok(check.done(2000))
  const verdict = check.verdict()
  t.ok(verdict.ok)
  t.is(verdict.p95, 12)
  const slow = createCheck({ durationMs: 100 })
  slow.add(CHECK_MS + 1, 0)
  slow.add(CHECK_MS + 1, 100)
  t.absent(slow.verdict().ok)
})
