import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../components/Icon'
import { markThreadSeen, sendPhotoMessage, setReaction } from '../../data/api'
import {
  useMessages,
  useReactions,
  useThread,
  useThreadMembers,
  useThreadSeen,
  useTyping,
  useUid,
} from '../../data/hooks'
import { useLiveDoc } from '../../data/live'
import type { MessageDoc, UserDoc, UserThreadDoc } from '../../data/types'
import { errorMessage } from '../../lib/errors'
import { toast } from '../../lib/ui'
import { MessageItem, SystemLine, TypingBubble, type ReactionSummary } from './Bubble'
import { Composer } from './Composer'
import { dayKey, dayLabel, displayName, imageFiles, isDirect, isSystem, msgTime, secs, threadTitle, timeFmt, toWebp, useUsers } from './data'
import { ThreadAvatar } from './Inbox'
import { Lightbox } from './Lightbox'
import { ThreadSettings } from './ThreadSettings'

const PAGE = 50
const GROUP_GAP_S = 5 * 60
const TIME_GAP_S = 60 * 60
const TYPING_FRESH_MS = 8000
const EMPTY_USERS = new Map<string, UserDoc>()

type Upload = { key: string; url: string; width: number; height: number }

type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'time'; key: string; label: string }
  | { kind: 'sys'; key: string; m: MessageDoc }
  | { kind: 'msg'; key: string; m: MessageDoc; first: boolean; last: boolean }

