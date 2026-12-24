import { AnimatePresence, motion } from 'motion/react'
import QRCode from 'qrcode'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { ActionList, Sheet } from '../components/Sheet'
import { WeekStrip } from '../components/WeekStrip'
import {
  acceptFriend,
  cancelFriendRequest,
  getUserByUsername,
  rejectFriend,
  requestFriend,
  setBlocked,
  setFriendFlags,
  unfriend,
} from '../data/api'
import {
  useBlocklist,
  useFriendGroups,
  useMutualFriends,
  useProfileWeeks,
  useUid,
  useUser,
  useUserInfo,
  useWeekMedia,
} from '../data/hooks'
import type { FriendDoc, UserDoc } from '../data/types'
import { errorMessage } from '../lib/errors'
import { navHints } from '../lib/keys'
import { toast, useUI } from '../lib/ui'
import { currentWeekId, profileWeekIds, weekNumber, weekRangeLabel } from '../lib/weeks'
import { toStrip } from './Home'
import { KeysSheet } from './Keys'
import { RecapSheet } from './Recap'
import './profile.css'
import { useParamFlag } from '../lib/useParamFlag'

export function ProfileByUsername() {
  const { username } = useParams()
  const [uid, setUid] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!username) return
    getUserByUsername(username.replace(/^@/, ''))
      .then(setUid)
      .catch(() => setUid(null))
  }, [username])
  if (uid === undefined) return null
  if (uid === null)
    return (
      <div className="empty-state">
        <h3>No one here</h3>
        <p>We couldn't find @{username}.</p>
      </div>
    )
  return <Navigate to={`/u/${uid}`} replace />
}

