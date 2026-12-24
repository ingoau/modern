import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { FriendPicker } from '../../components/FriendPicker'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Sheet'
import {
  addJournalMembers,
  clearJournalPublicSlug,
  deleteJournal,
  getJournalInviteLink,
  inviteJournalMember,
  removeFromJournal,
  resetJournalPublicSlug,
  revokeJournalInvite,
  setJournalAdmin,
  setJournalCanJoin,
  setJournalCoverPhoto,
  setJournalPermission,
  setUserJournalFlags,
  updateJournalCover,
} from '../../data/api'
import { useJournalInvites, useUid, useUser } from '../../data/hooks'
import type { JournalDoc, JournalMemberDoc, Permission, UserJournalDoc } from '../../data/types'
import { errorMessage } from '../../lib/errors'
import { toast } from '../../lib/ui'
import { BookCover, FontPicker, GradientPicker } from './Cover'
import { E164, clearJournalCoverPhoto, copyText, downscaleImage, normalizePhone, publicLinkOf } from './albumData'
import type { Perms } from './albumUtils'
import { useConfirm } from './useConfirm'

type Confirm = ReturnType<typeof useConfirm>['confirm']

async function attempt(fn: () => Promise<unknown>, fallback: string, done?: string): Promise<boolean> {
  try {
    await fn()
    if (done) toast(done)
    return true
  } catch (err) {
    toast(errorMessage(err, fallback), 'error')
    return false
  }
}

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="alb-set-section">
      <h3 className="alb-set-title">{title}</h3>
      {hint && <p className="alb-set-hint">{hint}</p>}
      {children}
    </section>
  )
}

