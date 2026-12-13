import assert from 'node:assert/strict'
import test from 'node:test'
import { firstUnseenIndex, isUnseen, nextInWeek, nextSeenPoint, photoTime, seenTime } from '../src/data/seen.ts'

test('weekly photos are compared by when they were taken, not uploaded', () => {
  const photo = { createdAt: 100, uploadedAt: 500 }
  // Android set the seen point to this photo's capture time.
  assert.equal(isUnseen(photo, 100), false)
  assert.equal(isUnseen(photo, 99), true)
})

test('a seen point Android rounded up to whole milliseconds still covers the photo', () => {
  const photo = { createdAt: 1765000000.1234 }
  assert.equal(isUnseen(photo, 1765000000.124), false)
  assert.equal(isUnseen(photo, 1765000000.123), false)
  assert.equal(isUnseen({ createdAt: 1765000000.126 }, 1765000000.124), true)
})

test('only numeric seen points count, like on Android', () => {
  assert.equal(seenTime(12.5), 12.5)
  assert.equal(seenTime({ seconds: 12 }), 0)
  assert.equal(seenTime('12'), 0)
  assert.equal(seenTime(undefined), 0)
})

test('photo times accept seconds or Firestore timestamps', () => {
  assert.equal(photoTime({ createdAt: 42.5 }), 42.5)
  assert.equal(photoTime({ createdAt: { seconds: 42 } }), 42)
  assert.equal(photoTime({ createdAt: undefined }), 0)
})

test('showing a photo advances the seen point only forward', () => {
  const photos = [{ createdAt: 10 }, { createdAt: 20 }, { createdAt: 30 }]
  // First view records the photo's own capture time.
  assert.equal(nextSeenPoint(photos[1], 0), 20)
  // Swiping back to an earlier, already covered photo writes nothing.
  assert.equal(nextSeenPoint(photos[0], 20), null)
  // Showing the same photo again writes nothing.
  assert.equal(nextSeenPoint(photos[1], 20), null)
  // A point stored by another device further ahead wins over this session's.
  assert.equal(nextSeenPoint(photos[2], 20, 35), null)
  assert.equal(nextSeenPoint(photos[2], 20, 25), 30)
})

test('the first unseen photo is found after the seen point, or -1 when all are seen', () => {
  const items = [{ createdAt: 10 }, { createdAt: 20 }, { createdAt: 30 }]
  assert.equal(firstUnseenIndex(items, 0), 0)
  assert.equal(firstUnseenIndex(items, 15), 1)
  assert.equal(firstUnseenIndex(items, 20), 2)
  assert.equal(firstUnseenIndex(items, 30), -1)
  assert.equal(firstUnseenIndex([], 0), -1)
})

const week = (uid) => ({ uid, items: [{ createdAt: 10 }, { createdAt: 20 }] })

test('an unseen run follows the opening order, then stops before replays and my photos', () => {
  const queue = ['a', 'b', 'seen', 'me']
  const entries = ['b', 'a', 'me', 'seen'].map(week)
  const seenAt = (uid) => ({ a: 0, b: 10, seen: 20, me: Infinity })[uid]
  const first = nextInWeek(queue, 0, entries, true, seenAt)
  assert.equal(first.entry.uid, 'a')
  const second = nextInWeek(queue, first.pos + 1, entries, true, seenAt)
  assert.equal(second.entry.uid, 'b')
  assert.equal(second.index, 1)
  assert.equal(nextInWeek(queue, second.pos + 1, entries, true, seenAt), null)
})

test('a handoff skips missing, locked, empty and newly seen weeks', () => {
  const queue = ['a', 'gone', 'locked', 'empty', 'b']
  const entries = [week('a'), { ...week('locked'), locked: true }, { uid: 'empty', items: [] }, week('b')]
  assert.equal(nextInWeek(queue, 1, entries, true, () => 10).pos, 4)
  assert.equal(nextInWeek(queue, 1, entries, true, (uid) => uid === 'b' ? 20 : 0), null)
})

test('explicitly opening a seen week still starts a replay at the first photo', () => {
  const replay = nextInWeek(['seen'], 0, [week('seen')], false, () => 20)
  assert.equal(replay.index, 0)
})
