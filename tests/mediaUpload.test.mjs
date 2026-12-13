import assert from 'node:assert/strict'
import test from 'node:test'
import { publishMedia } from '../src/data/mediaUpload.ts'

const blob = new Blob(['poster'], { type: 'image/webp' })
const file = new File(['clip'], 'clip.webm', { type: 'video/webm' })
const input = { blob, video: { file, durationSeconds: 4 } }

function fakeStorage() {
  const files = new Map()
  return {
    files,
    async upload(path, data, type) {
      files.set(path, { data, type })
    },
    async url(path) {
      return 'https://example.org/' + path
    },
    async remove(path) {
      files.delete(path)
    },
  }
}

test('successful posts keep their files and only videos add video fields', async () => {
  const storage = fakeStorage()
  const video = await publishMedia(storage, 'album/clip', input, async (data) => data)
  assert.deepEqual(video, {
    fullSizeURL: 'https://example.org/album/clip.webp',
    videoURL: 'https://example.org/album/clip.webm',
    videoDurationSeconds: 4,
  })
  assert.deepEqual(storage.files.get('album/clip.webm'), { data: file, type: 'video/webm' })
  const photo = await publishMedia(storage, 'week/photo', { blob }, async (data) => data)
  assert.deepEqual(photo, { fullSizeURL: 'https://example.org/week/photo.webp' })
  assert.equal(storage.files.size, 3)
})

test('a failed video upload removes its poster on every retry', async () => {
  const storage = fakeStorage()
  const upload = storage.upload
  storage.upload = async (path, data, type) => {
    if (data === file) throw new Error('upload failed')
    await upload(path, data, type)
  }
  for (const path of ['week/first', 'week/retry']) {
    await assert.rejects(publishMedia(storage, path, input, assert.fail), /upload failed/)
    assert.equal(storage.files.size, 0)
  }
})

test('a failed video URL lookup rolls back both files', async () => {
  const storage = fakeStorage()
  storage.url = async (path) => {
    if (path.endsWith('.webm')) throw new Error('URL failed')
    return path
  }
  await assert.rejects(publishMedia(storage, 'album/clip', input, assert.fail), /URL failed/)
  assert.equal(storage.files.size, 0)
})

test('a rejected document write attempts both deletes and preserves the original error', async () => {
  const storage = fakeStorage()
  const remove = storage.remove
  storage.remove = async (path) => {
    if (path.endsWith('.webp')) throw new Error('delete failed')
    await remove(path)
  }
  const publish = async () => { throw new Error('write failed') }
  await assert.rejects(publishMedia(storage, 'week/clip', input, publish), /write failed/)
  assert.deepEqual([...storage.files.keys()], ['week/clip.webp'])
})
