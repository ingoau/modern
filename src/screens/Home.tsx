import { motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { Thumb } from '../components/Thumb'
import { WeekStrip, type StripItem } from '../components/WeekStrip'
import { markWeekSeen } from '../data/api'
import type { FeedEntry } from '../data/feed'
import { firstUnseenIndex, isUnseen, nextInWeek, nextSeenPoint, seenTime } from '../data/seen'
import {
  seenKey,
  useFeed,
  useFriendGroups,
  useProfileWeeks,
  useSeenState,
  useUid,
  useUser,
  useWeekMedia,
} from '../data/hooks'
import type { MediaDoc } from '../data/types'
import { navHints } from '../lib/keys'
import { toast, useUI } from '../lib/ui'
import { useDragScroll } from '../lib/useDragScroll'
import { DAY_SHORT, currentWeekId, dayIndex, parseWeekId, shiftWeek, toDate, weekNumber, weekRangeLabel } from '../lib/weeks'
import './home.css'

export function toStrip(items: MediaDoc[]): StripItem[] {
  return items.map((m) => {
    const d = toDate(m.memoryType ? m.uploadedAt : m.createdAt)
    return {
      id: m.id,
      url: m.fullSizeURL,
      label: d ? DAY_SHORT[dayIndex(d)] : undefined,
      isVideo: !!m.videoURL,
    }
  })
}

/** Home shows this week and the three before it, like the app. */
const PAGES = 4
const AGO = ['', 'Last week', 'Two weeks ago', 'Three weeks ago']
const isWeekId = (w: string | null): w is string => !!w && /^\d{4}_\d{2}$/.test(w)

/**
 * Like the app, Home is a vertical, snapping pager of weeks. Each week shows your
 * strip and a horizontal row of everyone's week cards.
 */
export function Home() {
  const [params, setParams] = useSearchParams()
  const thisWeek = currentWeekId()
  const weeks = useMemo(() => Array.from({ length: PAGES }, (_, i) => shiftWeek(thisWeek, -i)), [thisWeek])
  const rawWeek = params.get('week')
  // Ignore malformed or future ?week= values; an older week opens on the oldest page.
  const requested = isWeekId(rawWeek) && rawWeek <= thisWeek ? (rawWeek < weeks[PAGES - 1] ? weeks[PAGES - 1] : rawWeek) : thisWeek
  const needed = weeks.indexOf(requested) + 1
  const [active, setActive] = useState(() => needed - 1)
  // Pages mount their data once they come near the screen, then stay mounted.
  const [mounted, setMounted] = useState(() => new Set([needed - 2, needed - 1, needed]))
  const pager = useRef<HTMLDivElement>(null)
  // The week this page last wrote to the URL, so its own updates don't scroll it again.
  const shown = useRef(requested)
  // The page a scroll started here is heading for; pages passed on the way don't touch the URL.
  const target = useRef<number | null>(null)
  const setParamsRef = useRef(setParams)
  useEffect(() => {
    setParamsRef.current = setParams
  })

  const scrollToPage = useCallback((i: number, smooth = true) => {
    const el = pager.current?.children[i] as HTMLElement | undefined
    if (!el) return
    target.current = smooth ? i : null
    el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'instant' })
    // Already there, so no scroll event will clear the target.
    window.setTimeout(() => {
      if (target.current === i) target.current = null
    }, 1000)
  }, [])

  /** The index of the page under the pager's centre line. */
  const pageAtCentre = useCallback(() => {
    const root = pager.current
    if (!root) return -1
    const mid = root.getBoundingClientRect().top + root.clientHeight / 2
    return Array.from(root.children).findIndex((c) => {
      const r = c.getBoundingClientRect()
      return r.top <= mid && r.bottom > mid
    })
  }, [])

  // Open on the requested week.
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    scrollToPage(weeks.indexOf(requested), false)
  }, [weeks, requested, scrollToPage])

  // Rewrite a ?week= that doesn't name one of the pages to the page it opened on.
  useEffect(() => {
    if (rawWeek !== null && rawWeek !== requested) setParamsRef.current(requested === thisWeek ? {} : { week: requested }, { replace: true })
  }, [rawWeek, requested, thisWeek])

  // Follow ?week= changes made elsewhere (deep links, shortcuts, history).
  useEffect(() => {
    if (requested === shown.current) return
    shown.current = requested
    scrollToPage(weeks.indexOf(requested))
  }, [requested, weeks, scrollToPage])

  /** Mirror page `i` in the URL. */
  const showPage = useCallback(
    (i: number) => {
      const w = weeks[i]
      if (!w || w === shown.current) return
      shown.current = w
      setParamsRef.current(w === thisWeek ? {} : { week: w }, { replace: true })
    },
    [weeks, thisWeek],
  )

  // The page under the pager's centre line is the active one.
  useEffect(() => {
    const root = pager.current
    if (!root) return
    const io = new IntersectionObserver(
      (list) => {
        for (const e of list) {
          if (!e.isIntersecting) continue
          const i = Array.prototype.indexOf.call(root.children, e.target)
          if (i < 0) continue
          setActive(i)
          setMounted((m) => (m.has(i - 1) && m.has(i) && m.has(i + 1) ? m : new Set([...m, i - 1, i, i + 1])))
          if (target.current !== null && target.current !== i) continue
          target.current = null
          showPage(i)
        }
      },
      { root, rootMargin: '-50% 0px -50% 0px', threshold: 0 },
    )
    for (const c of Array.from(root.children)) io.observe(c)

    // Once scrolling stops, stop waiting for any target and show where the scroll landed.
    let timer = 0
    const settle = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        target.current = null
        const i = pageAtCentre()
        if (i >= 0) showPage(i)
      }, 150)
    }
    root.addEventListener('scroll', settle, { passive: true })
    return () => {
      io.disconnect()
      clearTimeout(timer)
      root.removeEventListener('scroll', settle)
    }
  }, [showPage, pageAtCentre])

  /** Step `delta` weeks from page `from` (default: where the pager is heading): -1 is the week before. */
  const step = useRef<(delta: number, from?: number) => void>(() => {})
  useEffect(() => {
    step.current = (delta: number, from?: number) => {
      const i = (from ?? target.current ?? active) - delta
      if (i >= 0 && i < weeks.length) scrollToPage(i)
    }
  })
  // Brackets step through weeks. Zero returns directly to this week, even mid-scroll.
  useEffect(() => {
    const onWeek = (e: Event) => {
      const delta = (e as CustomEvent<number>).detail
      if (delta === 0) scrollToPage(0)
      else step.current(delta)
    }
    window.addEventListener('modern:week', onWeek)
    return () => window.removeEventListener('modern:week', onWeek)
  }, [scrollToPage])

  return (
    <div className="home-pager" ref={pager}>
      {weeks.map((w, i) => (
        <WeekPage
          key={w}
          weekId={w}
          index={i}
          active={i === active}
          live={mounted.has(i)}
          isLast={i === weeks.length - 1}
          onStep={(delta) => step.current(delta, i)}
          onToday={() => scrollToPage(0)}
        />
      ))}
    </div>
  )
}

