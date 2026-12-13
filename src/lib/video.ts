/** Use the same container extension in Storage and when saving a download. */
export function videoExtension(type: string, url = '') {
  switch (type.split(';')[0].trim().toLowerCase()) {
    case 'video/webm': return 'webm'
    case 'video/quicktime': return 'mov'
    case 'video/mp4': return 'mp4'
    case 'video/x-m4v': return 'm4v'
    case 'video/ogg': return 'ogv'
    case 'video/x-matroska': return 'mkv'
    case 'video/3gpp': return '3gp'
    default: return url.split(/[?#]/)[0].match(/\.(webm|mov|m4v|ogv|mkv|3gp)$/i)?.[1].toLowerCase() ?? 'mp4'
  }
}

function waitForVideo(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const done = () => finish()
    const fail = () => finish(new Error("Couldn't read that video."))
    const cancel = () => finish(signal.reason)
    const timer = setTimeout(() => finish(new Error('Timed out reading that video.')), 15_000)
    function finish(error?: Error) {
      clearTimeout(timer)
      video.removeEventListener(event, done)
      video.removeEventListener('error', fail)
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve()
    }
    video.addEventListener(event, done)
    video.addEventListener('error', fail)
    signal.addEventListener('abort', cancel)
  })
}

/** Seek a little way in to avoid a black first frame. Either stage can stall or fail. */
export async function loadPosterFrame(video: HTMLVideoElement, signal: AbortSignal) {
  await waitForVideo(video, 'loadeddata', signal)
  if (!video.videoWidth || !video.videoHeight) throw new Error("Couldn't read that video.")
  const duration = Number.isFinite(video.duration) ? video.duration : 0
  if (duration > 1) {
    video.currentTime = Math.min(1, duration / 2)
    await waitForVideo(video, 'seeked', signal)
  }
  return duration
}
