import {
  AnimatePresence,
  animate,
  motion,
  useDragControls,
  useMotionValue,
  usePresence,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControlsWithThen,
  type PanInfo,
} from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { useUser } from '../data/hooks'
import { hasModifier, isTyping, onButton, overlayOpen } from '../lib/keys'
import { useUI, type ViewerItem, type ViewerState } from '../lib/ui'
import { toDate, weekNumber } from '../lib/weeks'
import { Avatar } from './Avatar'
import { Caption, Comments, LikeButton, useLikeToggle } from './Comments'
import { Icon } from './Icon'
import { MediaActions } from './MediaActions'
import { ZOOM_EASE, atRest, coverOrigin, findOrigin, hideWhileFlying, restClip } from './viewerZoom'
import './viewer.css'

const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' })
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

export function Viewer() {
  const viewer = useUI((s) => s.viewer)
  // Each opening gets its own instance, so reopening while the last one is still flying
  // back into its thumbnail starts fresh instead of reviving the closing one.
  const [opens, setOpens] = useState(0)
  const [isOpen, setIsOpen] = useState(!!viewer)
  if (!!viewer !== isOpen) {
    setIsOpen(!!viewer)
    if (viewer) setOpens((n) => n + 1)
  }
  return createPortal(
    <AnimatePresence>{viewer && <ViewerInner key={`viewer-${opens}`} viewer={viewer} />}</AnimatePresence>,
    document.body,
  )
}

