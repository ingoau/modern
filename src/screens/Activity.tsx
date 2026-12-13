import { doc, getDoc } from 'firebase/firestore'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { PageHeader } from '../components/PageHeader'
import { Thumb } from '../components/Thumb'
import { acceptFriend, rejectFriend } from '../data/api'
import { useActivity, useFriendGroups, useReceivedFeedback, useUid, useUser } from '../data/hooks'
import type { ActivityDoc, MediaDoc } from '../data/types'
import { errorMessage } from '../lib/errors'
import { db } from '../lib/firebase'
import { toast, useUI } from '../lib/ui'
import { shortAgo, toDate } from '../lib/weeks'
import './activity.css'
import { routeForDeeplink } from '../lib/deeplinks'

type Filter = 'all' | 'comments' | 'likes' | 'requests' | 'tagged'

type Row = {
  id: string
  kind: 'like' | 'comment' | 'activity'
  uid?: string
  text: string
  title?: string
  createdAt: number
  mediaURL?: string
  mediaId?: string
  weekId?: string
  journalId?: string
  mediaOwner?: string
  renderType?: ActivityDoc['customRenderType']
  deeplink?: string
  externalLink?: string
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'comments', label: 'Comments' },
  { id: 'likes', label: 'Likes' },
  { id: 'requests', label: 'Requests' },
  { id: 'tagged', label: 'Tagged' },
]

function matches(r: Row, f: Filter) {
  if (f === 'all') return true
  if (f === 'likes') return r.kind === 'like' || r.renderType === 'commentLike' || r.renderType === 'likeOnCommentMention'
  if (f === 'comments') return r.kind === 'comment' || r.renderType === 'alsoCommented'
  if (f === 'requests') return r.renderType === 'friendRequest' || r.renderType === 'friendRequestAccepted'
  return r.renderType === 'taggedInMedia' || r.renderType === 'tagSuggestion'
}

function bucket(sec: number) {
  const d = toDate(sec)
  if (!d) return 'Earlier'
  const days = (Date.now() - d.getTime()) / 86400000
  if (days < 1 && d.getDate() === new Date().getDate()) return 'Today'
  if (days < 7) return 'This week'
  if (days < 31) return 'This month'
  return 'Earlier'
}

