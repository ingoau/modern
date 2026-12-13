import { videoExtension } from '../lib/video.ts'
import type { MediaDoc } from './types'

type MediaStorage = {
  upload: (path: string, blob: Blob, contentType: string) => Promise<unknown>
  url: (path: string) => Promise<string>
  remove: (path: string) => Promise<void>
}

export type MediaFiles = {
  /** The photo itself, or for a video its poster frame. */
  blob: Blob
  /** A video, uploaded as-is next to its poster frame. */
  video?: { file: File; durationSeconds: number }
}

type StoredMedia = Pick<MediaDoc, 'fullSizeURL' | 'videoURL' | 'videoDurationSeconds'>

/** Each post has a fresh path. Keep its files only once the media document is written. */
export async function publishMedia<T>(
  storage: MediaStorage,
  path: string,
  { blob, video }: MediaFiles,
  publish: (stored: StoredMedia) => Promise<T>,
) {
  const uploaded: string[] = []
  async function put(key: string, file: Blob, fallbackType: string) {
    await storage.upload(key, file, file.type || fallbackType)
    uploaded.push(key)
    return storage.url(key)
  }

  try {
    const stored: StoredMedia = { fullSizeURL: await put(`${path}.webp`, blob, 'image/webp') }
    if (video) {
      const { file, durationSeconds } = video
      stored.videoURL = await put(`${path}.${videoExtension(file.type)}`, file, 'video/mp4')
      stored.videoDurationSeconds = durationSeconds
    }
    return await publish(stored)
  } catch (error) {
    // Cleanup is best effort. A failed delete must not mask the original upload error.
    await Promise.allSettled(uploaded.map(async (key) => storage.remove(key)))
    throw error
  }
}
