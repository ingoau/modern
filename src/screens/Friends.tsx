import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { PageHeader } from '../components/PageHeader'
import { Sheet } from '../components/Sheet'
import {
  acceptFriend,
  cancelFriendRequest,
  hideSuggestion,
  inviteByPhone,
  rejectFriend,
  requestFriend,
  searchUsers,
  type SearchHit,
} from '../data/api'
import { useFriendGroups, useFriendLimit, useFriendSuggestions, useMe, useUid, useUser } from '../data/hooks'
import type { FriendDoc } from '../data/types'
import { COUNTRIES, guessCountry, toE164 } from '../lib/countries'
import { errorMessage } from '../lib/errors'
import { toast } from '../lib/ui'
import './friends.css'
import { useParamFlag } from '../lib/useParamFlag'

async function run(fn: () => Promise<unknown>, ok?: string) {
  try {
    await fn()
    if (ok) toast(ok)
  } catch (err) {
    toast(errorMessage(err), 'error')
  }
}

export function Friends() {
  const groups = useFriendGroups()
  const limit = useFriendLimit()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [tab, setTab] = useState<'friends' | 'requests' | 'suggested'>('friends')
  const [invite, setInvite] = useState(false)
  useParamFlag('invite', useCallback(() => setInvite(true), []))
  const searchRef = useRef<HTMLInputElement>(null)

  // Focus only after the search field has mounted, even from Requests.
  const focusSearch = useRef(false)
  useParamFlag('search', useCallback(() => {
    setTab('suggested')
    if (searchRef.current) searchRef.current.focus()
    else focusSearch.current = true
  }, []))
  useEffect(() => {
    if (tab !== 'suggested' || !focusSearch.current) return
    searchRef.current?.focus()
    focusSearch.current = false
  }, [tab])

  const requestCount = groups.incoming.length
  const finding = tab === 'suggested'
  const search = finding ? q : filter
  const setSearch = finding ? setQ : setFilter
  const placeholder = finding ? 'Search everyone by username or name' : 'Filter your friends'

  return (
    <div className="page-wrap wide friends">
      <PageHeader
        title="Friends"
        subtitle={`${groups.accepted.length} of ${limit} friends`}
        actions={
          <button className="pill" onClick={() => setInvite(true)} aria-keyshortcuts="I">
            <Icon name="user-plus" size={18} /> Invite
          </button>
        }
      />
      <div className="fr-tabs" role="group" aria-label="Friends views">
        <button aria-pressed={tab === 'friends'} onClick={() => setTab('friends')}>Friends</button>
        <button aria-pressed={tab === 'requests'} onClick={() => setTab('requests')}>
          Requests {requestCount > 0 && <span className="fr-count">{requestCount}</span>}
        </button>
        <button aria-pressed={finding} onClick={() => setTab('suggested')}>Find people</button>
      </div>

      {tab !== 'requests' && (
        <div className="fr-search">
          <Icon name="search" size={20} />
          <input
            ref={searchRef}
            aria-label={placeholder}
            placeholder={placeholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (setSearch(''), e.currentTarget.blur())}
          />
          {search ? (
            <button
              className="icon-btn sm"
              onClick={() => {
                setSearch('')
                searchRef.current?.focus()
              }}
              aria-label="Clear"
            >
              <Icon name="close" size={16} stroke={2} />
            </button>
          ) : finding && <kbd>/</kbd>}
        </div>
      )}

      {finding ? (
        q.trim() ? <SearchResults q={q.trim()} byId={groups.byId} /> : <Suggestions />
      ) : groups.loading ? (
        <SkeletonRows />
      ) : groups.error ? (
        <p className="muted">{errorMessage(groups.error, "Couldn't load friends.")}</p>
      ) : tab === 'friends' ? (
        groups.accepted.length === 0 ? (
          <div className="empty-state">
            <Icon name="friends" size={36} stroke={1.3} />
            <h3>No friends yet</h3>
            <button className="pill" onClick={() => setTab('suggested')}>Find people</button>
          </div>
        ) : (
          <div className="fr-grid">
            {groups.accepted.map((f) => (
              <FriendRow key={f.id} friend={f} filter={filter} />
            ))}
            <p className="fr-no-match muted" role="status">No matching friends.</p>
          </div>
        )
      ) : (
        <section>
          {requestCount === 0 ? (
            <p className="muted fr-none">No incoming requests.</p>
          ) : (
            <>
              <h3 className="section-title">Received</h3>
              <div className="fr-grid">
                <AnimatePresence initial={false}>
                  {groups.incoming.map((f) => <RequestRow key={f.id} friend={f} />)}
                </AnimatePresence>
              </div>
            </>
          )}
          {groups.outgoing.length > 0 && (
            <>
              <h3 className="section-title fr-sent">Sent</h3>
              <div className="fr-grid">
                <AnimatePresence initial={false}>
                  {groups.outgoing.map((f) => <SentRow key={f.id} friend={f} />)}
                </AnimatePresence>
              </div>
            </>
          )}
          {groups.hiddenIncoming.length > 0 && (
            <Link to="/settings/privacy" className="fr-hidden">
              {groups.hiddenIncoming.length} hidden {groups.hiddenIncoming.length === 1 ? 'request' : 'requests'} <Icon name="arrow-right" size={14} />
            </Link>
          )}
        </section>
      )}
      <InviteSheet open={invite} onClose={() => setInvite(false)} />
    </div>
  )
}

