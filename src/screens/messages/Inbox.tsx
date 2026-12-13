import { AnimatePresence, motion } from 'motion/react'
import { memo, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icon'
import { useMyThreads, useThreadMembers, useThreadSummary } from '../../data/hooks'
import type { ThreadDoc, UserDoc, UserThreadDoc } from '../../data/types'
import { errorMessage } from '../../lib/errors'
import { shortAgo } from '../../lib/weeks'
import { displayName, isDirect, msgTime, previewOf, secs, threadTitle, useThreadDocs, useUsers } from './data'

export function Inbox({ activeId, onCompose }: { activeId?: string; onCompose: () => void }) {
  const { data: mine, loading, error } = useMyThreads()
  const ids = useMemo(() => (mine ?? []).map((t) => t.id), [mine])
  const { docs, loading: docsLoading } = useThreadDocs(ids)
  const [q, setQ] = useState('')

  const rows = useMemo(() => {
    return (mine ?? [])
      .map((ut) => ({ ut, thread: docs[ut.id] }))
      .filter(({ thread }) => {
        if (thread === null) return false // gone or forbidden
        // "Delete chat" hiding is decided per row from the last message
        // (InboxRow), which doesn't depend on the server bumping updatedAt.
        return true
      })
      .sort((a, b) => secs(b.thread?.updatedAt ?? b.ut.joinedAt) - secs(a.thread?.updatedAt ?? a.ut.joinedAt))
  }, [mine, docs])

  const busy = loading || (docsLoading && rows.length === 0)

  return (
    <div className="msg-inbox">
      <header className="msg-inbox-head">
        <h1 className="display msg-inbox-title">Messages</h1>
        <button className="icon-btn msg-compose-btn" onClick={onCompose} aria-keyshortcuts="M" aria-label="New message" title="New message">
          <Icon name="pencil" size={21} />
        </button>
      </header>
      <label className="msg-search">
        <Icon name="search" size={17} />
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search conversations" />
        {q && (
          <button className="msg-search-x" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={14} stroke={2.2} />
          </button>
        )}
      </label>

      <div className="msg-inbox-list scroll-y">
        {error && <p className="msg-inline-error">{errorMessage(error, "Couldn't load your messages.")}</p>}
        {busy && !error && <InboxSkeleton />}
        {!busy && !error && rows.length === 0 && (
          <div className="empty-state msg-inbox-empty">
            <h3>No messages yet</h3>
            <p>Start a conversation with a friend or a group.</p>
            <button className="pill solid" onClick={onCompose} aria-keyshortcuts="M">
              New message
            </button>
          </div>
        )}
        <AnimatePresence initial={false}>
          {rows.map(({ ut, thread }, i) => (
            <InboxRow key={ut.id} ut={ut} thread={thread ?? undefined} active={ut.id === activeId} filter={q} index={i} />
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

function InboxSkeleton() {
  return (
    <div aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="msg-row-skel">
          <span className="skel" style={{ width: 52, height: 52, borderRadius: 99 }} />
          <span className="msg-row-skel-text">
            <span className="skel" style={{ width: `${40 + ((i * 17) % 35)}%`, height: 13, borderRadius: 6 }} />
            <span className="skel" style={{ width: `${55 + ((i * 23) % 30)}%`, height: 11, borderRadius: 6 }} />
          </span>
        </div>
      ))}
    </div>
  )
}

const InboxRow = memo(function InboxRow({
  ut,
  thread,
  active,
  filter,
  index,
}: {
  ut: UserThreadDoc
  thread: ThreadDoc | undefined
  active: boolean
  filter: string
  index: number
}) {
  const { me, last, unread } = useThreadSummary(ut)
  const { data: members } = useThreadMembers(ut.id)
  const others = useMemo(() => (members ?? []).map((m) => m.id).filter((u) => u !== me), [members, me])
  const users = useUsers(others)

  const group = !isDirect(thread) && (others.length > 1 || !!thread?.name)
  const title = threadTitle(thread, others, users)
  const hiddenBefore = secs(ut.lastDeletedAt)
  const visibleLast = last && msgTime(last) > hiddenBefore ? last : null
  const lastAt = visibleLast ? msgTime(visibleLast) : secs(thread?.updatedAt)
  const muted = ut.pushNotificationsEnabled === false

  // "Delete chat" hides a thread until a message newer than the deletion arrives.
  if (hiddenBefore && !visibleLast && !active) return null

  const f = filter.trim().toLowerCase()
  if (f) {
    const hay = [title, ...others.map((u) => `${users.get(u)?.username ?? ''} ${users.get(u)?.fullName ?? ''}`)]
      .join(' ')
      .toLowerCase()
    if (!hay.includes(f)) return null
  }

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 12) * 0.025, duration: 0.3 } }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
    >
      <Link to={`/messages/${ut.id}`} className={`msg-row ${active ? 'is-active' : ''} ${unread ? 'is-unread' : ''}`}>
        <ThreadAvatar thread={thread} others={others} users={users} size={52} />
        <span className="msg-row-text">
          <b>{title}</b>
          <small>
            <span className="msg-row-preview">
              {visibleLast ? previewOf(visibleLast, me, users, group) : group ? `${others.length + 1} members` : 'Say hi 👋'}
            </span>
            {lastAt > 0 && <span className="msg-row-time"> · {shortAgo(lastAt)}</span>}
          </small>
        </span>
        {muted && <Icon name="bell" size={15} className="msg-row-muted" aria-label="Muted" />}
        {unread && <span className="dot msg-row-dot" aria-label="Unread" />}
      </Link>
    </motion.div>
  )
})

/** Group: thread photo, else two stacked member avatars. DM: the other person. */
export function ThreadAvatar({
  thread,
  others,
  users,
  size,
}: {
  thread: ThreadDoc | null | undefined
  others: string[]
  users: Map<string, UserDoc>
  size: number
}) {
  if (thread?.profilePhotoURL) {
    return <Avatar user={{ profilePhotoURL: thread.profilePhotoURL, fullName: thread.name }} size={size} />
  }
  if (others.length >= 2) {
    const s = Math.round(size * 0.72)
    return (
      <span className="msg-stack" style={{ width: size, height: size }} aria-hidden>
        <span className="msg-stack-a">
          <Avatar user={users.get(others[1])} size={s} />
        </span>
        <span className="msg-stack-b">
          <Avatar user={users.get(others[0])} size={s} />
        </span>
      </span>
    )
  }
  const u = users.get(others[0])
  return <Avatar user={u ?? { username: displayName(u) }} size={size} />
}
