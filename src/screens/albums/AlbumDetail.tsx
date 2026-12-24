import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icon'
import { markJournalSeen } from '../../data/api'
import { useJournal, useJournalMedia, useJournalMembers, useJournalNotes, useMyJournals, useUid, useUser } from '../../data/hooks'
import type { JournalMemberDoc, MediaDoc } from '../../data/types'
import { errorMessage } from '../../lib/errors'
import { useUI } from '../../lib/ui'
import { AlbumSettingsSheet, ShareSheet } from './AlbumSettings'
import { BookCover } from './Cover'
import { JustifiedGrid } from './JustifiedGrid'
import { AddNoteSheet, NoteBubble } from './Notes'
import { buildSections, permsOf, plural, secOf } from './albumUtils'
import './albums.css'

type Panel = null | 'settings' | 'share' | 'note'

export function AlbumScreen() {
  const { id = '' } = useParams()
  const uid = useUid()
  const j = useJournal(id || null)
  const media = useJournalMedia(id || null)
  const members = useJournalMembers(id || null)
  const notes = useJournalNotes(id || null)
  const mine = useMyJournals()
  const openViewer = useUI((s) => s.openViewer)
  const openComposer = useUI((s) => s.openComposer)
  const [panel, setPanel] = useState<Panel>(null)

  const journal = j.data
  const memberList = useMemo(() => members.data ?? [], [members.data])
  const me = memberList.find((m) => m.id === uid)
  const perms = permsOf(journal, me, uid)
  const flags = mine.data?.find((x) => x.id === id)
  const order = journal?.mediaSortOrder === 'oldest_first' ? 'oldest_first' : 'newest_first'

  // Mark seen on open and again on leave (covers photos that arrived while viewing).
  useEffect(() => {
    if (!id || !uid) return
    markJournalSeen(id).catch(() => {})
    return () => void markJournalSeen(id).catch(() => {})
  }, [id, uid])

  const { pinned, sections, ordered } = useMemo(() => {
    const all = notes.data ?? []
    const pinned = all.filter((n) => n.pinnedAt).sort((a, b) => secOf(b.pinnedAt) - secOf(a.pinnedAt))
    const sections = buildSections(
      media.data ?? [],
      all.filter((n) => !n.pinnedAt),
      order,
    )
    return { pinned, sections, ordered: sections.flatMap((s) => s.media) }
  }, [notes.data, media.data, order])

  const open = (m: MediaDoc) =>
    openViewer({ items: ordered, index: Math.max(0, ordered.findIndex((x) => x.id === m.id)), context: journal?.name || 'Album' })

  if (j.loading) return <DetailSkeleton />

  if (!journal) {
    const denied = j.error && /permission|access/i.test(`${(j.error as { code?: string }).code ?? ''} ${j.error.message}`)
    return (
      <div className="page-wrap wide">
        <BackLink />
        <div className="empty-state">
          <Icon name={denied ? 'lock' : 'book'} size={40} />
          <h3>{denied ? 'No access' : 'Album not found'}</h3>
          <p>{denied ? "You're not a member of this album." : j.error ? errorMessage(j.error) : 'It may have been deleted, or you may have left it.'}</p>
          <Link to="/albums" className="pill">
            All albums
          </Link>
        </div>
      </div>
    )
  }

  const nPhotos = media.data?.length ?? 0
  const contentLoading = media.loading || notes.loading
  const empty = !contentLoading && !nPhotos && !(notes.data?.length ?? 0)

  return (
    <div className="page-wrap wide alb-page">
      <div className="alb-detail">
        <aside className="alb-hero">
          <BackLink />
          <motion.div
            className="alb-hero-cover"
            initial={{ opacity: 0, y: 16, rotateY: -12 }}
            animate={{ opacity: 1, y: 0, rotateY: 0 }}
            transition={{ type: 'spring', stiffness: 200, damping: 24 }}
            style={{ transformPerspective: 1000 }}
          >
            <BookCover look={journal} tilt />
          </motion.div>
          <h1 className="display alb-hero-title">{journal.name || 'Untitled album'}</h1>
          <div className="alb-hero-stats">
            {members.loading || media.loading ? (
              <span className="skel alb-inline-skel" />
            ) : (
              `${plural(memberList.length, 'member')} · ${plural(nPhotos, 'photo')}`
            )}
          </div>
          <MemberStack members={memberList} onClick={() => setPanel('settings')} />
          <div className="alb-hero-actions">
            <button className="pill solid" onClick={() => openComposer({ albumId: id })}>
              <Icon name="camera" size={18} />
              Add photos
            </button>
            <button className="pill" onClick={() => setPanel('note')}>
              <Icon name="note" size={18} />
              Add note
            </button>
            <button className="pill" onClick={() => setPanel('share')}>
              <Icon name="share" size={18} />
              Share
            </button>
            <button className="icon-btn alb-more" aria-label="Album settings" onClick={() => setPanel('settings')}>
              <Icon name="more" size={22} />
            </button>
          </div>
        </aside>

        <main className="alb-content">
          {pinned.length > 0 && (
            <section className="alb-section">
              <h2 className="alb-section-head">
                <Icon name="pin" size={14} stroke={2} /> Pinned
              </h2>
              {pinned.map((n) => (
                <NoteBubble key={n.id} note={n} journalId={id} uid={uid} canModerate={perms.isAdmin} showDate />
              ))}
            </section>
          )}

          {contentLoading && !nPhotos ? (
            <ContentSkeleton />
          ) : empty ? (
            <div className="empty-state alb-content-empty">
              <Icon name="image" size={40} />
              <h3>Nothing here yet</h3>
              <p>Add photos or write a note.</p>
              <div className="alb-inline-actions">
                <button className="pill solid" onClick={() => openComposer({ albumId: id })}>
                  Add photos
                </button>
                <button className="pill" onClick={() => setPanel('note')}>
                  Add note
                </button>
              </div>
            </div>
          ) : (
            sections.map((s) => (
              <motion.section
                key={s.key}
                className="alb-section"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '0px 0px -40px 0px' }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              >
                <h2 className="alb-section-head">
                  {s.label}
                  {s.media.length > 0 && <span className="muted">{plural(s.media.length, 'photo')}</span>}
                </h2>
                {s.notes.map((n) => (
                  <NoteBubble key={n.id} note={n} journalId={id} uid={uid} canModerate={perms.isAdmin} />
                ))}
                {s.media.length > 0 && <JustifiedGrid items={s.media} onOpen={open} />}
              </motion.section>
            ))
          )}
        </main>
      </div>

      <AddNoteSheet open={panel === 'note'} onClose={() => setPanel(null)} journalId={id} />
      <ShareSheet open={panel === 'share'} onClose={() => setPanel(null)} journal={journal} perms={perms} />
      <AlbumSettingsSheet
        open={panel === 'settings'}
        onClose={() => setPanel(null)}
        journal={journal}
        members={memberList}
        perms={perms}
        uid={uid}
        flags={flags}
      />
    </div>
  )
}