function SkeletonRows() {
  return (
    <div className="fr-grid">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="row">
          <span className="skel" style={{ width: 44, height: 44, borderRadius: 99 }} />
          <span className="skel" style={{ width: 160, height: 16, borderRadius: 6 }} />
        </div>
      ))}
    </div>
  )
}

function FriendRow({ friend, filter }: { friend: FriendDoc; filter: string }) {
  const { data } = useUser(friend.id)
  const navigate = useNavigate()
  const f = filter.trim().toLowerCase()
  if (f && !`${data?.username ?? ''} ${data?.fullName ?? ''}`.toLowerCase().includes(f)) return null
  return (
    <div className="row fr-row">
      <Link to={`/u/${friend.id}`} className="fr-row-link">
        <Avatar user={data} size={44} />
        <span className="row-text">
          <b>{data?.username ?? '…'}</b>
          <small>{data?.fullName}</small>
        </span>
      </Link>
      <span className="fr-badges">
        {friend.hasGivenKey && (
          <span title="Has your key">
            <Icon name="key" size={16} />
          </span>
        )}
        {friend.hasMutedInFeed && (
          <span title="Muted in feed">
            <Icon name="eye-off" size={16} />
          </span>
        )}
      </span>
      <button className="icon-btn sm" title="Message" aria-label={`Message ${data?.username ?? 'friend'}`} onClick={() => navigate(`/messages/to/${friend.id}`)}>
        <Icon name="chat" size={19} />
      </button>
    </div>
  )
}

function RequestRow({ friend }: { friend: FriendDoc }) {
  const { data } = useUser(friend.id)
  const [busy, setBusy] = useState(false)
  const days = friend.inboundExpiresAt ? Math.max(0, Math.ceil((friend.inboundExpiresAt * 1000 - Date.now()) / 86400000)) : null
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    await run(fn, ok)
    setBusy(false)
  }
  return (
    <motion.div className="row" exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
      <Link to={`/u/${friend.id}`}>
        <Avatar user={data} size={44} />
      </Link>
      <Link to={`/u/${friend.id}`} className="row-text">
        <b>{data?.username ?? '…'}</b>
        <small>
          {friend.mutualFriendCount ? `${friend.mutualFriendCount} mutual · ` : ''}
          {days != null ? `Expires in ${days}d` : data?.fullName}
        </small>
      </Link>
      <button className="pill sm solid" disabled={busy} onClick={() => act(() => acceptFriend(friend.id), `You and ${data?.username} are now friends`)}>
        Accept
      </button>
      <button className="icon-btn sm" disabled={busy} title="Decline" onClick={() => act(() => rejectFriend(friend.id))}>
        <Icon name="close" size={17} stroke={2} />
      </button>
    </motion.div>
  )
}

function SentRow({ friend }: { friend: FriendDoc }) {
  const { data } = useUser(friend.id)
  return (
    <motion.div className="row" exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
      <Link to={`/u/${friend.id}`}>
        <Avatar user={data} size={36} />
      </Link>
      <Link to={`/u/${friend.id}`} className="row-text">
        <b>{data?.username ?? '…'}</b>
      </Link>
      <button className="pill sm ghost" onClick={() => run(() => cancelFriendRequest(friend.id))}>
        Cancel
      </button>
    </motion.div>
  )
}