function WeekPage({
  weekId,
  index,
  active,
  live,
  isLast,
  onStep,
  onToday,
}: {
  weekId: string
  index: number
  active: boolean
  live: boolean
  isLast: boolean
  onStep: (delta: number) => void
  onToday: () => void
}) {
  const uid = useUid()
  const isCurrent = index === 0
  // One page-level heading: later weeks use h2.
  const Title = isCurrent ? 'h1' : 'h2'
  const openViewer = useUI((s) => s.openViewer)
  const openComposer = useUI((s) => s.openComposer)
  const { data: mine, loading: mineLoading } = useWeekMedia(live ? uid : null, weekId)
  const { accepted, loading: friendsLoading } = useFriendGroups()
  const { data: seen } = useSeenState()

  const visibleFriends = useMemo(() => (live ? accepted.filter((f) => !f.hasMutedInFeed).map((f) => f.id) : []), [accepted, live])
  const mutedCount = accepted.length - accepted.filter((f) => !f.hasMutedInFeed).length
  const feed = useFeed(visibleFriends, weekId)

  // A seen transaction can still be in flight when the viewer closes. Use the
  // same progress for card badges, the U shortcut and the next handoff.
  const [marked, setMarked] = useState(() => new Map<string, number>())
  const seenAt = useCallback((friend: string) => {
    if (!uid || friend === uid) return Infinity
    const k = seenKey(weekId, uid, friend)
    return Math.max(seenTime(seen?.[k]), marked.get(k) ?? 0)
  }, [marked, seen, uid, weekId])

  const entries = useMemo(() => {
    const list = Object.values(feed).filter((e) => e.items.length > 0 || e.locked)
    // Your own week is a card in the row too, like the app.
    if (uid && mine?.length) list.push({ uid, items: mine, locked: false, loading: false })
    const latest = (e: FeedEntry) => Math.max(0, ...e.items.map((m) => m.uploadedAt ?? 0))
    return list
      .map((e) => {
        const t = seenAt(e.uid)
        return {
          ...e,
          unseen: e.items.filter((m) => isUnseen(m, t)).length,
          firstUnseen: firstUnseenIndex(e.items, t),
          latest: latest(e),
        }
      })
      .sort((a, b) => {
        if (a.locked !== b.locked) return a.locked ? 1 : -1
        if (!!a.unseen !== !!b.unseen) return a.unseen ? -1 : 1
        return b.latest - a.latest
      })
  }, [feed, mine, seenAt, uid])

  const feedLoading = !live || friendsLoading || Object.values(feed).some((e) => e.loading)
  const lockedAny = entries.some((e) => e.locked)
  // Keep the opening order. Check friends still loading last, if they are ready by then.
  const queue = useMemo(() => [
    ...entries.filter((e) => !e.locked && e.items.length).map((e) => e.uid),
    ...Object.values(feed).filter((e) => e.loading && !e.items.length).map((e) => e.uid),
  ], [entries, feed])

  // Latest entries and seen state, so a viewer that runs on to the next person uses fresh data.
  const latestRef = useRef({ entries, seenAt })
  useLayoutEffect(() => {
    latestRef.current = { entries, seenAt }
  }, [entries, seenAt])

  // Starting on a seen card is a deliberate replay. Starting on an unseen
  // card should never run into replays as the live row reorders itself.
  const openPeople = useCallback(
    (start: number, unseenOnly: boolean) => {
      const open = (from: number) => {
        const { entries, seenAt } = latestRef.current
        const next = nextInWeek(queue, from, entries, unseenOnly, seenAt)
        if (!next) {
          if (from === start) return toast('No unseen photos this week')
          return useUI.getState().closeViewer()
        }
        const { entry, index, pos } = next
        const own = entry.uid === uid
        openViewer({
          items: entry.items,
          index,
          context: `Week ${weekNumber(weekId)}`,
          // Like Android, advance the seen point photo by photo and never move it back.
          onShow: (item) => {
            if (!uid || own) return
            const k = seenKey(weekId, uid, entry.uid)
            const at = nextSeenPoint(item, latestRef.current.seenAt(entry.uid))
            if (at === null) return
            setMarked((prev) => new Map(prev).set(k, at))
            markWeekSeen(weekId, entry.uid, at).catch(() => {
              setMarked((prev) => {
                if (prev.get(k) !== at) return prev
                const next = new Map(prev)
                next.delete(k)
                return next
              })
            })
          },
          onEnd: () => open(pos + 1),
        })
      }
      open(start)
    },
    [openViewer, queue, uid, weekId],
  )

  const firstNew = entries.find((e) => !e.locked && e.unseen > 0)
  useEffect(() => {
    if (!active) return
    const play = () => {
      if (firstNew) openPeople(0, true)
      else toast(feedLoading ? 'Photos are still loading' : 'No unseen photos this week')
    }
    window.addEventListener('modern:unseen', play)
    return () => window.removeEventListener('modern:unseen', play)
  }, [active, firstNew, feedLoading, openPeople])

  const { ref: rowRef, edges, scrollBy, update } = useDragScroll<HTMLDivElement>()
  // Cards arrive and re-sort as friends' weeks load, and scroll snapping keeps whichever card
  // it last snapped to in view (often your own, which loads first). Until you scroll the row
  // yourself, keep it at the start.
  const rowTouched = useRef(false)
  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const touch = () => (rowTouched.current = true)
    const opts = { passive: true }
    const events = ['pointerdown', 'wheel', 'touchstart', 'keydown', 'focusin'] as const
    for (const t of events) el.addEventListener(t, touch, opts)
    return () => {
      for (const t of events) el.removeEventListener(t, touch)
    }
  }, [rowRef])
  const order = entries.map((e) => e.uid).join()
  useLayoutEffect(() => {
    const el = rowRef.current
    if (el && !rowTouched.current && el.scrollLeft !== 0) el.scrollLeft = 0
    update()
  }, [order, rowRef, update])

  return (
    <section className="home-week" aria-label={`Week ${weekNumber(weekId)}`}>
      <header className="home-head">
        <div className="home-title-row">
          <Title className="display home-title">Week {weekNumber(weekId)}</Title>
          <div className="home-weeknav">
            <button
              className="icon-btn"
              onClick={() => onStep(-1)}
              disabled={isLast}
              aria-label="Previous week"
              aria-keyshortcuts="["
              title="Previous week ([)"
              style={{ opacity: isLast ? 0.25 : 1 }}
            >
              <Icon name="chevron-left" size={22} stroke={2} />
            </button>
            <button
              className="icon-btn"
              onClick={() => onStep(1)}
              disabled={isCurrent}
              aria-label="Next week"
              aria-keyshortcuts="]"
              title="Next week (])"
              style={{ opacity: isCurrent ? 0.25 : 1 }}
            >
              <Icon name="chevron-right" size={22} stroke={2} />
            </button>
          </div>
          {AGO[index] && <span className="home-ago">{AGO[index]}</span>}
          {isCurrent && (
            <div className="home-head-actions">
              <Link to="/albums" className="icon-btn home-mobile-only" aria-label="Albums" data-shortcut={navHints['/albums']}>
                <Icon name="book" size={26} />
              </Link>
              <Link to="/messages" className="icon-btn home-mobile-only" aria-label="Messages" data-shortcut={navHints['/messages']}>
                <Icon name="chat" size={26} />
              </Link>
            </div>
          )}
        </div>
        <p className="home-range">
          {weekRangeLabel(weekId)}
          {!isCurrent && (
            <button className="home-today" onClick={onToday} aria-keyshortcuts="0">
              Back to this week
            </button>
          )}
        </p>
      </header>

      <div className="home-mine">
        {!live || mineLoading ? (
          <div className="home-strip-skel">
            {[0, 1, 2].map((i) => (
              <span key={i} className="skel" />
            ))}
          </div>
        ) : (
          <WeekStrip
            items={toStrip(mine ?? [])}
            size="lg"
            onOpen={(i) => openViewer({ items: mine ?? [], index: i, context: `Week ${weekNumber(weekId)}` })}
            onAdd={isCurrent ? () => openComposer() : undefined}
            emptyText="You didn't post this week"
          />
        )}
        {isCurrent && live && <OnThisWeek uid={uid} weekId={weekId} />}
      </div>

      {lockedAny && isCurrent && !(mine?.length ?? 0) && (
        <motion.button
          className="home-lockbar"
          aria-keyshortcuts="N"
          onClick={() => openComposer()}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Icon name="lock" size={20} />
          <span>
            <b>Post to see</b> — add a photo from your week to unlock your friends' photos.
          </span>
          <Icon name="plus" size={20} stroke={2} />
        </motion.button>
      )}

      <div className="home-row-wrap">
        {/* The scroller is always rendered so drag-to-scroll attaches to it from the start. */}
        <div className="home-row scroll-x" ref={rowRef}>
          {feedLoading && entries.length === 0 ? (
            Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="fcard">
                <div className="fcard-who">
                  <span className="skel" style={{ width: 26, height: 26, borderRadius: 99 }} />
                  <span className="skel" style={{ width: 80, height: 14, borderRadius: 6 }} />
                </div>
                <div className="fcard-card skel" />
              </div>
            ))
          ) : entries.length === 0 ? (
            <div className="empty-state home-row-empty">
              <Icon name="friends" size={40} stroke={1.3} />
              <h3>{isCurrent ? `Welcome to Week ${weekNumber(weekId)}!` : 'Nothing from this week'}</h3>
              <p>
                {accepted.length === 0
                  ? 'Add friends to see their weeks here.'
                  : isCurrent
                    ? "When your friends post this week, they'll show up here."
                    : "Your friends didn't post this week."}
              </p>
              {accepted.length === 0 && (
                <Link to="/friends" className="pill solid" style={{ marginTop: 12 }}>
                  Find friends
                </Link>
              )}
            </div>
          ) : (
            entries.map((e) => (
              <FriendCard
                key={e.uid}
                entry={e}
                unseen={e.unseen}
                firstUnseen={e.firstUnseen}
                shortcut={active && e === firstNew ? 'U' : undefined}
                onOpen={() => openPeople(queue.indexOf(e.uid), e.unseen > 0)}
                needsKey={!isCurrent}
                onLocked={() => (isCurrent ? openComposer() : toast('Older weeks need a key from this friend.'))}
              />
            ))
          )}
        </div>
        {entries.length > 0 && !edges.start && (
          <button
            className="strip-arrow left"
            onClick={() => {
              rowTouched.current = true
              scrollBy(-1)
            }}
            aria-label="Scroll left"
          >
            <Icon name="chevron-left" size={18} stroke={2.2} />
          </button>
        )}
        {entries.length > 0 && !edges.end && (
          <button
            className="strip-arrow right"
            onClick={() => {
              rowTouched.current = true
              scrollBy(1)
            }}
            aria-label="Scroll right"
          >
            <Icon name="chevron-right" size={18} stroke={2.2} />
          </button>
        )}
      </div>
      {mutedCount > 0 && isCurrent && (
        <p className="home-muted">
          {mutedCount} muted {mutedCount === 1 ? 'friend is' : 'friends are'} hidden · <Link to="/friends">Manage</Link>
        </p>
      )}
    </section>
  )
}

