import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { Avatar } from '../../../components/Avatar'
import { Sheet } from '../../../components/Sheet'
import { setBlocked, setFriendFlags, setFriendRequestsLocked, stripLocationFromAllMedia } from '../../../data/api'
import { useBlocklist, useFriendGroups, useMe, useUser } from '../../../data/hooks'
import { errorMessage } from '../../../lib/errors'
import { toast } from '../../../lib/ui'
import { Group, InfoRow, LoadError, Spinner, ToggleRow } from '../controls'
import { useOptimistic, usePrivateFlags } from '../hooks'

export function PrivacySection() {
  const { data: me } = useMe()
  const { error, flag } = usePrivateFlags()
  const { run, pick } = useOptimistic()
  const locked = pick('locked', !!me?.friendRequestsLocked)
  const [confirm, setConfirm] = useState(false)

  return (
    <>
      <LoadError error={error} />
      <Group title="Friends & captions">
        <ToggleRow
          label="Block new friend requests"
          on={locked}
          disabled={!me}
          onChange={(next) => void run('locked', next, () => setFriendRequestsLocked(next))}
        />
        <ToggleRow
          label="Neighborhood captions"
          sub="Add the neighborhood to photo captions automatically"
          {...flag('neighborhoodCaptionsDisabled', { invert: true })}
        />
      </Group>

      <Group title="Location data">
        <InfoRow icon="location" label="Remove locations from all past photos and videos">
          <button className="pill sm danger" onClick={() => setConfirm(true)}>
            Delete…
          </button>
        </InfoRow>
      </Group>

      <BlockedList />
      <HiddenRequests />

      <StripLocationsSheet open={confirm} onClose={() => setConfirm(false)} />
    </>
  )
}

function StripLocationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      await stripLocationFromAllMedia()
      toast('Removing locations. This can take a few minutes.')
      onClose()
    } catch (err) {
      toast(errorMessage(err, "Couldn't start removing locations."), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Delete all post locations?"
      footer={
        <div className="set-sheet-actions">
          <button className="pill ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="pill set-btn-danger" disabled={busy} onClick={() => void go()}>
            {busy ? <Spinner size={16} /> : 'Delete locations'}
          </button>
        </div>
      }
    >
      <p className="set-sheet-text">
        This permanently removes locations from all past photos and videos. You can still add locations to new posts.
      </p>
    </Sheet>
  )
}

function PersonRow({ uid, action }: { uid: string; action: ReactNode }) {
  const { data: u, loading } = useUser(uid)
  return (
    <motion.div
      layout
      className="set-row"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ duration: 0.22 }}
    >
      <Avatar user={u} size={40} />
      <span className="set-row-text">
        <b>{u?.username ? `@${u.username}` : loading ? <span className="skel set-skel-line" /> : 'Unknown user'}</b>
        {u?.fullName && <small>{u.fullName}</small>}
      </span>
      {action}
    </motion.div>
  )
}

function RowAction({ label, doneMsg, act }: { label: string; doneMsg: string; act: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      className="pill sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await act()
          toast(doneMsg)
        } catch (err) {
          toast(errorMessage(err), 'error')
          setBusy(false)
        }
      }}
    >
      {busy ? <Spinner size={14} /> : label}
    </button>
  )
}

function BlockedList() {
  const blocked = useBlocklist()
  const ids = [...blocked]
  return (
    <Group title={<>Blocked users {ids.length > 0 && <span className="muted">{ids.length}</span>}</>}>
      {ids.length === 0 && <p className="set-empty">You haven't blocked anyone.</p>}
      <AnimatePresence initial={false}>
        {ids.map((uid) => (
          <PersonRow
            key={uid}
            uid={uid}
            action={<RowAction label="Unblock" doneMsg="Unblocked" act={() => setBlocked(uid, false)} />}
          />
        ))}
      </AnimatePresence>
    </Group>
  )
}

function HiddenRequests() {
  const { hiddenIncoming, loading } = useFriendGroups()
  return (
    <Group
      title={<>Hidden friend requests {hiddenIncoming.length > 0 && <span className="muted">{hiddenIncoming.length}</span>}</>}
      note="Unhiding a request moves it back to your friend requests."
    >
      {!loading && hiddenIncoming.length === 0 && <p className="set-empty">No hidden requests.</p>}
      {loading && hiddenIncoming.length === 0 && <p className="set-empty">Loading…</p>}
      <AnimatePresence initial={false}>
        {hiddenIncoming.map((f) => (
          <PersonRow
            key={f.id}
            uid={f.id}
            action={
              <RowAction
                label="Unhide"
                doneMsg="Request moved back to your friend requests"
                act={() => setFriendFlags(f.id, { requestHidden: false })}
              />
            }
          />
        ))}
      </AnimatePresence>
    </Group>
  )
}