function Suggestions() {
  const { data, loading } = useFriendSuggestions()
  return (
    <>
      <h3 className="section-title">People you may know</h3>
      {loading ? (
        <SkeletonRows />
      ) : data.length === 0 ? (
        <p className="muted fr-none">No suggestions right now.</p>
      ) : (
        <div className="fr-grid">
          <AnimatePresence initial={false}>
            {data.slice(0, 25).map((s) => (
              <SuggestionRow key={s.uid} uid={s.uid} mutual={s.mutualFriendCount} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </>
  )
}

function SuggestionRow({ uid, mutual }: { uid: string; mutual: number }) {
  const { data } = useUser(uid)
  const [sent, setSent] = useState(false)
  return (
    <motion.div className="row" exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
      <Link to={`/u/${uid}`}>
        <Avatar user={data} size={44} />
      </Link>
      <Link to={`/u/${uid}`} className="row-text">
        <b>{data?.username ?? '…'}</b>
        <small>{mutual ? `${mutual} mutual ${mutual === 1 ? 'friend' : 'friends'}` : data?.fullName}</small>
      </Link>
      <button
        className={`pill sm ${sent ? 'ghost' : 'solid'}`}
        disabled={sent}
        onClick={() => run(async () => (await requestFriend(uid), setSent(true)))}
      >
        {sent ? 'Sent' : 'Add'}
      </button>
      <button className="icon-btn sm" title="Hide" onClick={() => run(() => hideSuggestion(uid))}>
        <Icon name="close" size={17} stroke={2} />
      </button>
    </motion.div>
  )
}

function SearchResults({ q, byId }: { q: string; byId: Map<string, FriendDoc> }) {
  const [result, setResult] = useState<{ query: string; hits: SearchHit[]; error?: string }>()
  const me = useUid()
  useEffect(() => {
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      searchUsers(q, ctrl.signal)
        .then((hits) => setResult({ query: q, hits }))
        .catch((e) => {
          if (!ctrl.signal.aborted) setResult({ query: q, hits: [], error: errorMessage(e) })
        })
    }, 220)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [q])
  if (result?.query !== q) return <SkeletonRows />
  if (result.error) return <p className="muted">{result.error}</p>
  const hits = result.hits.filter((h) => h.objectID !== me)
  if (!hits.length)
    return (
      <div className="empty-state">
        <h3>No one found</h3>
        <p>Try a different username.</p>
      </div>
    )
  return (
    <div className="fr-grid">
      {hits.map((h) => (
        <SearchRow key={h.objectID} hit={h} friend={byId.get(h.objectID)} />
      ))}
    </div>
  )
}

function SearchRow({ hit, friend }: { hit: SearchHit; friend?: FriendDoc }) {
  const { data } = useUser(hit.objectID)
  const user = data ?? { username: hit.username, fullName: hit.fullName, profilePhotoURL: hit.profilePhotoURL }
  const [status, setStatus] = useState(friend?.status)
  useEffect(() => setStatus(friend?.status), [friend?.status])
  return (
    <div className="row">
      <Link to={`/u/${hit.objectID}`}>
        <Avatar user={user} size={44} />
      </Link>
      <Link to={`/u/${hit.objectID}`} className="row-text">
        <b>{user.username}</b>
        <small>{user.fullName}</small>
      </Link>
      {status === 'accepted' ? (
        <span className="pill sm ghost">Friends</span>
      ) : status === 'outboundRequestPending' ? (
        <button className="pill sm ghost" onClick={() => run(async () => (await cancelFriendRequest(hit.objectID), setStatus(undefined)))}>
          Requested
        </button>
      ) : status === 'inboundRequestPending' ? (
        <button className="pill sm solid" onClick={() => run(() => acceptFriend(hit.objectID), 'Friend added')}>
          Accept
        </button>
      ) : (
        <button
          className="pill sm solid"
          onClick={() => run(async () => (await requestFriend(hit.objectID), setStatus('outboundRequestPending')), 'Request sent')}
        >
          Add
        </button>
      )}
    </div>
  )
}

function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: me } = useMe()
  const [country, setCountry] = useState(guessCountry)
  const [num, setNum] = useState('')
  const dial = COUNTRIES.find((c) => c[0] === country)?.[2] ?? ''
  const link = me?.username ? `https://retro.app/u/${me.username}` : ''
  return (
    <Sheet open={open} onClose={onClose} title="Invite friends" width={440}>
      <p className="muted" style={{ marginTop: 0 }}>
        Share your link, or enter a phone number and we'll let them know you want to be friends.
      </p>
      <button className="pill block lg" onClick={() => run(() => navigator.clipboard.writeText(link), 'Link copied')}>
        <Icon name="link" size={18} /> Copy my invite link
      </button>
      <div className="fr-invite-row">
        <select className="field" value={country} onChange={(e) => setCountry(e.target.value)} style={{ width: 120 }} aria-label="Country">
          <option value="" disabled>
            Country
          </option>
          {COUNTRIES.map(([iso, , d]) => (
            <option key={iso} value={iso}>
              {iso} +{d}
            </option>
          ))}
        </select>
        <input className="field" type="tel" placeholder="Phone number" value={num} onChange={(e) => setNum(e.target.value)} />
      </div>
      <button
        className="pill solid block lg"
        disabled={num.replace(/\D/g, '').length < 6 || (!dial && !num.trim().startsWith('+'))}
        onClick={() =>
          run(async () => {
            await inviteByPhone(toE164(dial, num))
            setNum('')
          }, 'Invite sent')
        }
      >
        Send invite
      </button>
    </Sheet>
  )
}