function BackLink() {
  return (
    <Link to="/albums" className="alb-back">
      <Icon name="chevron-left" size={18} stroke={2.2} />
      Albums
    </Link>
  )
}

function MemberStack({ members, onClick }: { members: JournalMemberDoc[]; onClick: () => void }) {
  if (!members.length) return null
  const shown = members.slice(0, 6)
  return (
    <button className="alb-stack" onClick={onClick} aria-label="Members">
      {shown.map((m) => (
        <StackAvatar key={m.id} uid={m.id} />
      ))}
      {members.length > shown.length && <span className="alb-stack-more">+{members.length - shown.length}</span>}
    </button>
  )
}

function StackAvatar({ uid }: { uid: string }) {
  const user = useUser(uid).data
  return (
    <span className="alb-stack-item" title={user?.username}>
      <Avatar user={user} size={34} ring />
    </span>
  )
}

function ContentSkeleton() {
  return (
    <div className="alb-section">
      <div className="skel alb-line-skel" style={{ width: 140, height: 16 }} />
      {[0, 1].map((r) => (
        <div key={r} className="alb-skel-row">
          {[1.4, 0.8, 1, 1.3].map((f, i) => (
            <div key={i} className="skel" style={{ flex: f }} />
          ))}
        </div>
      ))}
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="page-wrap wide alb-page">
      <div className="alb-detail">
        <aside className="alb-hero">
          <div className="skel alb-line-skel" style={{ width: 80 }} />
          <div className="alb-hero-cover">
            <div className="skel alb-cover-skel" />
          </div>
          <div className="skel alb-line-skel" style={{ width: '80%', height: 34 }} />
          <div className="skel alb-line-skel sm" style={{ width: '50%' }} />
        </aside>
        <main className="alb-content">
          <ContentSkeleton />
        </main>
      </div>
    </div>
  )
}