function ToggleRow({ label, sub, on, onChange, disabled }: { label: string; sub?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="alb-set-row">
      <div className="row-text">
        <b>{label}</b>
        {sub && <small>{sub}</small>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        className={`toggle ${on ? 'on' : ''}`}
        onClick={() => onChange(!on)}
      />
    </div>
  )
}

// ───────────── Settings sheet ─────────────

export function AlbumSettingsSheet({
  open,
  onClose,
  journal,
  members,
  perms,
  uid,
  flags,
}: {
  open: boolean
  onClose: () => void
  journal: JournalDoc
  members: JournalMemberDoc[]
  perms: Perms
  uid: string | null
  flags: UserJournalDoc | undefined
}) {
  const navigate = useNavigate()
  const { confirm, sheet } = useConfirm()
  const id = journal.id

  const leave = async () => {
    if (!uid) return
    const ok = await confirm({
      title: 'Leave album?',
      body: perms.isCreator
        ? "You created this album. If you leave, you'll lose access unless someone adds you back."
        : "You'll lose access to its photos and notes unless someone adds you back.",
      confirmLabel: 'Leave',
      danger: true,
    })
    if (ok && (await attempt(() => removeFromJournal(id, uid), "Couldn't leave the album.", 'You left the album'))) {
      onClose()
      navigate('/albums')
    }
  }

  const remove = async () => {
    const ok = await confirm({
      title: `Delete “${journal.name || 'this album'}”?`,
      body: 'This deletes all photos and notes in the album for everyone. You can’t undo it.',
      confirmLabel: 'Delete album',
      danger: true,
    })
    if (ok && (await attempt(() => deleteJournal(id), "Couldn't delete the album.", 'Album deleted'))) {
      onClose()
      navigate('/albums')
    }
  }

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Album settings" width={600}>
        <div className="alb-settings">
          <CoverSection journal={journal} perms={perms} />
          <MembersSection journal={journal} members={members} perms={perms} uid={uid} confirm={confirm} />
          <Section title="Sharing">
            <SharingPanel journal={journal} perms={perms} confirm={confirm} />
          </Section>
          <PermissionsSection journal={journal} perms={perms} />

          <Section title="Photo order">
            <div className="chips">
              {(
                [
                  ['newest_first', 'Newest first'],
                  ['oldest_first', 'Oldest first'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  className={`chip ${(journal.mediaSortOrder ?? 'newest_first') === v ? 'on' : ''}`}
                  disabled={!perms.canEdit}
                  onClick={() => attempt(() => updateJournalCover(id, { mediaSortOrder: v }), "Couldn't change the order.")}
                >
                  {label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="For you">
            <ToggleRow
              label="Notifications"
              sub="Get notified when someone adds photos"
              on={flags?.pushNotificationsEnabled !== false}
              onChange={(v) => attempt(() => setUserJournalFlags(id, { pushNotificationsEnabled: v }), "Couldn't update notifications.")}
            />
            <ToggleRow
              label="Hide from feed"
              sub="New photos from this album won't show in your feed"
              on={!!flags?.hasMutedInFeed}
              onChange={(v) => attempt(() => setUserJournalFlags(id, { hasMutedInFeed: v }), "Couldn't update the feed setting.")}
            />
          </Section>

          <Section title="Danger zone">
            <div className="alb-danger-actions">
              <button className="pill danger" onClick={leave}>
                <Icon name="logout" size={17} />
                Leave album
              </button>
              {perms.isCreator && (
                <button className="pill alb-danger-solid" onClick={remove}>
                  <Icon name="trash" size={17} />
                  Delete album
                </button>
              )}
            </div>
          </Section>
        </div>
      </Sheet>
      {sheet}
    </>
  )
}

// ───────────── Cover ─────────────

function CoverSection({ journal, perms }: { journal: JournalDoc; perms: Perms }) {
  const id = journal.id
  const [name, setName] = useState(journal.name ?? '')
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const disabled = !perms.canEdit

  // Follow remote renames (adjust state during render rather than in an effect).
  const [seenName, setSeenName] = useState(journal.name)
  if (seenName !== journal.name) {
    setSeenName(journal.name)
    setName(journal.name ?? '')
  }

  const saveName = () => {
    const n = name.trim()
    if (!n) return setName(journal.name ?? '')
    if (n !== journal.name) void attempt(() => updateJournalCover(id, { name: n }), "Couldn't rename the album.", 'Name saved')
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return toast('Pick an image file.', 'error')
    setUploading(true)
    await attempt(async () => setJournalCoverPhoto(id, await downscaleImage(file)), "Couldn't upload the cover photo.", 'Cover updated')
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <Section title="Cover" hint={disabled ? 'Only the creator and admins can edit the cover.' : undefined}>
      <div className="alb-set-cover">
        <div className="alb-set-cover-preview">
          <BookCover look={{ ...journal, name: name.trim() || journal.name }} />
          {uploading && (
            <div className="alb-cover-busy">
              <span className="alb-spinner" />
            </div>
          )}
        </div>
        <div className="alb-form">
          <label className="alb-label" htmlFor="alb-set-name">
            Name
          </label>
          <input
            id="alb-set-name"
            className="field"
            value={name}
            maxLength={60}
            disabled={disabled}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
          />
          <div className="alb-label">Font</div>
          <FontPicker
            value={journal.coverFont}
            disabled={disabled}
            onChange={(f) => attempt(() => updateJournalCover(id, { coverFont: f }), "Couldn't change the font.")}
          />
          <div className="alb-label">Colour</div>
          <GradientPicker
            value={journal.coverGradientVariant}
            disabled={disabled}
            onChange={(hex) => attempt(() => updateJournalCover(id, { coverGradientVariant: hex }), "Couldn't change the colour.")}
          />
          <div className="alb-label">Cover photo</div>
          <div className="alb-inline-actions">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            <button className="pill sm" disabled={disabled || uploading} onClick={() => fileRef.current?.click()}>
              <Icon name="image" size={16} />
              {uploading ? 'Uploading…' : journal.profilePhotoURL ? 'Change photo' : 'Upload photo'}
            </button>
            {journal.profilePhotoURL && (
              <button
                className="pill sm ghost"
                disabled={disabled || uploading}
                onClick={() => attempt(() => clearJournalCoverPhoto(id), "Couldn't remove the photo.")}
              >
                Remove
              </button>
            )}
          </div>
          <ToggleRow
            label="Hide name on cover"
            on={!!journal.hideCoverName}
            disabled={disabled}
            onChange={(v) => attempt(() => updateJournalCover(id, { hideCoverName: v }), "Couldn't update the cover.")}
          />
        </div>
      </div>
    </Section>
  )
}

// ───────────── Members ─────────────

function MembersSection({
  journal,
  members,
  perms,
  uid,
  confirm,
}: {
  journal: JournalDoc
  members: JournalMemberDoc[]
  perms: Perms
  uid: string | null
  confirm: Confirm
}) {
  const id = journal.id
  const invites = useJournalInvites(perms.canManage ? id : null)
  const [adding, setAdding] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [phone, setPhone] = useState('')
  const normalized = normalizePhone(phone)
  const phoneOk = E164.test(normalized)

  const sorted = [...members].sort((a, b) => rank(b, journal) - rank(a, journal))

  const add = async () => {
    if (!picked.length) return
    setBusy(true)
    if (await attempt(() => addJournalMembers(id, picked), "Couldn't add members.", `Added ${picked.length === 1 ? '1 member' : `${picked.length} members`}`)) {
      setPicked([])
      setAdding(false)
    }
    setBusy(false)
  }

  const invite = async () => {
    if (!phoneOk) return
    setBusy(true)
    if (await attempt(() => inviteJournalMember(id, normalized), "Couldn't send the invite.", 'Invite sent')) setPhone('')
    setBusy(false)
  }

  return (
    <Section title={`Members · ${members.length}`}>
      <div className="row-list">
        {sorted.map((m) => (
          <MemberRow key={m.id} member={m} journal={journal} perms={perms} uid={uid} confirm={confirm} />
        ))}
      </div>

      {perms.canManage && (
        <>
          <div className="alb-inline-actions alb-mt">
            <button className="pill sm" onClick={() => setAdding(true)}>
              <Icon name="user-plus" size={16} />
              Add members
            </button>
          </div>

          <form
            className="alb-phone"
            onSubmit={(e) => {
              e.preventDefault()
              void invite()
            }}
          >
            <label className="alb-label" htmlFor="alb-phone">
              Invite by phone number
            </label>
            <div className="alb-phone-row">
              <input
                id="alb-phone"
                className="field"
                type="tel"
                inputMode="tel"
                placeholder="+ country code and number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-invalid={!!phone && !phoneOk}
              />
              <button className="pill solid" type="submit" disabled={!phoneOk || busy}>
                Invite
              </button>
            </div>
            {phone && !phoneOk && <small className="alb-field-err">Start with + and the country code.</small>}
          </form>

          {(invites.data?.length ?? 0) > 0 && (
            <>
              <div className="alb-label">Pending invites</div>
              <div className="row-list">
                {invites.data!.map((inv) => (
                  <div className="row" key={inv.id}>
                    <span className="alb-invite-icon">
                      <Icon name="mail" size={18} />
                    </span>
                    <div className="row-text">
                      <b>{inv.displayName || inv.id}</b>
                      {inv.displayName && <small>{inv.id}</small>}
                    </div>
                    <button
                      className="pill sm ghost"
                      onClick={async () => {
                        const ok = await confirm({ title: 'Revoke invite?', body: `${inv.displayName || inv.id} won't be able to join with this invite.`, confirmLabel: 'Revoke', danger: true })
                        if (ok) void attempt(() => revokeJournalInvite(id, inv.id), "Couldn't revoke the invite.", 'Invite revoked')
                      }}
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title="Add members"
        width={460}
        footer={
          <button className="pill solid block" disabled={!picked.length || busy} onClick={add}>
            {busy ? 'Adding…' : picked.length ? `Add ${picked.length}` : 'Add'}
          </button>
        }
      >
        <FriendPicker selected={picked} onChange={setPicked} exclude={members.map((m) => m.id)} />
      </Sheet>
    </Section>
  )
}

const rank = (m: JournalMemberDoc, j: JournalDoc) => (m.isCreator || m.id === j.creatorId ? 2 : m.isAdmin ? 1 : 0)

function MemberRow({
  member,
  journal,
  perms,
  uid,
  confirm,
}: {
  member: JournalMemberDoc
  journal: JournalDoc
  perms: Perms
  uid: string | null
  confirm: Confirm
}) {
  const user = useUser(member.id).data
  const [menu, setMenu] = useState(false)
  const isCreator = !!member.isCreator || member.id === journal.creatorId
  const role = isCreator ? 'Creator' : member.isAdmin ? 'Admin' : null
  const isMe = member.id === uid
  const canAct = perms.isAdmin && !isCreator && !isMe
  const who = user?.username ?? 'this member'

  return (
    <div className="row alb-member">
      <Avatar user={user} size={40} />
      <div className="row-text">
        <b>
          {user?.username ?? '…'}
          {isMe && <span className="muted"> (you)</span>}
        </b>
        {user?.fullName && <small>{user.fullName}</small>}
      </div>
      {role && <span className={`alb-role ${isCreator ? 'creator' : ''}`}>{isCreator && <Icon name="crown" size={13} />}{role}</span>}
      {canAct && (
        <div className="alb-menu-anchor">
          <button className="icon-btn sm" aria-label={`Manage ${who}`} onClick={() => setMenu((v) => !v)}>
            <Icon name="more" size={18} />
          </button>
          {menu && (
            <>
              <div className="alb-menu-scrim" onClick={() => setMenu(false)} />
              <div className="alb-menu" role="menu">
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false)
                    void attempt(
                      () => setJournalAdmin(journal.id, member.id, !member.isAdmin),
                      "Couldn't change their role.",
                      member.isAdmin ? `${who} is no longer an admin` : `${who} is now an admin`,
                    )
                  }}
                >
                  <Icon name="crown" size={17} />
                  {member.isAdmin ? 'Revoke admin' : 'Make admin'}
                </button>
                <button
                  role="menuitem"
                  className="danger"
                  onClick={async () => {
                    setMenu(false)
                    const ok = await confirm({ title: `Remove ${who}?`, body: 'They will lose access to this album.', confirmLabel: 'Remove', danger: true })
                    if (ok) void attempt(() => removeFromJournal(journal.id, member.id), "Couldn't remove them.", `Removed ${who}`)
                  }}
                >
                  <Icon name="trash" size={17} />
                  Remove from album
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ───────────── Sharing ─────────────

export function SharingPanel({ journal, perms, confirm }: { journal: JournalDoc; perms: Perms; confirm: Confirm }) {
  const id = journal.id
  const slug = journal.publicSlug
  const uid = useUid()
  const link = slug && uid ? publicLinkOf(slug, uid) : null
  const [busy, setBusy] = useState(false)
  const canJoin = !!journal.canJoinFromPublicSlug
  const can = perms.canShare

  const doBusy = async (fn: () => Promise<unknown>, fallback: string, done?: string) => {
    setBusy(true)
    await attempt(fn, fallback, done)
    setBusy(false)
  }

  const copy = async (text: string | null, what: string) => {
    if (!text) return toast(`No ${what} available yet.`, 'error')
    toast((await copyText(text)) ? `${what[0].toUpperCase()}${what.slice(1)} copied` : `Couldn't copy. ${text}`)
  }

  return (
    <div className="alb-share">
      <div className="alb-label">Public link</div>
      {link ? (
        <div className="alb-link-box">
          <Icon name="link" size={18} />
          <span className="alb-link-text">{link}</span>
          <button className="pill sm solid" onClick={() => copy(link, 'link')}>
            Copy
          </button>
        </div>
      ) : (
        <p className="alb-set-hint">No public link.</p>
      )}
      {can && (
        <div className="alb-inline-actions">
          <button
            className="pill sm"
            disabled={busy}
            onClick={async () => {
              if (link) {
                const ok = await confirm({ title: 'Reset link?', body: 'The old link will stop working. Share the new link instead.', confirmLabel: 'Reset link' })
                if (!ok) return
              }
              void doBusy(() => resetJournalPublicSlug(id), "Couldn't create a new link.", link ? 'Link reset' : 'Link created')
            }}
          >
            {link ? 'Reset link' : 'Create link'}
          </button>
          {link && (
            <button
              className="pill sm ghost"
              disabled={busy}
              onClick={async () => {
                const ok = await confirm({ title: 'Turn off public link?', body: 'The link will stop working for everyone.', confirmLabel: 'Turn off', danger: true })
                if (ok) void doBusy(() => clearJournalPublicSlug(id), "Couldn't turn off the link.", 'Public link turned off')
              }}
            >
              Turn off
            </button>
          )}
        </div>
      )}

      {link && (
        <>
          <div className="alb-label">People with the link</div>
          <div className="chips">
            {[
              [false, 'Can view'],
              [true, 'Can join'],
            ].map(([v, label]) => (
              <button
                key={String(v)}
                className={`chip ${canJoin === v ? 'on' : ''}`}
                disabled={!can || busy}
                onClick={() => canJoin !== v && doBusy(() => setJournalCanJoin(id, v as boolean), "Couldn't change link access.")}
              >
                {label as string}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="alb-label">Invite link</div>
      <p className="alb-set-hint">Anyone with this private link can join the album.</p>
      <div className="alb-inline-actions">
        <button
          className="pill sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await copy(await getJournalInviteLink(id), 'invite link')
            } catch (err) {
              toast(errorMessage(err, "Couldn't get the invite link."), 'error')
            } finally {
              setBusy(false)
            }
          }}
        >
          <Icon name="user-plus" size={16} />
          Copy invite link
        </button>
      </div>
    </div>
  )
}

export function ShareSheet({ open, onClose, journal, perms }: { open: boolean; onClose: () => void; journal: JournalDoc; perms: Perms }) {
  const { confirm, sheet } = useConfirm()
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Share album" width={480}>
        <SharingPanel journal={journal} perms={perms} confirm={confirm} />
      </Sheet>
      {sheet}
    </>
  )
}

// ───────────── Permissions ─────────────

const PERMS: { key: 'sharing' | 'edit' | 'manageMembership'; field: keyof JournalDoc; label: string; sub: string }[] = [
  { key: 'sharing', field: 'sharingPermission', label: 'Sharing', sub: 'Who can manage the album’s links' },
  { key: 'edit', field: 'editPermission', label: 'Editing', sub: 'Who can change the cover and details' },
  { key: 'manageMembership', field: 'manageMembershipPermission', label: 'Members', sub: 'Who can add and invite people' },
]

function PermissionsSection({ journal, perms }: { journal: JournalDoc; perms: Perms }) {
  return (
    <Section title="Permissions" hint={perms.isCreator ? undefined : 'Only the creator can change these.'}>
      {PERMS.map((p) => (
        <div className="alb-set-row" key={p.key}>
          <div className="row-text">
            <b>{p.label}</b>
            <small>{p.sub}</small>
          </div>
          <select
            className="alb-select"
            disabled={!perms.isCreator}
            value={(journal[p.field] as Permission | undefined) ?? 'all_members'}
            onChange={(e) => attempt(() => setJournalPermission(journal.id, p.key, e.target.value as Permission), "Couldn't change the permission.")}
          >
            <option value="all_members">All members</option>
            <option value="creator_only">Creator only</option>
          </select>
        </div>
      ))}
    </Section>
  )
}