export function Profile() {
  const params = useParams()
  const me = useUid()
  const uid = params.uid ?? me
  const isMe = uid === me
  const { data: user, loading } = useUser(uid)
  const { data: info } = useUserInfo(uid)
  const { byId, loading: friendsLoading } = useFriendGroups()
  const friend = uid ? byId.get(uid) : undefined
  const isFriend = friend?.status === 'accepted'
  const canSee = isMe || isFriend
  const weeksQ = useProfileWeeks(canSee ? uid : null)
  const [share, setShare] = useState(false)
  const [keys, setKeys] = useState(false)
  // Keep the week while the sheet animates closed so its content isn't remounted.
  const [recap, setRecap] = useState<{ week: string; open: boolean }>({ week: currentWeekId(), open: false })
  const openRecap = useCallback((week: string) => setRecap({ week, open: true }), [])
  const [menu, setMenu] = useState(false)
  useParamFlag('keys', useCallback(() => setKeys(true), []))
  useParamFlag('recap', useCallback(() => openRecap(currentWeekId()), [openRecap]))
  const navigate = useNavigate()
  const openComposer = useUI((s) => s.openComposer)
  const thisWeek = currentWeekId()

  const weeks = canSee ? profileWeekIds(weeksQ.data?.weeks, thisWeek, isMe) : []

  if (!uid) return null
  if (!loading && !user)
    return (
      <div className="page-wrap">
        <div className="empty-state">
          <Icon name="profile" size={40} stroke={1.3} />
          <h3>Profile unavailable</h3>
          <p>This account doesn't exist or isn't visible to you.</p>
        </div>
      </div>
    )

  return (
    <div className="page-wrap profile">
      <header className="prof-head">
        <div className="prof-names">
          <h1 className="display prof-username">
            {user?.username ?? <span className="skel" style={{ display: 'inline-block', width: 220, height: 50, borderRadius: 10 }} />}
          </h1>
          {user?.fullName && <p className="prof-fullname">{user.fullName}</p>}
        </div>
        <Avatar user={user} size={96} />
      </header>

      <ul className="prof-stats">
        <li>
          <Icon name="calendar" size={19} />
          Weeks Posted: {info?.numWeeksPosted ?? weeksQ.data?.weeks.length ?? '—'}
        </li>
        {info?.homebase && (
          <li>
            <Icon name="building" size={19} />
            Homebase: {info.homebase}
          </li>
        )}
        {info?.lastLocation && (
          <li>
            <Icon name="location" size={19} />
            Last photo: {info.lastLocation}
          </li>
        )}
        {!isMe && <MutualLine key={uid} uid={uid} />}
      </ul>

      <div className="prof-actions">
        {isMe ? (
          <>
            <button className="pill" onClick={() => openRecap(thisWeek)} aria-keyshortcuts="R">
              Recaps
            </button>
            <button className="pill" onClick={() => setShare(true)}>
              Share Profile
            </button>
            <button className="pill" onClick={() => setKeys(true)} title="Manage keys" aria-keyshortcuts="K">
              <Icon name="key" size={18} /> Keys
            </button>
            <Link className="pill prof-gear" to="/settings" aria-label="Settings" data-shortcut={navHints['/settings']}>
              <Icon name="gear" size={20} />
            </Link>
          </>
        ) : (
          <>
            <RelationButton uid={uid} friend={friend} user={user} />
            {isFriend && (
              <button className="pill" onClick={() => navigate(`/messages/to/${uid}`)}>
                Message
              </button>
            )}
            <button className="pill prof-gear" onClick={() => setMenu(true)} aria-label="More">
              <Icon name="more" size={20} />
            </button>
          </>
        )}
      </div>

      {!isMe && isFriend && (friend?.hasGivenKey || friend?.hasReceivedKey) && (
        <div className="prof-keys">
          {friend?.hasReceivedKey && (
            <span>
              <Icon name="key" size={16} /> {user?.username} gave you a key — you can see their whole history.
            </span>
          )}
          {friend?.hasGivenKey && (
            <span>
              <Icon name="key" size={16} /> You gave {user?.username} your key.
            </span>
          )}
        </div>
      )}

      {!isMe && friendsLoading ? (
        <div className="home-strip-skel"><span className="skel" /></div>
      ) : !canSee ? (
        <div className="empty-state prof-locked">
          <Icon name="lock" size={36} stroke={1.4} />
          <h3>Friends only</h3>
          <p>Become friends with {user?.username ?? 'them'} to see their weeks.</p>
        </div>
      ) : (
        <div className="prof-weeks">
          {weeks.map((w, i) => (
            <WeekSection
              key={`${uid}:${w}`}
              uid={uid}
              weekId={w}
              index={i}
              isMe={isMe}
              onAdd={isMe && w === thisWeek ? () => openComposer() : undefined}
            />
          ))}
          {isMe && weeksQ.isLoading && (
            <div className="prof-week" aria-label="Loading older weeks">
              <span className="skel" style={{ width: 160, height: 18, borderRadius: 6, display: 'block', marginBottom: 12 }} />
              <span className="skel" style={{ width: '70%', height: 176, borderRadius: 12, display: 'block' }} />
            </div>
          )}
          {weeksQ.error ? (
            <p className="muted">{errorMessage(weeksQ.error, "Couldn't load week history.")}</p>
          ) : !isMe && !weeksQ.isLoading && (
            <p className="prof-no-weeks muted">No recent photos to show.</p>
          )}
          {!isMe && !friend?.hasReceivedKey && (
            <div className="prof-keyhint">
              <Icon name="key" size={22} />
              <p>
                Friends can see the last four weeks. Ask {user?.username} for a key to see older posts.
              </p>
            </div>
          )}
        </div>
      )}

      <ShareProfileSheet open={share} onClose={() => setShare(false)} user={user} />
      {isMe && <KeysSheet open={keys} onClose={() => setKeys(false)} />}
      {isMe && <RecapSheet open={recap.open} onClose={() => setRecap((r) => ({ ...r, open: false }))} initialWeek={recap.week} />}
      {!isMe && <ProfileMenu open={menu} onClose={() => setMenu(false)} uid={uid} friend={friend} user={user} />}
    </div>
  )
}