function FriendCard({
  entry,
  shortcut,
  unseen,
  firstUnseen,
  onOpen,
  onLocked,
  needsKey,
}: {
  needsKey?: boolean
  entry: FeedEntry
  shortcut?: string
  unseen: number
  /** Index of the first unseen photo, or -1 when all are seen. */
  firstUnseen: number
  onOpen: () => void
  onLocked: () => void
}) {
  const { data: user } = useUser(entry.uid)
  const items = entry.items
  // Show the first photo still to see, like where the viewer opens; once all are seen, the latest.
  const cover = items[firstUnseen >= 0 && firstUnseen < items.length ? firstUnseen : items.length - 1]

  return (
    <div className="fcard">
      <Link to={`/u/${entry.uid}`} className="fcard-who">
        <Avatar user={user} size={28} />
        <span>{user?.username ?? ''}</span>
      </Link>
      <motion.button
        className={`fcard-card ${entry.locked ? 'locked' : ''}`}
        aria-keyshortcuts={shortcut}
        data-media-id={entry.locked ? undefined : cover?.id}
        onClick={entry.locked ? onLocked : onOpen}
        whileHover={{ y: -4 }}
        whileTap={{ scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        aria-label={entry.locked ? `${user?.username}'s week is locked` : `Open ${user?.username}'s week`}
      >
        {entry.locked ? (
          <span className="fcard-lock">
            <Icon name="lock" size={30} stroke={1.6} />
            {needsKey ? (
              <>
                <Icon name="key" size={18} />
                <b>Needs a key</b>
                <small>Friends see older weeks with a key</small>
              </>
            ) : (
              <>
                <b>Post to see</b>
                <small>Share a photo from your week to unlock</small>
              </>
            )}
          </span>
        ) : (
          <>
            <Thumb src={cover?.fullSizeURL} className="fcard-img" />
            {unseen > 0 && (
              <span className="badge-new fcard-badge">{unseen} new</span>
            )}
            <span className="fcard-count">
              {items.length} {items.length === 1 ? 'photo' : 'photos'}
            </span>
          </>
        )}
      </motion.button>
    </div>
  )
}

/** "This week in 2025" — your own photos from this week in past years. */
function OnThisWeek({ uid, weekId }: { uid: string | null; weekId: string }) {
  const { data } = useProfileWeeks(uid)
  const { year, week } = parseWeekId(weekId)
  const past = (data?.weeks ?? [])
    .filter((w) => {
      const p = parseWeekId(w)
      return p.week === week && p.year < year
    })
    .sort()
    .reverse()[0]
  const { data: items } = useWeekMedia(uid, past ?? null)
  const openViewer = useUI((s) => s.openViewer)
  if (!past || !items?.length) return null
  const y = parseWeekId(past).year
  return (
    <motion.button
      className="otw"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      whileHover={{ scale: 1.02 }}
      onClick={() => openViewer({ items, index: 0, context: `This week in ${y}` })}
    >
      <span className="otw-stack">
        {items.slice(0, 3).map((m, i) => (
          <span key={m.id} data-media-id={m.id} style={{ transform: `rotate(${(i - 1) * 6}deg)`, zIndex: 3 - i }}>
            <Thumb src={m.fullSizeURL} />
          </span>
        ))}
      </span>
      <span className="otw-text">
        <small>This week in</small>
        <b className="display">{y}</b>
      </span>
    </motion.button>
  )
}
