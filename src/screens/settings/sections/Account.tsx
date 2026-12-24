import { useId, useState } from 'react'
import { Sheet } from '../../../components/Sheet'
import { deleteAccount, redeemOfferCode } from '../../../data/api'
import { useMe, useUid } from '../../../data/hooks'
import { logout } from '../../../lib/auth'
import { errorMessage } from '../../../lib/errors'
import { toast } from '../../../lib/ui'
import { Group, InfoRow, Spinner } from '../controls'

export function AccountSection() {
  const uid = useUid()
  const { data: me } = useMe()
  const [deleting, setDeleting] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const copy = async () => {
    if (!uid) return
    try {
      await navigator.clipboard.writeText(uid)
      toast('User ID copied')
    } catch {
      toast("Couldn't copy to the clipboard.", 'error')
    }
  }

  const signOut = async () => {
    setSigningOut(true)
    try {
      await logout()
    } finally {
      location.reload()
    }
  }

  return (
    <>
      <Group>
        <InfoRow icon="profile" label="User ID" sub={<code className="set-code">{uid ?? '…'}</code>}>
          <button className="pill sm" disabled={!uid} onClick={() => void copy()}>
            Copy
          </button>
        </InfoRow>
      </Group>

      <Group title="Redeem a code">
        <RedeemForm />
      </Group>

      <Group title="Premium">
        <InfoRow
          icon="crown"
          label="Premium subscription"
          sub="Buy or manage Premium in the App Store or Google Play."
        />
      </Group>

      <Group>
        <InfoRow icon="logout" label="Sign out" sub="Sign out of Modern in this browser">
          <button className="pill sm" disabled={signingOut} onClick={() => void signOut()}>
            {signingOut ? <Spinner size={14} /> : 'Sign out'}
          </button>
        </InfoRow>
      </Group>

      <section className="set-group set-danger">
        <h3 className="set-group-title">Danger zone</h3>
        <div className="set-card">
          <InfoRow icon="trash" label="Delete account" sub="Permanently delete your account and everything in it">
            <button className="pill sm danger" onClick={() => setDeleting(true)}>
              Delete…
            </button>
          </InfoRow>
        </div>
      </section>

      <DeleteAccountSheet open={deleting} onClose={() => setDeleting(false)} username={me?.username ?? ''} ready={me !== undefined} />
    </>
  )
}

function RedeemForm() {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const id = useId()

  const redeem = async () => {
    const c = code.trim()
    if (!c || busy) return
    setBusy(true)
    setErr(null)
    try {
      const res = await redeemOfferCode(c)
      const msg =
        res && typeof res === 'object' && 'message' in res && typeof res.message === 'string' ? res.message : 'Code redeemed'
      toast(msg)
      setCode('')
    } catch (e) {
      setErr(errorMessage(e, "That code didn't work."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="set-redeem"
      onSubmit={(e) => {
        e.preventDefault()
        void redeem()
      }}
    >
      <label className="set-label" htmlFor={id}>
        Offer or gift code
      </label>
      <div className="set-inline">
        <input
          id={id}
          className="field"
          value={code}
          placeholder="Enter code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => {
            setCode(e.target.value)
            setErr(null)
          }}
        />
        <button type="submit" className="pill solid" disabled={!code.trim() || busy}>
          {busy ? <Spinner size={16} /> : 'Redeem'}
        </button>
      </div>
      {err && <p className="set-hint is-error">{err}</p>}
    </form>
  )
}

function DeleteAccountSheet({ open, onClose, username, ready }: { open: boolean; onClose: () => void; username: string; ready: boolean }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const id = useId()
  // Accounts without a username fall back to typing DELETE.
  const expected = username || 'DELETE'
  // Until the profile has loaded we don't know which word to expect.
  const matches = ready && typed === expected

  const close = () => {
    if (busy) return
    setTyped('')
    setErr(null)
    onClose()
  }

  const go = async () => {
    if (!matches || busy) return
    setBusy(true)
    setErr(null)
    try {
      await deleteAccount()
    } catch (e) {
      setErr(errorMessage(e, "Couldn't delete your account. Please try again."))
      setBusy(false)
      return
    }
    try {
      await logout()
    } finally {
      location.reload()
    }
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Delete your account"
      footer={
        <div className="set-sheet-actions">
          <button className="pill ghost" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button className="pill set-btn-danger" disabled={!matches || busy} onClick={() => void go()}>
            {busy ? <Spinner size={16} /> : 'Delete forever'}
          </button>
        </div>
      }
    >
      <div className="set-danger-body">
        <p className="set-sheet-text">
          <b>You can’t undo this.</b> This deletes your account and all its data, including your photos, videos,
          comments, messages and friends list.
        </p>
        <p className="set-sheet-text muted">
          Deleting your account doesn't cancel a Premium subscription. Cancel it in the App Store or Google Play first.
        </p>
        <label className="set-label" htmlFor={id}>
          Type <b className="set-code">{expected}</b> to confirm
        </label>
        <input
          id={id}
          className="field"
          value={typed}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={busy}
          onChange={(e) => {
            setTyped(e.target.value)
            setErr(null)
          }}
          onKeyDown={(e) => e.key === 'Enter' && void go()}
        />
        {err && <p className="set-hint is-error">{err}</p>}
      </div>
    </Sheet>
  )
}