export function Activity() {
  const me = useUid()
  const [filter, setFilter] = useState<Filter>('all')
  const activity = useActivity(150)
  const comments = useReceivedFeedback('receivedComments', 80)
  const likes = useReceivedFeedback('receivedLikes', 80)

  const rows = useMemo(() => {
    const out: Row[] = []
    for (const a of activity.data ?? [])
      out.push({
        id: `a:${a.id}`,
        kind: 'activity',
        uid: a.uid,
        text: a.text,
        title: a.title,
        createdAt: a.createdAt,
        mediaURL: a.targetMediaURL,
        mediaId: a.targetMediaId,
        weekId: a.targetMediaWeekId,
        journalId: a.targetMediaJournalId,
        mediaOwner: a.targetMediaAuthorId,
        renderType: a.customRenderType,
        deeplink: a.deeplink,
        externalLink: a.externalLink,
      })
    for (const c of comments.data ?? [])
      if (c.uid !== me)
        out.push({
          id: `c:${c.id}`,
          kind: 'comment',
          uid: c.uid,
          text: c.text,
          createdAt: c.createdAt,
          mediaURL: c.targetMediaURL,
          mediaId: c.targetMediaId,
          weekId: c.targetMediaWeekId,
          journalId: c.targetMediaJournalId,
          mediaOwner: c.targetMediaCreatorId,
        })
    for (const l of likes.data ?? [])
      if (l.uid !== me)
        out.push({
          id: `l:${l.id}`,
          kind: 'like',
          uid: l.uid,
          text: '',
          createdAt: l.createdAt,
          mediaURL: l.targetMediaURL,
          mediaId: l.targetMediaId,
          weekId: l.targetMediaWeekId,
          journalId: l.targetMediaJournalId,
          mediaOwner: l.targetMediaCreatorId,
        })
    return out.sort((a, b) => (toDate(b.createdAt)?.getTime() ?? 0) - (toDate(a.createdAt)?.getTime() ?? 0))
  }, [activity.data, comments.data, likes.data, me])

  const visible = rows.filter((r) => matches(r, filter))
  const loading = activity.loading && comments.loading
  const groups = useMemo(() => {
    const g: [string, Row[]][] = []
    for (const r of visible) {
      const b = bucket(toDate(r.createdAt)!.getTime() / 1000)
      const last = g[g.length - 1]
      if (last && last[0] === b) last[1].push(r)
      else g.push([b, [r]])
    }
    return g
  }, [visible])

  return (
    <div className="page-wrap narrow activity">
      <PageHeader title="Activity" />
      <div className="chips act-filters">
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? 'on' : ''}`} onClick={() => setFilter(f.id)}>
            {filter === f.id && <motion.span layoutId="act-chip" className="act-chip-bg" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
            <span style={{ position: 'relative' }}>{f.label}</span>
          </button>
        ))}
      </div>
      {loading ? (
        <div className="row-list">
          {Array.from({ length: 8 }, (_, i) => (
            <div className="row" key={i}>
              <span className="skel" style={{ width: 44, height: 44, borderRadius: 99 }} />
              <span className="skel" style={{ flex: 1, height: 16, borderRadius: 6 }} />
              <span className="skel" style={{ width: 44, height: 56, borderRadius: 8 }} />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-state">
          <Icon name="bell" size={40} stroke={1.3} />
          <h3>Nothing yet</h3>
          <p>Likes, comments, tags and friend requests will show up here.</p>
        </div>
      ) : (
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={filter} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {groups.map(([label, list]) => (
              <section key={label} className="act-group">
                <h3 className="section-title">{label}</h3>
                <div className="row-list">
                  {list.map((r, i) => (
                    <ActivityRow key={r.id} row={r} index={i} me={me} />
                  ))}
                </div>
              </section>
            ))}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  )
}

function ActivityRow({ row, index, me }: { row: Row; index: number; me: string | null }) {
  const { data: user } = useUser(row.uid)
  const openViewer = useUI((s) => s.openViewer)
  const navigate = useNavigate()
  const { byId } = useFriendGroups()
  const pending = row.renderType === 'friendRequest' && row.uid && byId.get(row.uid)?.status === 'inboundRequestPending'

  async function open() {
    if (row.mediaId) {
      const owner = row.mediaOwner ?? me
      const path = row.journalId
        ? `journals/${row.journalId}/media/${row.mediaId}`
        : owner && row.weekId
          ? `users/${owner}/media/${row.weekId}/items/${row.mediaId}`
          : null
      if (path) {
        try {
          const snap = await getDoc(doc(db, path))
          if (!snap.exists()) return toast('That photo was deleted.')
          const m = { id: snap.id, ...snap.data(), ...(row.journalId ? { journalId: row.journalId } : { weekId: row.weekId }) } as MediaDoc
          openViewer({ items: [m], index: 0 })
        } catch (err) {
          toast(errorMessage(err, "Couldn't open that photo."), 'error')
        }
        return
      }
    }
    if (row.externalLink) return window.open(row.externalLink, '_blank', 'noopener')
    const dl = row.deeplink ? routeForDeeplink(row.deeplink) : null
    if (dl) return navigate(dl)
    if (row.uid) navigate(`/u/${row.uid}`)
  }

  const name = <b>{user?.username ?? ''}</b>
  const body =
    row.kind === 'like' ? (
      <>
        {name} liked your photo
      </>
    ) : row.kind === 'comment' ? (
      <>
        {name} commented: <span className="act-quote">{row.text}</span>
      </>
    ) : (
      <>
        {row.title && <b>{row.title} </b>}
        {renderActivityText(row.text, user?.username)}
      </>
    )

  return (
    <motion.div
      className="row act-row"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 15) * 0.02 }}
      onClick={open}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && open()}
    >
      <span className="act-avatar">
        {row.uid ? (
          <Link to={`/u/${row.uid}`} onClick={(e) => e.stopPropagation()}>
            <Avatar user={user} size={44} />
          </Link>
        ) : (
          <span className="act-sys">
            <Icon name="sparkle" size={20} />
          </span>
        )}
        {row.kind === 'like' && (
          <span className="act-kind like">
            <Icon name="heart-fill" size={11} />
          </span>
        )}
        {row.kind === 'comment' && (
          <span className="act-kind">
            <Icon name="comment" size={11} stroke={2.4} />
          </span>
        )}
      </span>
      <span className="act-text">
        {body} <span className="muted act-time">{shortAgo(row.createdAt)}</span>
      </span>
      {pending ? (
        <span className="act-req" onClick={(e) => e.stopPropagation()}>
          <button className="pill sm solid" onClick={() => acceptFriend(row.uid!).then(() => toast('Friend added'), (e) => toast(errorMessage(e), 'error'))}>
            Accept
          </button>
          <button className="icon-btn sm" onClick={() => rejectFriend(row.uid!).catch((e) => toast(errorMessage(e), 'error'))} aria-label="Decline">
            <Icon name="close" size={16} stroke={2} />
          </button>
        </span>
      ) : (
        row.mediaURL && (
          <span className="act-thumb" data-media-id={row.mediaId}>
            <Thumb src={row.mediaURL} />
          </span>
        )
      )}
    </motion.div>
  )
}

/** Bold the leading username if the server text starts with it. */
function renderActivityText(text: string, username?: string) {
  if (username && text.startsWith(username)) {
    return (
      <>
        <b>{username}</b>
        {text.slice(username.length)}
      </>
    )
  }
  return text
}
