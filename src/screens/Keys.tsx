import { motion } from 'motion/react'
import { useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { setFriendFlags } from '../data/api'
import { useFriendGroups, useUser } from '../data/hooks'
import type { FriendDoc } from '../data/types'
import { errorMessage } from '../lib/errors'
import { toast } from '../lib/ui'

const FREE_KEYS = 1

export function KeysSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { accepted, keysGiven, keysReceived } = useFriendGroups()
  const [q, setQ] = useState('')
  return (
    <Sheet open={open} onClose={onClose} title="Keys" width={500}>
      <div className="keys-intro">
        <motion.span
          className="keys-icon"
          initial={{ rotate: -30, scale: 0.6 }}
          animate={{ rotate: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14 }}
        >
          <Icon name="key" size={30} stroke={1.8} />
        </motion.span>
        <p>
          Friends can see your last four weeks. Give a friend a <b>key</b> to share your full history.
        </p>
        <small className="muted">
          You've given {keysGiven.length} {keysGiven.length === 1 ? 'key' : 'keys'}. Free accounts get {FREE_KEYS} keys.
          Get more with Premium in the Retro app.
        </small>
      </div>
      {keysReceived.length > 0 && (
        <>
          <h4 className="section-title" style={{ marginTop: 20 }}>
            Keys you hold <span className="muted">{keysReceived.length}</span>
          </h4>
          <div className="keys-held">
            {keysReceived.map((f) => (
              <HeldKey key={f.id} uid={f.id} />
            ))}
          </div>
        </>
      )}
      <h4 className="section-title" style={{ marginTop: 20 }}>
        Your key
      </h4>
      <input className="field" placeholder="Search friends" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 8 }} />
      <div className="row-list">
        {[...accepted]
          .sort((a, b) => Number(!!b.hasGivenKey) - Number(!!a.hasGivenKey))
          .map((f) => (
            <KeyRow key={f.id} friend={f} filter={q} limitReached={keysGiven.length >= FREE_KEYS} />
          ))}
      </div>
    </Sheet>
  )
}

function HeldKey({ uid }: { uid: string }) {
  const { data } = useUser(uid)
  return (
    <span className="keys-chip">
      <Avatar user={data} size={22} /> {data?.username}
    </span>
  )
}

function KeyRow({ friend, filter, limitReached }: { friend: FriendDoc; filter: string; limitReached: boolean }) {
  const { data } = useUser(friend.id)
  const [busy, setBusy] = useState(false)
  const f = filter.trim().toLowerCase()
  if (f && !`${data?.username ?? ''} ${data?.fullName ?? ''}`.toLowerCase().includes(f)) return null
  const has = !!friend.hasGivenKey
  const toggle = async () => {
    if (!has && limitReached) {
      toast('Take back your other key first — free accounts can give one.', 'error')
      return
    }
    setBusy(true)
    try {
      await setFriendFlags(friend.id, { hasGivenKey: !has })
      toast(has ? 'Key taken back' : `${data?.username} can now see all your weeks`)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="row">
      <Avatar user={data} size={40} />
      <span className="row-text">
        <b>{data?.username ?? '…'}</b>
        <small>{data?.fullName}</small>
      </span>
      <button className={`pill sm ${has ? 'solid' : ''}`} onClick={toggle} disabled={busy}>
        <Icon name="key" size={15} /> {has ? 'Has your key' : 'Give key'}
      </button>
    </div>
  )
}
