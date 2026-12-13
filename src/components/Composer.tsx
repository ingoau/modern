import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { mediaRefOf, postComment, uploadToJournal, uploadToWeek } from '../data/api'
import { useUid, useWeekMedia } from '../data/hooks'
import type { MediaDoc } from '../data/types'
import { errorMessage } from '../lib/errors'
import { placeName } from '../lib/geocode'
import { useUI, toast } from '../lib/ui'
import { currentWeekId, weekIdOf, weekStart } from '../lib/weeks'
import { DraftViewer, type DraftPatch } from './DraftViewer'
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import { Thumb } from './Thumb'
import './composer.css'

type Draft = {
  key: string
  file: File
  preview: string
  capturedAt: Date
  latitude?: number
  longitude?: number
  /** Posted with the photo: the caption, then comments, like a live post's first comments. */
  caption: string
  comments: { key: string; text: string }[]
  /** The place name posted with the photo, from its GPS unless changed by hand. */
  location: string
  locationEdited?: boolean
  locating?: boolean
  status: 'idle' | 'uploading' | 'done' | 'error'
  error?: string
  /** The posted photo, so a retry only redoes its caption and comments. */
  media?: MediaDoc
  /** How many of the caption and comments are posted. */
  sent?: number
  /** The posted photo's id, so the week's live list doesn't show it twice. */
  mediaId?: string
  /** Set for a video: `file` is the video and `poster` its first frame, which is posted as the image. */
  video?: { durationSeconds: number; poster: Encoded }
}

type Encoded = { blob: Blob; width: number; height: number }

const MAX_EDGE = 2400
const MAX_FILES = 20

async function readExif(file: File) {
  try {
    const exifr = (await import('exifr')).default
    // latitude/longitude are computed from the raw GPS tags, so those must be picked too.
    const out = await exifr.parse(file, {
      gps: true,
      pick: ['DateTimeOriginal', 'CreateDate', 'GPSLatitude', 'GPSLatitudeRef', 'GPSLongitude', 'GPSLongitudeRef'],
    })
    const date: Date | undefined = out?.DateTimeOriginal ?? out?.CreateDate
    return {
      capturedAt: date instanceof Date && !isNaN(+date) ? date : new Date(file.lastModified),
      latitude: typeof out?.latitude === 'number' ? out.latitude : undefined,
      longitude: typeof out?.longitude === 'number' ? out.longitude : undefined,
    }
  } catch {
    return { capturedAt: new Date(file.lastModified) }
  }
}

/** Draws `source` scaled down to MAX_EDGE and re-encodes it as WebP (JPEG where WebP encoding is unsupported). */
async function encodeDrawable(source: CanvasImageSource, sourceWidth: number, sourceHeight: number): Promise<Encoded> {
  const scale = Math.min(1, MAX_EDGE / Math.max(sourceWidth, sourceHeight))
  const w = Math.round(sourceWidth * scale)
  const h = Math.round(sourceHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(source, 0, 0, w, h)
  let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.88))
  if (!blob || blob.type !== 'image/webp') blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9))
  if (!blob) throw new Error("Couldn't process that image.")
  return { blob, width: w, height: h }
}

async function encode(file: File) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    return await encodeDrawable(bmp, bmp.width, bmp.height)
  } finally {
    bmp.close()
  }
}