function ViewerInner({ viewer }: { viewer: ViewerState }) {
  const [present, safeToRemove] = usePresence()
  const close = useUI((s) => s.closeViewer)
  const setIndex = useUI((s) => s.setViewerIndex)
  const { items, index } = viewer
  const item = items[index]
  const [dir, setDir] = useState(0)
  const [showComments, setShowComments] = useState(() => window.innerWidth > 1100)
  const [menu, setMenu] = useState(false)
  // The menu acts on the photo it was opened for, even if the viewer moves on.
  const [menuItem, setMenuItem] = useState<ViewerItem | null>(null)
  const [burst, setBurst] = useState(0)
  const { data: owner } = useUser(item?.creatorId)
  const like = useLikeToggle(item)
  const openMenu = useCallback(() => {
    setMenuItem(item)
    setMenu(true)
  }, [item])

  // Move focus into the dialog and give it back to whatever opened it.
  const root = useRef<HTMLDivElement>(null)
  // What had focus when the viewer opened: the thumbnail clicked, usually.
  const [opener] = useState(() => document.activeElement)
  useEffect(() => {
    const el = root.current
    el?.focus({ preventScroll: true })
    return () => {
      // A viewer opened since may hold focus now; leave it there.
      const active = document.activeElement
      if (!active || active === document.body || el?.contains(active)) (opener as HTMLElement | null)?.focus?.({ preventScroll: true })
    }
  }, [opener])

  // Like the app, the photo grows out of its thumbnail and shrinks back into it on close.
  // Everything around the photo fades with it.
  const reduceMotion = useReducedMotion()
  const media = useRef<HTMLElement | null>(null)
  const flight = useRef<AnimationPlaybackControlsWithThen | null>(null)
  const unhide = useRef<() => void>(() => {})
  const [shown, setShown] = useState(false)
  useLayoutEffect(() => {
    const el = media.current
    const raf = requestAnimationFrame(() => setShown(true))
    if (!el) return () => cancelAnimationFrame(raf)
    const origin = reduceMotion ? null : findOrigin(viewer.items[viewer.index].id, opener)
    const fly = (from_ = origin) => {
      el.style.opacity = ''
      atRest(el)
      if (!from_) {
        flight.current = animate(el, { opacity: [0, 1], scale: [0.94, 1] }, { duration: 0.24, ease: ZOOM_EASE })
        return
      }
      const from = coverOrigin(el, from_)
      unhide.current = hideWhileFlying(from_)
      flight.current = animate(
        el,
        { x: [from.x, 0], y: [from.y, 0], scale: [from.scale, 1], clipPath: [from.clipPath, restClip(el)] },
        { duration: 0.36, ease: ZOOM_EASE },
      )
      flight.current.then(() => unhide.current())
    }
    // Stop and undo the flight if this runs again (StrictMode does, in development).
    const land = () => {
      flight.current?.stop()
      unhide.current()
      unhide.current = () => {}
    }
    // Wait for the photo's size (it's usually cached from the thumbnail), but not for long.
    const sized = el instanceof HTMLVideoElement ? el.readyState >= 1 : el instanceof HTMLImageElement ? el.complete && !!el.naturalWidth : true
    const ready = el instanceof HTMLVideoElement ? 'loadedmetadata' : 'load'
    if (sized) {
      fly()
      return () => {
        cancelAnimationFrame(raf)
        land()
      }
    }
    el.style.opacity = '0'
    // Not loaded in time: fade it in where it is instead.
    const timer = window.setTimeout(() => {
      el.removeEventListener(ready, onLoad)
      fly(null)
    }, 400)
    const onLoad = () => {
      clearTimeout(timer)
      fly()
    }
    el.addEventListener(ready, onLoad, { once: true })
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      el.removeEventListener(ready, onLoad)
      land()
    }
    // Runs once, for the photo the viewer opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const go = useCallback(
    (delta: number) => {
      const next = index + delta
      if (next < 0) return
      if (next >= items.length) {
        if (viewer.onEnd) {
          setDir(1)
          viewer.onEnd()
          return
        }
        return close()
      }
      setDir(delta)
      setIndex(next)
    },
    [index, items.length, close, setIndex, viewer],
  )

  useEffect(() => {
    if (item) viewer.onShow?.(item, index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id])

  // keyboard
  useEffect(() => {
    if (!present) return
    const onKey = (e: KeyboardEvent) => {
      // The ⋯ menu (or any sheet) owns the keyboard while it's open.
      if (e.defaultPrevented || e.isComposing || isTyping(e) || hasModifier(e) || overlayOpen()) return
      if (e.key === ' ' && onButton(e)) return
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'l') go(1)
      else if (e.key === 'ArrowLeft' || e.key === 'h') go(-1)
      else if (e.repeat) return
      else if (e.key === 'Escape') close()
      else if (e.key === 'c') setShowComments((v) => !v)
      else if (e.key === 'f') void like.toggle()
      else if (e.key === '.') openMenu()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, close, present, like, openMenu])

  // preload neighbours
  useEffect(() => {
    for (const i of [index + 1, index + 2, index - 1]) {
      const u = items[i]?.fullSizeURL
      if (u) new Image().src = u
    }
  }, [index, items])

  // swipe down to dismiss
  const y = useMotionValue(0)
  const bgOpacity = useTransform(y, [0, 300], [1, 0])
  const scale = useTransform(y, [0, 300], [1, 0.85])

  // motion doesn't swallow the click that ends a mouse drag; ignore it ourselves.
  const dragControls = useDragControls()
  const dragged = useRef(false)
  const onDragEnd = (_: unknown, info: PanInfo) => {
    const { offset, velocity } = info
    if (Math.abs(offset.x) > 6 || Math.abs(offset.y) > 6) dragged.current = true
    if (Math.abs(offset.y) > Math.abs(offset.x)) {
      if (offset.y > 140 || velocity.y > 700) close()
      return
    }
    if (offset.x < -80 || velocity.x < -500) go(1)
    else if (offset.x > 80 || velocity.x > 500) go(-1)
  }

  // Closing: fly the photo back into its thumbnail (from wherever a swipe left it), then unmount.
  useEffect(() => {
    if (present) return
    flight.current?.stop()
    unhide.current()
    y.stop()
    const el = media.current?.isConnected ? media.current : null
    const origin = el && item && !reduceMotion ? findOrigin(item.id, opener) : null
    let done = false
    const finish = () => {
      if (done) return
      done = true
      unhide.current()
      safeToRemove?.()
    }
    const sized = el instanceof HTMLVideoElement ? !!el.videoWidth : el instanceof HTMLImageElement ? !!el.naturalWidth : true
    if (el && origin && sized) {
      atRest(el)
      const to = coverOrigin(el, origin)
      unhide.current = hideWhileFlying(origin)
      animate(el, { x: [0, to.x], y: [0, to.y], scale: [1, to.scale], clipPath: [restClip(el), to.clipPath] }, { duration: 0.3, ease: ZOOM_EASE }).then(
        finish,
      )
    } else if (root.current) animate(root.current, { opacity: 0 }, { duration: 0.2 }).then(finish)
    else finish()
    // Safety net: never leave a closed viewer on screen.
    const timer = window.setTimeout(finish, 600)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present])

  const pendingTap = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    return () => {
      if (pendingTap.current !== null) clearTimeout(pendingTap.current)
      pendingTap.current = null
    }
  }, [viewer, present, menu])

  const onStageClick = (e: React.MouseEvent) => {
    if (dragged.current) return
    if (pendingTap.current !== null) {
      clearTimeout(pendingTap.current)
      pendingTap.current = null
      if (like.loading) return
      if (!like.liked) void like.toggle()
      setBurst((b) => b + 1)
      return
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const x = e.clientX - rect.left
    const target = x < rect.width * 0.3 ? -1 : 1
    pendingTap.current = setTimeout(() => {
      pendingTap.current = null
      if (useUI.getState().viewer === viewer) go(target)
    }, 250)
  }

  if (!item) return null
  const created = toDate(item.createdAt)
  const context =
    viewer.context ?? (item.weekId ? `Week ${weekNumber(item.weekId)}` : created ? weekday.format(created) : undefined)
  const memory = item.memoryType && item.memoryCreatedAt ? toDate(item.memoryCreatedAt) : null

  return (
    <div
      className={`viewer ${showComments ? 'with-panel' : ''} ${shown && present ? '' : 'is-hidden'}`}
      role="dialog"
      aria-modal="true"
      inert={!present}
      aria-label="Photo viewer"
      ref={root}
      tabIndex={-1}
    >
      <div className="viewer-backdrop viewer-fade">
      <motion.div className="viewer-bg" style={{ opacity: bgOpacity }}>
        <AnimatePresence initial={false}>
          <motion.img
            key={item.fullSizeURL}
            src={item.fullSizeURL}
            alt=""
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          />
        </AnimatePresence>
      </motion.div>
      </div>

      <div className="viewer-col">
        <header className="viewer-head viewer-fade">
          <div className="viewer-progress">
            {items.length > 1 &&
              items.length <= 40 &&
              items.map((it, i) => (
                <span key={it.id} className={i < index ? 'done' : i === index ? 'on' : ''}>
                  {i === index && <motion.i layoutId="vp" />}
                </span>
              ))}
          </div>
          <div className="viewer-bar">
            <Link to={`/u/${item.creatorId}`} className="viewer-who" onClick={close}>
              <Avatar user={owner} size={36} />
              <span>
                <b>{owner?.username ?? ''}</b>
                {context && <small>{context}</small>}
              </span>
            </Link>
            <span className="viewer-count">
              {index + 1} of {items.length}
            </span>
            <button className="icon-btn glass" onClick={openMenu} aria-label="More" aria-keyshortcuts=".">
              <Icon name="more" size={22} />
            </button>
            <button className="icon-btn glass" onClick={close} aria-label="Close" aria-keyshortcuts="Escape" data-shortcut="Esc">
              <Icon name="close" size={20} stroke={2} />
            </button>
          </div>
        </header>

        <motion.div
          className="viewer-stage"
          style={{ y, scale }}
          drag
          dragControls={dragControls}
          dragListener={false}
          dragDirectionLock
          dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
          dragElastic={{ left: 0.35, right: 0.35, top: 0.1, bottom: 0.7 }}
          dragSnapToOrigin
          onPointerDown={(e) => {
            dragged.current = false
            // Motion's automatic listener would start before React can stop
            // propagation from a native video control.
            if ((e.target as Element).closest('video, button')) return
            dragControls.start(e)
          }}
          onDragStart={() => (dragged.current = true)}
          onDragEnd={onDragEnd}
          onClick={onStageClick}
        >
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div
              key={item.id}
              className="viewer-media"
              custom={dir}
              variants={{
                enter: (d: number) => ({ x: d > 0 ? '12%' : d < 0 ? '-12%' : 0, opacity: 0, scale: 0.99 }),
                center: { x: 0, opacity: 1, scale: 1 },
                exit: (d: number) => ({ x: d > 0 ? '-12%' : '12%', opacity: 0, scale: 0.99 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: 'spring', stiffness: 380, damping: 36, opacity: { duration: 0.2 } }}
            >
              <MediaElement
                item={item}
                ref={(el) => {
                  // The outgoing photo unmounts after the incoming one mounts; keep the newest.
                  if (el) media.current = el
                }}
              />
            </motion.div>
          </AnimatePresence>
          <AnimatePresence>
            {burst > 0 && (
              <motion.span
                key={burst}
                className="viewer-burst"
                initial={{ scale: 0.2, opacity: 0 }}
                animate={{ scale: [0.2, 1.25, 1], opacity: [0, 1, 1] }}
                exit={{ scale: 1.5, opacity: 0 }}
                transition={{ duration: 0.45 }}
                onAnimationComplete={() => setTimeout(() => setBurst(0), 250)}
              >
                <Icon name="heart-fill" size={110} />
              </motion.span>
            )}
          </AnimatePresence>
          {index > 0 && (
            <button
              className="viewer-nav prev"
              onClick={(e) => {
                e.stopPropagation()
                go(-1)
              }}
              aria-label="Previous"
              aria-keyshortcuts="ArrowLeft" data-shortcut="←"
            >
              <Icon name="chevron-left" size={26} stroke={2} />
            </button>
          )}
          <button
            className="viewer-nav next"
            onClick={(e) => {
              e.stopPropagation()
              go(1)
            }}
            aria-label="Next"
            aria-keyshortcuts="ArrowRight" data-shortcut="→"
          >
            <Icon name="chevron-right" size={26} stroke={2} />
          </button>
        </motion.div>

        <footer className="viewer-foot viewer-fade">
          <div className="viewer-meta">
            <h3>{item.locationName || (created ? weekday.format(created) : '')}</h3>
            {created && (
              <h4>
                {fullDate.format(created)} · {timeFmt.format(created)}
              </h4>
            )}
            {memory && (
              <p className="viewer-memory">
                <Icon name="rewind" size={15} /> Memory from {fullDate.format(memory)}
              </p>
            )}
            <Caption item={item} />
          </div>
          <div className="viewer-actions">
            <LikeButton state={like} />
            <button
              className={`icon-btn glass ${showComments ? 'on' : ''}`}
              onClick={() => setShowComments((v) => !v)}
              aria-label="Comments"
              aria-keyshortcuts="C"
            >
              <Icon name="comment" size={23} />
            </button>
          </div>
        </footer>
      </div>

      <div className="viewer-panel-slot viewer-fade">
      <AnimatePresence initial={false}>
        {showComments && (
          <motion.aside
            className="viewer-panel"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 40 }}
          >
            <div className="viewer-panel-head">
              <b>Comments</b>
              <button className="icon-btn sm" onClick={() => setShowComments(false)} aria-label="Hide comments" aria-keyshortcuts="C">
                <Icon name="close" size={18} stroke={2} />
              </button>
            </div>
            <Comments item={item} />
          </motion.aside>
        )}
      </AnimatePresence>
      </div>

      <MediaActions item={menuItem ?? item} open={menu} onClose={() => setMenu(false)} />
    </div>
  )
}

function MediaElement({ item, ref }: { item: ViewerItem; ref: (el: HTMLElement | null) => void }) {
  if (item.videoURL) {
    return (
      <video
        ref={ref}
        src={item.videoURL}
        poster={item.fullSizeURL}
        autoPlay
        muted
        loop
        playsInline
        controls
        onClick={(e) => e.stopPropagation()}
      />
    )
  }
  return <img ref={ref} src={item.fullSizeURL} alt="" draggable={false} />
}