function MutualLine({ uid }: { uid: string }) {
  const { data } = useMutualFriends(uid)
  const [open, setOpen] = useState(false)
  if (!data?.length) return null
  const label = `${data.length} mutual ${data.length === 1 ? 'friend' : 'friends'}`
  return (
    <li>
      <button className="prof-mutual" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="prof-mutual-stack">
          {data.slice(0, 3).map((m) => (
            <MiniAvatar key={m} uid={m} />
          ))}
        </span>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Friends in Common" width={420}>
        <div className="row-list">
          {data.map((m) => (
            <MutualRow key={m} uid={m} onPick={() => setOpen(false)} />
          ))}
        </div>
      </Sheet>
    </li>
  )
}

function MutualRow({ uid, onPick }: { uid: string; onPick: () => void }) {
  const { data } = useUser(uid)
  return (
    <Link to={`/u/${uid}`} className="row" onClick={onPick}>
      <Avatar user={data} size={44} />
      <span className="row-text">
        <b>{data?.username ?? '…'}</b>
        <small>{data?.fullName}</small>
      </span>
    </Link>
  )
}

function MiniAvatar({ uid }: { uid: string }) {
  const { data } = useUser(uid)
  return <Avatar user={data} size={22} />
}

function WeekSection({
  uid,
  weekId,
  index,
  isMe,
  onAdd,
}: {
  uid: string
  weekId: string
  index: number
  isMe: boolean
  onAdd?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(index < 3)
  useEffect(() => {
    if (visible || !ref.current) return
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setVisible(true), { rootMargin: '600px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [visible])
  const { data: items, error } = useWeekMedia(visible ? uid : null, weekId)
  const openViewer = useUI((s) => s.openViewer)
  const locked = error && 'code' in error && error.code === 'permission-denied'

  if (visible && items && items.length === 0 && !onAdd && !error) return null

  return (
    <section ref={ref} className="prof-week">
      <div className="prof-week-head">
        <b>Week {weekNumber(weekId)}</b>
        <span className="muted">{weekRangeLabel(weekId)}</span>
      </div>
      <div className="prof-week-strip">
        {error ? (
          <div className="prof-week-locked">
            {locked ? (
              <>
                <Icon name="lock" size={18} />
                {!isMe && weekId === currentWeekId() ? 'Post to see this week' : 'This week is locked'}
              </>
            ) : errorMessage(error, "Couldn't load photos.")}
          </div>
        ) : !items ? (
          <div className="home-strip-skel">
            <span className="skel" />
            <span className="skel" />
          </div>
        ) : (
          <WeekStrip
            items={toStrip(items)}
            size="lg"
            onOpen={(i) => openViewer({ items, index: i, context: `Week ${weekNumber(weekId)}` })}
            onAdd={onAdd}
          />
        )}
      </div>
    </section>
  )
}

function RelationButton({ uid, friend, user }: { uid: string; friend?: FriendDoc; user?: UserDoc | null }) {
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast(ok)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  const status = friend?.status
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={status ?? 'none'} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} style={{ display: 'flex', gap: 8 }}>
        {status === 'accepted' ? (
          <button className="pill ghost" disabled>
            <Icon name="check" size={17} stroke={2.4} /> Friends
          </button>
        ) : status === 'outboundRequestPending' ? (
          <button className="pill ghost" disabled={busy} onClick={() => run(() => cancelFriendRequest(uid))}>
            Requested
          </button>
        ) : status === 'inboundRequestPending' ? (
          <>
            <button className="pill solid" disabled={busy} onClick={() => run(() => acceptFriend(uid), `You and ${user?.username} are now friends`)}>
              Accept
            </button>
            <button className="pill" disabled={busy} onClick={() => run(() => rejectFriend(uid))}>
              Decline
            </button>
          </>
        ) : (
          <button
            className="pill solid"
            disabled={busy || user?.friendRequestsLocked}
            onClick={() => run(() => requestFriend(uid), 'Request sent')}
          >
            <Icon name="user-plus" size={18} /> {user?.friendRequestsLocked ? 'Requests locked' : 'Add friend'}
          </button>
        )}
      </motion.span>
    </AnimatePresence>
  )
}

function ProfileMenu({
  open,
  onClose,
  uid,
  friend,
  user,
}: {
  open: boolean
  onClose: () => void
  uid: string
  friend?: FriendDoc
  user?: UserDoc | null
}) {
  const blocked = useBlocklist().has(uid)
  const { keysGiven } = useFriendGroups()
  const [confirm, setConfirm] = useState<null | 'unfriend' | 'block'>(null)
  const isFriend = friend?.status === 'accepted'
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) toast(ok)
      setConfirm(null)
      onClose()
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }
  const name = user?.username ?? 'them'
  return (
    <Sheet open={open} onClose={() => (setConfirm(null), onClose())} title={confirm ? (confirm === 'block' ? `Block ${name}?` : `Unfriend ${name}?`) : name} width={400}>
      {confirm ? (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            {confirm === 'block'
              ? `${name} won't be able to find you, see your weeks or message you.`
              : `You'll stop seeing each other's weeks. You can add them again later.`}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="pill ghost block" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              className="pill block"
              style={{ background: 'var(--red)', borderColor: 'var(--red)', color: '#fff' }}
              onClick={() => (confirm === 'block' ? run(() => setBlocked(uid, true), 'Blocked') : run(() => unfriend(uid), 'Unfriended'))}
            >
              {confirm === 'block' ? 'Block' : 'Unfriend'}
            </button>
          </div>
        </>
      ) : (
        <ActionList
          actions={[
            {
              label: friend?.hasGivenKey ? 'Take back your key' : 'Give your key',
              icon: 'key',
              hidden: !isFriend,
              onClick: () => {
                if (!friend?.hasGivenKey && keysGiven.length >= 1)
                  return toast('Free accounts can give one key — take back your other key first.', 'error')
                void run(() => setFriendFlags(uid, { hasGivenKey: !friend?.hasGivenKey }), friend?.hasGivenKey ? 'Key taken back' : `${name} can now see all your weeks`)
              },
            },
            {
              label: friend?.hasMutedInFeed ? 'Unmute in feed' : 'Mute in feed',
              icon: 'eye-off',
              hidden: !isFriend,
              onClick: () => run(() => setFriendFlags(uid, { hasMutedInFeed: !friend?.hasMutedInFeed })),
            },
            {
              label: friend?.hasDisabledPostNotifications ? 'Turn on post notifications' : 'Turn off post notifications',
              icon: 'bell',
              hidden: !isFriend,
              onClick: () => run(() => setFriendFlags(uid, { hasDisabledPostNotifications: !friend?.hasDisabledPostNotifications })),
            },
            {
              label: 'Copy profile link',
              icon: 'link',
              hidden: !user?.username,
              onClick: () => run(() => navigator.clipboard.writeText(`https://retro.app/u/${user!.username}`), 'Link copied'),
            },
            { label: 'Unfriend', icon: 'close', hidden: !isFriend, danger: true, onClick: () => setConfirm('unfriend') },
            blocked
              ? { label: 'Unblock', icon: 'check', onClick: () => run(() => setBlocked(uid, false), 'Unblocked') }
              : { label: 'Block', icon: 'eye-off', danger: true, onClick: () => setConfirm('block') },
          ]}
        />
      )}
    </Sheet>
  )
}

function ShareProfileSheet({ open, onClose, user }: { open: boolean; onClose: () => void; user?: UserDoc | null }) {
  const [qr, setQr] = useState<string>('')
  const url = user?.username ? `https://retro.app/u/${user.username}` : ''
  useEffect(() => {
    if (!open || !url) return
    QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: '#000000', light: '#ffffff' } }).then(setQr)
  }, [open, url])
  return (
    <Sheet open={open} onClose={onClose} title="Share profile" width={420}>
      <div className="share-prof">
        <motion.div className="share-qr" initial={{ rotate: -4, scale: 0.9 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
          {qr && <img src={qr} alt="Profile QR code" />}
          <span className="share-qr-avatar">
            <Avatar user={user} size={56} />
          </span>
        </motion.div>
        <b className="display share-name">{user?.username}</b>
        <p className="muted">Friends can scan this to add you.</p>
        <button
          className="pill solid block lg"
          onClick={() => navigator.clipboard.writeText(url).then(() => toast('Link copied'))}
        >
          <Icon name="link" size={18} /> Copy link
        </button>
      </div>
    </Sheet>
  )
}
