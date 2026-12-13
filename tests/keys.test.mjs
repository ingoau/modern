import assert from 'node:assert/strict'
import test from 'node:test'
import { doubleModifier } from '../src/lib/keys.ts'

function tap(detect, key, time, duration = 60) {
  assert.equal(detect({ type: 'keydown', key, timeStamp: time }), false)
  return detect({ type: 'keyup', key, timeStamp: time + duration })
}

test('only the second release of two quick Command or Ctrl taps triggers hints', () => {
  for (const key of ['Meta', 'Control']) {
    const detect = doubleModifier()
    assert.equal(tap(detect, key, 0), false)
    assert.equal(tap(detect, key, 180), true)
    assert.equal(tap(detect, key, 300), false)
    assert.equal(tap(detect, key, 1000), false)
  }
})

test('chords, key repeats, held keys, mixed modifiers and blur cancel a double tap', () => {
  const detect = doubleModifier()
  tap(detect, 'Control', 0)
  assert.equal(tap(detect, 'Meta', 120), false)
  assert.equal(tap(detect, 'Meta', 240, 500), false)
  for (const event of [
    { key: 'k', metaKey: true },
    { key: 'Meta', repeat: true },
    { key: 'Meta', shiftKey: true },
    undefined,
  ]) {
    const check = doubleModifier()
    tap(check, 'Meta', 0)
    check({ type: 'keydown', key: 'Meta', timeStamp: 120 })
    check(event && { ...event, type: 'keydown', timeStamp: 140 })
    assert.equal(check({ type: 'keyup', key: 'Meta', timeStamp: 160 }), false)
    assert.equal(tap(check, 'Meta', 240), false)
  }
})

test('a Control release with Meta held does not count as a solo tap', () => {
  const detect = doubleModifier()
  tap(detect, 'Control', 0)
  detect({ type: 'keydown', key: 'Control', timeStamp: 100, ctrlKey: true })
  assert.equal(detect({ type: 'keyup', key: 'Control', timeStamp: 140, ctrlKey: false, metaKey: true }), false)
  assert.equal(tap(detect, 'Control', 220), false)
})
