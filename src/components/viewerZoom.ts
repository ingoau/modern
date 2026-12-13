/**
 * Helpers for the viewer's open and close animation: the photo grows out of the
 * thumbnail it was opened from, and shrinks back into it when the viewer closes.
 * Thumbnails mark themselves with `data-media-id`.
 */

const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
}

/**
 * The visible thumbnail for `mediaId` (preferring `fallback`, the control that opened the
 * viewer, or one inside it, when several show the same photo), else `fallback` if it shows a photo.
 */
export function findOrigin(mediaId: string, fallback?: Element | null): HTMLElement | null {
  const sel = `[data-media-id="${CSS.escape(mediaId)}"]`
  const own =
    fallback instanceof HTMLElement && fallback.isConnected
      ? fallback.matches(sel)
        ? fallback
        : fallback.querySelector<HTMLElement>(sel)
      : null
  if (own && !own.closest('.viewer') && onScreen(own)) return own
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    if (!el.closest('.viewer') && onScreen(el)) return el
  }
  if (fallback instanceof HTMLElement && fallback.isConnected && !fallback.closest('.viewer') && fallback.querySelector('img') && onScreen(fallback))
    return fallback
  return null
}

const radii = (el: Element) => {
  const cs = getComputedStyle(el)
  return [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(
    (v) => parseFloat(v) || 0,
  )
}

const clip = (y: number, x: number, r: number[]) =>
  `inset(${y}px ${x}px ${y}px ${x}px round ${r[0]}px ${r[1]}px ${r[2]}px ${r[3]}px)`

/** The clip of the photo at rest. */
export const restClip = (media: HTMLElement) => clip(0, 0, radii(media))

/**
 * The transform and clip that make `media`, measured at rest, cover `origin` the way an
 * `object-fit: cover` thumbnail shows it. Ancestors may be scaled (the drag-to-dismiss stage).
 */
export function coverOrigin(media: HTMLElement, origin: HTMLElement) {
  const r = media.getBoundingClientRect()
  const t = origin.getBoundingClientRect()
  // Screen pixels per layout pixel, from any scale on the photo's ancestors.
  const s = media.offsetWidth ? r.width / media.offsetWidth : 1
  const k = Math.max(t.width / r.width, t.height / r.height)
  const f = k * s
  return {
    x: (t.left + t.width / 2 - (r.left + r.width / 2)) / s,
    y: (t.top + t.height / 2 - (r.top + r.height / 2)) / s,
    scale: k,
    clipPath: clip(
      (r.height * k - t.height) / 2 / f,
      (r.width * k - t.width) / 2 / f,
      radii(origin).map((v) => v / f),
    ),
  }
}

/** Puts the photo back at rest (mid-flight, say) so it can be measured. */
export function atRest(media: HTMLElement) {
  media.style.transform = 'none'
  media.style.clipPath = ''
}

// Flights hiding each thumbnail: a closing and a reopening viewer can overlap.
const hidden = new WeakMap<HTMLElement, number>()

/** Hides the thumbnail while the photo is flying to or from it; returns the undo (safe to call twice). */
export function hideWhileFlying(el: HTMLElement) {
  hidden.set(el, (hidden.get(el) ?? 0) + 1)
  el.style.visibility = 'hidden'
  let undone = false
  return () => {
    if (undone) return
    undone = true
    const left = (hidden.get(el) ?? 1) - 1
    hidden.set(el, left)
    if (left <= 0) el.style.removeProperty('visibility')
  }
}

export const ZOOM_EASE = [0.2, 0.9, 0.1, 1] as const