export function Conversation({ threadId }: { threadId: string }) {
  const me = useUid()
  const navigate = useNavigate()
  const { data: thread, loading: threadLoading, error: threadError } = useThread(threadId)
  const { data: members } = useThreadMembers(threadId)
  const { data: userThread } = useLiveDoc<UserThreadDoc>(me ? `users/${me}/messageThreads/${threadId}` : null)
  const [n, setN] = useState(PAGE)
  const msgs = useMessages(threadId, n)
  const { data: reactionsDoc } = useReactions(threadId)
  const { data: seenDoc } = useThreadSeen(threadId)
  const { data: typingDoc } = useTyping(threadId)

  // Keep showing the previous page while a bigger page's listener spins up.
  const [stable, setStable] = useState<MessageDoc[] | undefined>(msgs.data)
  if (msgs.data && msgs.data !== stable) setStable(msgs.data)
  const raw = msgs.data ?? stable

  const deletedAt = secs(userThread?.lastDeletedAt)
  const visible = useMemo(
    () => (raw ?? []).filter((m) => m.pending || msgTime(m) > deletedAt || !deletedAt),
    [raw, deletedAt],
  )
  // A bigger page is loading while we still show the previous one.
  const pagePending = !msgs.data && !!raw
  const hasMore = !!raw && (pagePending || raw.length >= n) && (!deletedAt || msgTime(raw[0]) > deletedAt)

  const memberIds = useMemo(() => (members ?? []).map((m) => m.id), [members])
  const others = useMemo(() => memberIds.filter((u) => u !== me), [memberIds, me])
  const direct = isDirect(thread)
  const group = !direct

  // Everyone we need a name/avatar for: members, senders, reactors.
  const reactionEntries = useMemo(
    () =>
      Object.entries(reactionsDoc ?? {}).filter(
        (e): e is [string, Record<string, string>] => e[0] !== 'id' && !!e[1] && typeof e[1] === 'object',
      ),
    [reactionsDoc],
  )
  const userIds = useMemo(() => {
    const s = new Set(memberIds)
    visible.forEach((m) => {
      s.add(m.senderId)
      m.users?.forEach((u) => s.add(u))
    })
    reactionEntries.forEach(([u]) => s.add(u))
    if (me) s.delete(me)
    return [...s].filter(Boolean).sort()
  }, [memberIds, visible, reactionEntries, me])
  const users = useUsers(userIds)
  const title = threadTitle(thread, others, users)
  const otherUser = direct ? users.get(others[0]) : undefined

  // Reactions: messageId → [{emoji, uids}] and my own.
  const { byMessage, mine: myReactions } = useMemo(() => {
    const acc = new Map<string, Map<string, string[]>>()
    const mineMap = new Map<string, string>()
    for (const [uid, map] of reactionEntries) {
      for (const [mid, emoji] of Object.entries(map)) {
        if (typeof emoji !== 'string' || !emoji) continue
        if (uid === me) mineMap.set(mid, emoji)
        const per = acc.get(mid) ?? new Map<string, string[]>()
        per.set(emoji, [...(per.get(emoji) ?? []), uid])
        acc.set(mid, per)
      }
    }
    const out = new Map<string, ReactionSummary[]>()
    acc.forEach((per, mid) =>
      out.set(
        mid,
        [...per.entries()].map(([emoji, uids]) => ({ emoji, uids })).sort((a, b) => b.uids.length - a.uids.length),
      ),
    )
    return { byMessage: out, mine: mineMap }
  }, [reactionEntries, me])

  const byId = useMemo(() => new Map(visible.map((m) => [m.id, m])), [visible])

  // Rows with day separators and sender grouping.
  const rows = useMemo(() => {
    const out: Row[] = []
    const groupable = (m?: MessageDoc) => !!m && !isSystem(m)
    const same = (a?: MessageDoc, b?: MessageDoc) =>
      groupable(a) &&
      groupable(b) &&
      a!.senderId === b!.senderId &&
      Math.abs(msgTime(b!) - msgTime(a!)) < GROUP_GAP_S &&
      dayKey(msgTime(a!)) === dayKey(msgTime(b!)) &&
      !b!.replyToMessageId
    visible.forEach((m, i) => {
      const prev = visible[i - 1]
      const next = visible[i + 1]
      const t = msgTime(m)
      if (!prev || dayKey(msgTime(prev)) !== dayKey(t)) out.push({ kind: 'day', key: `d-${m.id}`, label: dayLabel(t) })
      else if (t - msgTime(prev) > TIME_GAP_S) out.push({ kind: 'time', key: `t-${m.id}`, label: timeFmt.format(new Date(t * 1000)) })
      if (isSystem(m)) out.push({ kind: 'sys', key: m.id, m })
      else out.push({ kind: 'msg', key: m.id, m, first: !same(prev, m), last: !same(m, next) })
    })
    return out
  }, [visible])

  // ── Seen ──
  const lastMsg = visible[visible.length - 1]
  const mySeen = me ? secs(seenDoc?.[me]) : 0
  const markedFor = useRef<string | null>(null)
  // After leaving a group the seen write is rejected; don't retry it on every focus.
  const stillMember = !members || !me || members.length === 0 || memberIds.includes(me)
  useEffect(() => {
    if (!stillMember || !lastMsg || lastMsg.pending || lastMsg.senderId === me) return
    if (mySeen >= msgTime(lastMsg) || markedFor.current === lastMsg.id) return
    const mark = () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return
      if (markedFor.current === lastMsg.id) return
      markedFor.current = lastMsg.id
      markThreadSeen(threadId).catch(() => {
        markedFor.current = null
      })
    }
    mark()
    window.addEventListener('focus', mark)
    document.addEventListener('visibilitychange', mark)
    return () => {
      window.removeEventListener('focus', mark)
      document.removeEventListener('visibilitychange', mark)
    }
  }, [threadId, lastMsg, mySeen, me, stillMember])

  const lastMine = lastMsg && lastMsg.senderId === me && !isSystem(lastMsg) ? lastMsg : null
  const seenStatus = useMemo(() => {
    if (!lastMine || lastMine.pending || !seenDoc) return null
    const t = msgTime(lastMine)
    const seers = others.filter((u) => secs(seenDoc[u]) >= t)
    if (!seers.length) return null
    if (direct || seers.length === others.length) return group && others.length > 1 ? 'Seen by everyone' : 'Seen'
    return `Seen by ${seers.map((u) => displayName(users.get(u))).join(', ')}`
  }, [lastMine, seenDoc, others, direct, group, users])

  // ── Typing ──
  const [now, setNow] = useState(() => Date.now())
  const typingEntries = useMemo(
    () => Object.entries(typingDoc ?? {}).filter(([u, v]) => u !== 'id' && u !== me && v),
    [typingDoc, me],
  )
  // Re-render only when the next fresh typing entry expires (a closed tab can
  // leave a stale entry behind forever, which must not tick every second).
  useEffect(() => {
    const t = Date.now()
    if (t - now > 1000) setNow(t) // resync the clock when the typing doc changes
    const expiries = typingEntries
      .map(([, v]) => secs(v) * 1000 + TYPING_FRESH_MS)
      .filter((x) => x > t)
    if (!expiries.length) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(...expiries) - t + 50)
    return () => clearTimeout(timer)
  }, [typingEntries, now])
  const typers = typingEntries
    .filter(([, v]) => now - secs(v) * 1000 < TYPING_FRESH_MS)
    .map(([u]) => users.get(u) ?? ({ id: u } as UserDoc))

  // ── Scrolling ──
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const pinUntil = useRef(0)
  const prev = useRef<{ first?: string; last?: string; height: number }>({ height: 0 })
  const loadingOlder = useRef(false)
  const [showNew, setShowNew] = useState(false)

  const toBottom = useCallback((smooth: boolean) => {
    const el = scrollRef.current
    if (!el) return
    stick.current = true
    pinUntil.current = Date.now() + 700
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    setShowNew(false)
  }, [])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const first = visible[0]?.id
    const last = visible[visible.length - 1]?.id
    const p = prev.current
    if (!p.last && last) {
      el.scrollTop = el.scrollHeight
    } else {
      if (p.first && first !== p.first && byId.has(p.first)) {
        // Older messages were prepended: keep the viewport where it was.
        el.scrollTop += el.scrollHeight - p.height
      }
      if (last && last !== p.last) {
        const lm = visible[visible.length - 1]
        if (stick.current || lm.senderId === me) toBottom(!!p.last)
        else setShowNew(true)
      }
    }
    prev.current = { first, last, height: el.scrollHeight }
    loadingOlder.current = false
  }, [visible, byId, me, toBottom])

  // Images, typing bubbles etc. change height: stay glued to the bottom.
  useEffect(() => {
    const el = scrollRef.current
    const content = contentRef.current
    if (!el || !content) return
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
      prev.current.height = el.scrollHeight
    })
    ro.observe(content)
    return () => ro.disconnect()
  }, [])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight
    if (dist < 80) {
      stick.current = true
      if (showNew) setShowNew(false)
    } else if (Date.now() > pinUntil.current) {
      stick.current = false
    }
    prev.current.height = el.scrollHeight
    if (el.scrollTop < 300 && hasMore && !pagePending && !loadingOlder.current && !msgs.loading) {
      loadingOlder.current = true
      setN((x) => x + PAGE)
    }
  }

  // Only messages newer than the moment the thread opened get the entrance
  // animation (initial load and older pages appear in place).
  const [openedAt] = useState(() => Date.now() / 1000 - 2)

  // ── Replies, highlight, lightbox, settings ──
  const [replyTo, setReplyTo] = useState<MessageDoc | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const startReply = useCallback((m: MessageDoc) => {
    setReplyTo(m)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  useEffect(() => {
    if (!replyTo || settings || photo) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReplyTo(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [replyTo, settings, photo])

  const jumpTo = useCallback((id: string) => {
    const el = scrollRef.current?.querySelector(`[data-mid="${CSS.escape(id)}"]`)
    if (!el) return toast('That message is too far back to show.')
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setHighlight(id)
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1600)
  }, [])

  const react = useCallback(
    (mid: string, emoji: string | null) => {
      setReaction(threadId, mid, emoji).catch((e) => toast(errorMessage(e, "Couldn't react."), 'error'))
    },
    [threadId],
  )

  // ── Photos ──
  const [uploads, setUploads] = useState<Upload[]>([])
  const sendPhotos = useCallback(
    async (files: File[]) => {
      let reply = replyTo?.id
      setReplyTo(null)
      toBottom(true)
      for (const f of files) {
        const key = crypto.randomUUID()
        const url = URL.createObjectURL(f)
        setUploads((u) => [...u, { key, url, width: 0, height: 0 }])
        try {
          const { blob, width, height } = await toWebp(f)
          setUploads((u) => u.map((x) => (x.key === key ? { ...x, width, height } : x)))
          await sendPhotoMessage(threadId, blob, width, height, reply)
          reply = undefined
        } catch (e) {
          toast(errorMessage(e, "Couldn't send photo."), 'error')
        } finally {
          setUploads((u) => u.filter((x) => x.key !== key))
          URL.revokeObjectURL(url)
        }
      }
    },
    [replyTo, threadId, toBottom],
  )

  // Drag & drop anywhere on the conversation.
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files')

  const amMember = !members || !me || members.length === 0 || memberIds.includes(me)
  const canSend = amMember && !!thread

  if (threadError || (!threadLoading && thread === null)) {
    return (
      <div className="msg-convo">
        <ConvoHeader onBack={() => navigate('/messages')} title="Conversation" />
        <div className="empty-state msg-convo-empty">
          <h3>Conversation unavailable</h3>
          <p>{threadError ? errorMessage(threadError, "You don't have access to this chat.") : 'This chat no longer exists.'}</p>
          <Link className="pill" to="/messages">
            Back to messages
          </Link>
        </div>
      </div>
    )
  }

  const typingUsers = typers.length > 0
  const loadingFirst = !raw && msgs.loading
  const loadingTop = pagePending

  return (
    <div
      className="msg-convo"
      onDragEnter={(e) => {
        if (!hasFiles(e) || !canSend) return
        dragDepth.current++
        setDragging(true)
      }}
      onDragOver={(e) => {
        if (hasFiles(e) && canSend) e.preventDefault()
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (!dragDepth.current) setDragging(false)
      }}
      onDrop={(e) => {
        dragDepth.current = 0
        setDragging(false)
        const files = imageFiles(e.dataTransfer.files)
        if (!files.length || !canSend) return
        e.preventDefault()
        sendPhotos(files)
      }}
    >
      <ConvoHeader
        onBack={() => navigate('/messages')}
        title={thread ? title : ''}
        subtitle={
          direct
            ? otherUser?.fullName || (others.length ? '' : undefined)
            : members
              ? `${members.length} member${members.length === 1 ? '' : 's'}`
              : ''
        }
        avatar={<ThreadAvatar thread={thread} others={others} users={users} size={40} />}
        profileHref={direct && others[0] ? `/u/${others[0]}` : undefined}
        onSettings={() => setSettings(true)}
      />

      <div className="msg-scroll scroll-y" ref={scrollRef} onScroll={onScroll}>
        <div className="msg-content" ref={contentRef}>
          {loadingTop && <div className="msg-loading-top">Loading earlier messages…</div>}
          {!hasMore && raw && (
            <div className="msg-intro">
              <ThreadAvatar thread={thread} others={others} users={users} size={72} />
              <h2 className="display">{title}</h2>
              <p className="muted">
                {deletedAt
                  ? 'Earlier messages were deleted for you.'
                  : direct
                    ? 'This is the start of your conversation.'
                    : 'This is the start of the group.'}
              </p>
            </div>
          )}
          {loadingFirst && <ConvoSkeleton />}
          {msgs.error && !raw?.length && (
            <p className="msg-inline-error">{errorMessage(msgs.error, "Couldn't load messages.")}</p>
          )}
          {rows.map((r) => {
            if (r.kind === 'day')
              return (
                <div key={r.key} className="msg-day">
                  <span>{r.label}</span>
                </div>
              )
            if (r.kind === 'time')
              return (
                <div key={r.key} className="msg-day msg-time-sep">
                  <span>{r.label}</span>
                </div>
              )
            if (r.kind === 'sys') return <SystemLine key={r.key} m={r.m} me={me} users={users} />
            const m = r.m
            const mine = m.senderId === me
            const fresh = msgTime(m) > openedAt
            const target = m.replyToMessageId ? byId.get(m.replyToMessageId) : undefined
            const status = m.pending ? 'Sending…' : m === lastMine ? seenStatus : null
            return (
              <MessageItem
                key={r.key}
                m={m}
                mine={mine}
                group={group}
                first={r.first}
                last={r.last}
                sender={users.get(m.senderId)}
                replyTo={target}
                replyToName={target ? (target.senderId === me ? 'You' : displayName(users.get(target.senderId))) : 'Reply'}
                reactions={byMessage.get(m.id) ?? NO_REACTIONS}
                myReaction={myReactions.get(m.id)}
                me={me}
                users={byMessage.has(m.id) ? users : EMPTY_USERS}
                status={status}
                fresh={fresh}
                highlight={highlight === m.id}
                onReact={react}
                onReply={startReply}
                onJump={jumpTo}
                onOpenPhoto={setPhoto}
              />
            )
          })}
          {uploads.map((u) => (
            <UploadBubble key={u.key} u={u} />
          ))}
          <AnimatePresence>{typingUsers && <TypingBubble key="typing" users={typers} group={group} />}</AnimatePresence>
          {!loadingFirst && raw && visible.length === 0 && (
            <div className="msg-say-hi muted">No messages yet.</div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {showNew && (
          <motion.button
            className="msg-new-pill"
            initial={{ opacity: 0, y: 12, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 12, x: '-50%' }}
            onClick={() => toBottom(true)}
          >
            <Icon name="chevron-down" size={16} stroke={2.2} /> New messages
          </motion.button>
        )}
      </AnimatePresence>

      {!amMember && <div className="msg-left-note muted">You're no longer in this group.</div>}
      <Composer
        key={threadId}
        threadId={threadId}
        replyTo={replyTo}
        replyName={replyTo ? (replyTo.senderId === me ? 'yourself' : displayName(users.get(replyTo.senderId))) : ''}
        onCancelReply={() => setReplyTo(null)}
        onPhotos={sendPhotos}
        onSent={() => toBottom(true)}
        onArrowUp={() => {
          const target = [...visible].reverse().find((m) => !isSystem(m) && m.type !== 'deleted')
          if (target) startReply(target)
        }}
        inputRef={inputRef}
        disabled={!canSend}
      />

      <AnimatePresence>
        {dragging && (
          <motion.div className="msg-drop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="msg-drop-inner">
              <Icon name="image" size={30} />
              <b>Drop to send</b>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Lightbox src={photo} onClose={() => setPhoto(null)} />
      <ThreadSettings
        open={settings}
        onClose={() => setSettings(false)}
        threadId={threadId}
        thread={thread}
        title={title}
        members={members ?? []}
        others={others}
        users={users}
        me={me}
        userThread={userThread}
        direct={direct}
      />
    </div>
  )
}

const NO_REACTIONS: ReactionSummary[] = []

function ConvoHeader({
  onBack,
  title,
  subtitle,
  avatar,
  profileHref,
  onSettings,
}: {
  onBack: () => void
  title: string
  subtitle?: string
  avatar?: ReactNode
  profileHref?: string
  onSettings?: () => void
}) {
  const body = (
    <>
      {avatar}
      <span className="msg-convo-titles">
        <b>{title || ' '}</b>
        {subtitle && <small>{subtitle}</small>}
      </span>
    </>
  )
  return (
    <header className="msg-convo-head">
      <button className="icon-btn msg-back" onClick={onBack} aria-label="Back to messages">
        <Icon name="back" size={22} stroke={2} />
      </button>
      {profileHref ? (
        <Link to={profileHref} className="msg-convo-who">
          {body}
        </Link>
      ) : (
        <button className="msg-convo-who" onClick={onSettings} disabled={!onSettings}>
          {body}
        </button>
      )}
      {onSettings && (
        <button className="icon-btn" onClick={onSettings} aria-label="Chat details" title="Details">
          <Icon name="more" size={22} />
        </button>
      )}
    </header>
  )
}

function UploadBubble({ u }: { u: Upload }) {
  const w = u.width || 240
  const h = u.height || 240
  const s = Math.min(280 / w, 340 / h)
  return (
    <motion.div
      className="msg-item is-mine is-first is-last is-pending"
      initial={{ opacity: 0, y: 14, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 34 }}
      style={{ transformOrigin: 'bottom right' }}
    >
      <div className="msg-line">
        <div className="msg-stack-col">
          <div className="msg-photo" style={{ width: Math.round(w * s), height: Math.round(h * s) }}>
            <img src={u.url} alt="" />
          </div>
          <div className="msg-status">Uploading…</div>
        </div>
      </div>
    </motion.div>
  )
}

function ConvoSkeleton() {
  const widths = [52, 38, 64, 30, 46, 58]
  return (
    <div className="msg-skel" aria-hidden>
      {widths.map((w, i) => (
        <div key={i} className={`msg-skel-row ${i % 3 === 1 ? 'is-mine' : ''}`}>
          <span className="skel" style={{ width: `${w}%`, height: 38, borderRadius: 20 }} />
        </div>
      ))}
    </div>
  )
}