/** Reads a video's duration and encodes a frame a little way in as its poster image. */
async function videoPoster(file: File): Promise<{ durationSeconds: number; poster: Encoded }> {
  const url = URL.createObjectURL(file)
  try {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
    await new Promise<void>((ok, fail) => {
      video.addEventListener('loadeddata', () => ok(), { once: true })
      video.addEventListener('error', () => fail(new Error("Couldn't read that video.")), { once: true })
    })
    if (!video.videoWidth || !video.videoHeight) throw new Error("Couldn't read that video.")
    const durationSeconds = Number.isFinite(video.duration) ? video.duration : 0
    // The first frame is often black, so use one a moment in when the video is long enough.
    if (durationSeconds > 1) {
      await new Promise<void>((ok) => {
        video.addEventListener('seeked', () => ok(), { once: true })
        video.currentTime = Math.min(1, durationSeconds / 2)
      })
    }
    return { durationSeconds, poster: await encodeDrawable(video, video.videoWidth, video.videoHeight) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

let seq = 0

const sinceFmt = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' })

/** The posting screen, laid out like the app's "Add to Your Week": the week's strip, then a place to add photos. */
export function Composer() {
  const composer = useUI((s) => s.composer)
  const close = useUI((s) => s.closeComposer)
  const open = composer != null
  const albumId = composer?.albumId
  const uid = useUid()
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  // Read by the paste and drop handlers, which outlive a render.
  const busyRef = useRef(false)
  useEffect(() => {
    busyRef.current = busy
  }, [busy])
  const week = currentWeekId()
  // Photos already in this week, shown before the new ones like the app's composer strip.
  const { data: posted } = useWeekMedia(open && !albumId ? uid : null, week)

  const add = useCallback(async (files: Iterable<File>) => {
    // Photos added mid-upload would be dropped when the composer closes.
    if (busyRef.current) {
      toast('Wait for these photos to finish posting.')
      return
    }
    const list = [...files].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
    if (!list.length) return
    const next: Draft[] = []
    for (const file of list) {
      if (file.type.startsWith('video/')) {
        let video: Awaited<ReturnType<typeof videoPoster>>
        try {
          video = await videoPoster(file)
        } catch (err) {
          toast(errorMessage(err, "Couldn't read that video."), 'error')
          continue
        }
        next.push({
          key: `d${++seq}`,
          file,
          preview: URL.createObjectURL(video.poster.blob),
          status: 'idle',
          caption: '',
          comments: [],
          location: '',
          locating: false,
          capturedAt: new Date(file.lastModified),
          video: { durationSeconds: video.durationSeconds, poster: video.poster },
        })
        continue
      }
      const exif = await readExif(file)
      next.push({
        key: `d${++seq}`,
        file,
        preview: URL.createObjectURL(file),
        status: 'idle',
        caption: '',
        comments: [],
        location: '',
        locating: exif.latitude != null && exif.longitude != null,
        ...exif,
      })
    }
    // Posting may have started while the photos were being read.
    if (busyRef.current) {
      next.forEach((x) => URL.revokeObjectURL(x.preview))
      toast('Wait for these photos to finish posting.')
      return
    }
    setDrafts((d) => {
      // Keep what's already picked; only new photos past the limit are left out.
      const room = Math.max(0, MAX_FILES - d.length)
      if (next.length > room) {
        toast(`Up to ${MAX_FILES} photos at a time.`)
        next.slice(room).forEach((x) => URL.revokeObjectURL(x.preview))
      }
      // Capture order, so the strip and the posted week read oldest to newest.
      return [...d, ...next.slice(0, room)].sort((a, b) => +a.capturedAt - +b.capturedAt)
    })
  }, [])

  // Name the place each picked photo was taken, like the app does from its GPS.
  const looked = useRef(new Set<string>())
  useEffect(() => {
    for (const x of drafts) {
      if (!x.locating || looked.current.has(x.key) || x.latitude == null || x.longitude == null) continue
      looked.current.add(x.key)
      void placeName(x.latitude, x.longitude).then((name) =>
        setDrafts((ds) =>
          ds.map((d) =>
            d.key !== x.key ? d : { ...d, locating: false, location: d.locationEdited ? d.location : (name ?? '') },
          ),
        ),
      )
    }
  }, [drafts])

  // Paste images anywhere while the composer is open.
  useEffect(() => {
    if (!open) return
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) {
        e.preventDefault()
        add(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [open, add])

  // Files dropped onto the window (anywhere in the app) open the composer.
  useEffect(() => {
    const onDrop = (e: Event) => add((e as CustomEvent<File[]>).detail)
    window.addEventListener('modern:add-files', onDrop)
    return () => window.removeEventListener('modern:add-files', onDrop)
  }, [add])

  // The draft open in the draft viewer.
  const [viewing, setViewing] = useState<string | null>(null)

  function reset() {
    drafts.forEach((d) => URL.revokeObjectURL(d.preview))
    setDrafts([])
    setViewing(null)
  }

  function dismiss() {
    if (busy) return
    if (drafts.some((d) => d.status !== 'done') && drafts.length && !confirm('Any photos you picked will not be added.')) return
    reset()
    close()
  }

  const patch = (key: string, p: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)))
  const remove = (key: string) =>
    setDrafts((ds) => {
      const d = ds.find((x) => x.key === key)
      if (d) URL.revokeObjectURL(d.preview)
      return ds.filter((x) => x.key !== key)
    })

  async function post() {
    busyRef.current = true
    setBusy(true)
    setViewing(null)
    let ok = 0
    const queue = drafts.filter((d) => d.status !== 'done')
    for (const d of queue) {
      patch(d.key, { status: 'uploading', error: undefined })
      let media = d.media
      let sent = d.sent ?? 0
      try {
        if (!media) {
          // A place name still being looked up goes up with the photo, not after it.
          let location = d.location
          if (d.locating && !d.locationEdited && d.latitude != null && d.longitude != null) {
            // ...but only waits a moment for it.
            const late = new Promise<null>((r) => setTimeout(() => r(null), 3000))
            location = (await Promise.race([placeName(d.latitude, d.longitude), late])) ?? ''
          }
          const img = d.video ? d.video.poster : await encode(d.file)
          const payload = {
            ...img,
            capturedAt: d.capturedAt,
            latitude: d.latitude,
            longitude: d.longitude,
            locationName: location.trim() || undefined,
            video: d.video ? { file: d.file, durationSeconds: d.video.durationSeconds } : undefined,
          }
          media = albumId ? await uploadToJournal(albumId, payload) : await uploadToWeek(payload)
          patch(d.key, { media, mediaId: media.id })
        }
        const notes = [...(d.caption ? [d.caption] : []), ...d.comments.map((c) => c.text)]
        try {
          for (; sent < notes.length; sent++) {
            await postComment(mediaRefOf(media), notes[sent], media, sent === 0 && !!d.caption)
          }
        } catch (err) {
          throw new Error(`Photo posted, but ${sent === 0 && d.caption ? 'its caption' : 'a comment'} didn't send: ${errorMessage(err, 'try again')}`)
        }
        patch(d.key, { status: 'done', sent })
        ok++
      } catch (err) {
        patch(d.key, { status: 'error', sent, error: errorMessage(err, 'Upload failed') })
      }
    }
    setBusy(false)
    if (ok === queue.length) {
      toast(ok === 1 ? 'Photo posted' : `${ok} photos posted`)
      reset()
      close()
    } else if (ok) toast(`${ok} posted, ${queue.length - ok} failed`, 'error')
  }

  const pending = drafts.filter((d) => d.status !== 'done').length
  const failed = drafts.filter((d) => d.status === 'error')
  const memories = drafts.filter((d) => weekIdOf(d.capturedAt) !== week).length
  const postedNow = new Set(drafts.map((d) => d.mediaId))
  const existing = albumId ? [] : (posted ?? []).filter((m) => !postedNow.has(m.id))
  const choose = () => input.current?.click()
  const viewingIndex = drafts.findIndex((d) => d.key === viewing)
  const viewingDraft = viewingIndex >= 0 ? drafts[viewingIndex] : undefined

  return (
    <Sheet open={open} onClose={dismiss} width={720} bare>
      <div
        className={`composer ${over ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          add(e.dataTransfer.files)
        }}
      >
        <header className="cmp-head">
          <button className="icon-btn" onClick={dismiss} aria-label="Close" disabled={busy}>
            <Icon name="back" size={24} stroke={2} />
          </button>
          <h2 className="cmp-title">{albumId ? 'Add to Album' : 'Add to Your Week'}</h2>
          <motion.button
            className="cmp-post"
            disabled={!pending || busy}
            onClick={post}
            whileTap={{ scale: 0.92 }}
            aria-label={busy ? 'Posting' : pending > 1 ? `Post ${pending} photos` : 'Post'}
            title={pending > 1 ? `Post ${pending} photos` : 'Post'}
          >
            {busy ? <span className="cmp-spin" /> : <Icon name="check" size={26} stroke={2.4} />}
          </motion.button>
        </header>

        <input
          ref={input}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) add(e.target.files)
            e.target.value = ''
          }}
        />

        <div className="cmp-strip scroll-x">
          <div className="cmp-track">
            {existing.map((m) => (
              <span key={m.id} className="cmp-tile posted">
                <Thumb src={m.fullSizeURL} alt="" />
              </span>
            ))}
            <AnimatePresence initial={false}>
              {drafts.map((d) => (
                <motion.span
                  key={d.key}
                  layout
                  className={`cmp-tile ${d.status}`}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  title={d.error ?? (weekIdOf(d.capturedAt) !== week && !albumId ? 'Memory from an earlier week' : undefined)}
                >
                  <button
                    className="cmp-open"
                    onClick={() => setViewing(d.key)}
                    disabled={busy}
                    aria-label={`Open photo ${drafts.indexOf(d) + 1} to add a caption, comments or location`}
                  >
                    <img src={d.preview} alt="" draggable={false} />
                  </button>
                  {(d.caption || d.comments.length > 0) && (
                    <span className="cmp-has-notes" aria-hidden>
                      <Icon name="comment" size={12} stroke={2.2} />
                    </span>
                  )}
                  {d.video && (
                    <span className="cmp-play" aria-hidden>
                      <Icon name="play" size={14} stroke={2} />
                    </span>
                  )}
                  {d.status === 'uploading' && <span className="cmp-spin" />}
                  {d.status === 'done' && (
                    <span className="cmp-ok">
                      <Icon name="check" size={14} stroke={2.6} />
                    </span>
                  )}
                  {!albumId && weekIdOf(d.capturedAt) !== week && <span className="cmp-memory">Memory</span>}
                  {!busy && d.status !== 'done' && (
                    <button className="cmp-x" aria-label="Remove" onClick={() => remove(d.key)}>
                      <Icon name="close" size={12} stroke={2.6} />
                    </button>
                  )}
                </motion.span>
              ))}
            </AnimatePresence>
            {drafts.length < MAX_FILES && !busy && (
              <button className="cmp-tile add" onClick={choose} aria-label="Add photos">
                <Icon name="plus" size={30} stroke={2} />
              </button>
            )}
          </div>
        </div>
        {failed.length > 0 && (
          <p className="cmp-error">
            {failed.length === 1 ? failed[0].error : `${failed.length} photos failed to upload.`} Press ✓ to try again.
          </p>
        )}

        <button className="cmp-drop" onClick={choose} disabled={busy}>
          <motion.span className="cmp-drop-icon" animate={over ? { scale: 1.12, rotate: -4 } : { scale: 1, rotate: 0 }}>
            <Icon name="image" size={30} stroke={1.4} />
          </motion.span>
          <b>{albumId ? 'Drop photos here' : `Photos taken since ${sinceFmt.format(weekStart(week))}`}</b>
          <span className="muted">
            Drop them here, paste, or <u>choose from your computer</u>
          </span>
          {!albumId && (
            <span className="cmp-note muted">
              {memories > 0
                ? `${memories === drafts.length ? 'These were' : `${memories} of these were`} taken before this week and will appear as memories.`
                : 'Photos from earlier weeks are shared as memories.'}
            </span>
          )}
        </button>
      </div>
      <AnimatePresence>
        {open && viewingDraft && (
          <DraftViewer
            key="draft-viewer"
            draft={{
              key: viewingDraft.key,
              preview: viewingDraft.preview,
              capturedAt: viewingDraft.capturedAt,
              memory: !albumId && weekIdOf(viewingDraft.capturedAt) !== week,
              caption: viewingDraft.caption,
              comments: viewingDraft.comments,
              location: viewingDraft.location,
              locating: !!viewingDraft.locating,
              locked: busy || viewingDraft.status === 'done' || !!viewingDraft.media,
            }}
            index={viewingIndex}
            count={drafts.length}
            onChange={(p: DraftPatch) => patch(viewingDraft.key, p)}
            onRemove={() => {
              const next = drafts[viewingIndex + 1] ?? drafts[viewingIndex - 1]
              remove(viewingDraft.key)
              setViewing(next?.key ?? null)
            }}
            onStep={(delta) => {
              const next = drafts[viewingIndex + delta]
              if (next) setViewing(next.key)
            }}
            onClose={() => setViewing(null)}
          />
        )}
      </AnimatePresence>
    </Sheet>
  )
}
