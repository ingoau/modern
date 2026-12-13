import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { loadPosterFrame, videoExtension } from '../src/lib/video.ts'

function startFrame(duration = 5) {
  const video = Object.assign(new EventTarget(), { duration, videoWidth: 640, videoHeight: 480 })
  const controller = new AbortController()
  const result = loadPosterFrame(video, controller.signal)
  return { video, controller, result }
}

test('poster seeks at most a second in and skips the seek for short clips', async () => {
  for (const [duration, target] of [[5, 1], [1.5, 0.75], [0.5, undefined]]) {
    const { video, result } = startFrame(duration)
    video.dispatchEvent(new Event('loadeddata'))
    await Promise.resolve()
    assert.equal(video.currentTime, target)
    if (target) video.dispatchEvent(new Event('seeked'))
    assert.equal(await result, duration)
  }
})

test('a decode error during seeking rejects the read and releases listeners', async () => {
  const { video, controller, result } = startFrame()
  video.dispatchEvent(new Event('loadeddata'))
  await Promise.resolve()
  video.dispatchEvent(new Event('error'))
  await assert.rejects(result, /Couldn't read/)
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
  for (const event of ['loadeddata', 'error', 'seeked']) assert.equal(getEventListeners(video, event).length, 0)
})

test('dismissing the composer cancels an outstanding seek without affecting a new read', async () => {
  const first = startFrame()
  first.video.dispatchEvent(new Event('loadeddata'))
  await Promise.resolve()
  first.controller.abort()
  const second = startFrame(0.5)
  first.video.dispatchEvent(new Event('seeked'))
  second.video.dispatchEvent(new Event('loadeddata'))
  await assert.rejects(first.result, { name: 'AbortError' })
  assert.equal(await second.result, 0.5)
})

test('both loading and seeking time out if the browser stops sending events', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const seeking of [false, true]) {
    const { video, result } = startFrame()
    if (seeking) {
      video.dispatchEvent(new Event('loadeddata'))
      await Promise.resolve()
    }
    t.mock.timers.tick(15_000)
    await assert.rejects(result, /Timed out/)
  }
})

test('downloads use the response type, falling back to the URL for generic responses', () => {
  assert.equal(videoExtension('video/quicktime'), 'mov')
  assert.equal(videoExtension('video/webm; codecs=vp9'), 'webm')
  assert.equal(videoExtension('video/mp4', 'clip.webm'), 'mp4')
  assert.equal(videoExtension('application/octet-stream', 'media%2Fclip.MOV?alt=media'), 'mov')
})
