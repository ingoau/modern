import { toDate } from '../lib/weeks.ts'
import type { FeedEntry } from './feed'
import type { MediaDoc } from './types'

/** Android stores seen times rounded up to whole milliseconds, so allow for that when comparing. */
const ROUNDING = 0.001

/**
 * When a weekly photo was taken, in seconds. Android records this time, not the
 * upload time or the time of viewing, as the friend's seen point for the week.
 */
export function photoTime(m: Pick<MediaDoc, 'createdAt'>): number {
  const v: unknown = m.createdAt
  if (typeof v === 'number') return v
  const d = toDate(v)
  return d ? d.getTime() / 1000 : 0
}

/** Seen points are plain numbers of seconds; Android ignores any other value. */
export function seenTime(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

export const isUnseen = (m: Pick<MediaDoc, 'createdAt'>, seenAt: number) => photoTime(m) > seenAt + ROUNDING

/** The seen point to record once `item` has been shown, or null if a known point already covers it. */
export function nextSeenPoint(item: Pick<MediaDoc, 'createdAt'>, ...known: number[]): number | null {
  return isUnseen(item, Math.max(0, ...known)) ? photoTime(item) : null
}

/** Index of the first photo newer than `seenAt`, or -1 when every photo has been seen. */
export const firstUnseenIndex = (items: Pick<MediaDoc, 'createdAt'>[], seenAt: number) =>
  items.findIndex((m) => isUnseen(m, seenAt))

/** Keep the original row order, but recheck access and progress at each handoff. */
export function nextInWeek(
  queue: string[],
  from: number,
  entries: FeedEntry[],
  unseenOnly: boolean,
  seenAt: (uid: string) => number,
) {
  for (let pos = from; pos < queue.length; pos++) {
    const entry = entries.find((e) => e.uid === queue[pos])
    if (!entry || entry.locked || !entry.items.length) continue
    const index = firstUnseenIndex(entry.items, seenAt(entry.uid))
    if (unseenOnly && index < 0) continue
    return { entry, index: Math.max(0, index), pos }
  }
  return null
}
