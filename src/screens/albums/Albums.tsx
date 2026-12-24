import { motion, type Variants } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { useJournal, useJournalCounts, useJournalRecent, useJournalSeen, useMyJournals, useUid } from '../../data/hooks'
import { errorMessage } from '../../lib/errors'
import { BookCover } from './Cover'
import { CreateAlbumSheet } from './CreateAlbum'
import { plural, secOf } from './albumUtils'
import './albums.css'

export { AlbumScreen } from './AlbumDetail'

const gridV: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05, delayChildren: 0.05 } } }
const cardV: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 320, damping: 30 } },
}

export function AlbumsScreen() {
  const { data, loading, error } = useMyJournals()
  const seen = useJournalSeen()
  const [creating, setCreating] = useState(false)
  const [sortKeys, setSortKeys] = useState<Record<string, number>>({})
  const report = useCallback(
    (id: string, t: number) => setSortKeys((s) => (s[id] === t ? s : { ...s, [id]: t })),
    [],
  )

  const ids = useMemo(
    () =>
      (data ?? [])
        .filter((j) => !j.membershipStatus || j.membershipStatus === 'joined')
        .map((j) => j.id)
        .sort((a, b) => (sortKeys[b] ?? 0) - (sortKeys[a] ?? 0)),
    [data, sortKeys],
  )

  return (
    <div className="page-wrap wide alb-page">
      <PageHeader
        title="Albums"
        subtitle={ids.length ? plural(ids.length, 'album') : undefined}
        actions={
          <button className="pill solid" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} stroke={2.2} />
            New album
          </button>
        }
      />

      {loading ? (
        <div className="alb-grid">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="alb-card">
              <div className="skel alb-cover-skel" />
              <div className="skel alb-line-skel" style={{ width: '70%' }} />
              <div className="skel alb-line-skel sm" style={{ width: '45%' }} />
            </div>
          ))}
        </div>
      ) : error && !ids.length ? (
        <div className="empty-state">
          <Icon name="book" size={40} />
          <h3>Couldn't load albums</h3>
          <p>{errorMessage(error)}</p>
        </div>
      ) : !ids.length ? (
        <div className="empty-state">
          <div className="alb-empty-cover">
            <BookCover look={{ name: 'Your first album', coverFont: 'roslindale', coverGradientVariant: '173374' }} tilt />
          </div>
          <h3>Make an album</h3>
          <p>Share photos and notes with friends.</p>
          <button className="pill solid" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} stroke={2.2} />
            New album
          </button>
        </div>
      ) : (
        <motion.div className="alb-grid" variants={gridV} initial="hidden" animate="show">
          {ids.map((id) => (
            <AlbumCard key={id} id={id} seenAt={seen.data?.[id]} seenReady={!seen.loading} onSortKey={report} />
          ))}
        </motion.div>
      )}

      <CreateAlbumSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

function AlbumCard({
  id,
  seenAt,
  seenReady,
  onSortKey,
}: {
  id: string
  seenAt: number | undefined
  seenReady: boolean
  onSortKey: (id: string, t: number) => void
}) {
  const uid = useUid()
  const j = useJournal(id)
  const media = useJournalRecent(id)
  const counts = useJournalCounts(id)
  const journal = j.data

  const { lastAny, lastOther } = useMemo(() => {
    let lastAny = 0
    let lastOther = 0
    for (const m of media.data ?? []) {
      const t = secOf(m.uploadedAt) || secOf(m.createdAt)
      if (t > lastAny) lastAny = t
      if (m.creatorId !== uid && t > lastOther) lastOther = t
    }
    return { lastAny, lastOther }
  }, [media.data, uid])

  const sortKey = Math.max(lastAny, secOf(journal?.updatedAt), secOf(journal?.createdAt))
  useEffect(() => onSortKey(id, sortKey), [id, sortKey, onSortKey])

  if (j.loading) {
    return (
      <motion.div className="alb-card" variants={cardV}>
        <div className="skel alb-cover-skel" />
        <div className="skel alb-line-skel" style={{ width: '70%' }} />
        <div className="skel alb-line-skel sm" style={{ width: '45%' }} />
      </motion.div>
    )
  }
  if (!journal) return null

  const unseen = seenReady && lastOther > 0 && lastOther > (seenAt ?? 0)
  const nMembers = counts.data?.members ?? 0
  const nPhotos = counts.data?.photos ?? 0

  return (
    <motion.div className="alb-card" variants={cardV} layout="position">
      <Link to={`/albums/${id}`} className="alb-card-link" aria-label={journal.name || 'Album'}>
        <BookCover look={journal} tilt>
          {unseen && <span className="dot alb-unseen" aria-label="New photos" />}
        </BookCover>
      </Link>
      <div className="alb-card-meta">
        <Link to={`/albums/${id}`} className="alb-card-name">
          {journal.name || 'Untitled album'}
        </Link>
        <small>
          {counts.isPending ? (
            <span className="skel alb-inline-skel" />
          ) : (
            `${plural(nMembers, 'member')} · ${plural(nPhotos, 'photo')}`
          )}
        </small>
      </div>
    </motion.div>
  )
}
