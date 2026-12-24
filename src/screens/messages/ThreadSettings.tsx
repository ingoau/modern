import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { FriendPicker } from '../../components/FriendPicker'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Sheet'
import {
  addThreadMembers,
  createThread,
  deleteThreadForMe,
  leaveThread,
  renameThread,
  setThreadFlags,
  setThreadPhoto,
} from '../../data/api'
import { useUser } from '../../data/hooks'
import type { ThreadDoc, UserDoc, UserThreadDoc } from '../../data/types'
import { errorMessage } from '../../lib/errors'
import { toast } from '../../lib/ui'
import { ThreadAvatar } from './Inbox'
import { displayName, imageFiles, toWebp } from './data'

type Member = { id: string; isCreator?: boolean; isAdmin?: boolean }

export function ThreadSettings({
  open,
  onClose,
  threadId,
  thread,
  title,
  members,
  others,
  users,
  me,
  userThread,
  direct,
}: {
  open: boolean
  onClose: () => void
  threadId: string
  thread: ThreadDoc | null | undefined
  title: string
  members: Member[]
  others: string[]
  users: Map<string, UserDoc>
  me: string | null
  userThread: UserThreadDoc | null | undefined
  direct: boolean
}) {
  const navigate = useNavigate()
  const [view, setView] = useState<'main' | 'add'>('main')
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'delete' | 'leave' | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const { data: meDoc } = useUser(me)

  const close = () => {
    onClose()
    setView('main')
    setName(null)
    setConfirm(null)
    setPicked([])
    setError(null)
  }

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key)
    setError(null)
    try {
      await fn()
      if (ok) toast(ok)
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  const pushOn = userThread?.pushNotificationsEnabled !== false
  const currentName = thread?.name ?? ''
  const editing = name !== null

  if (view === 'add') {
    return (
      <Sheet
        open={open}
        onClose={close}
        title={direct ? 'Start a group' : 'Add people'}
        footer={
          <div className="msg-new-foot">
            {error && <p className="msg-inline-error">{error}</p>}
            {direct && <p className="muted msg-note">This starts a group chat with everyone you select.</p>}
            <button
              className="pill solid block lg"
              disabled={!picked.length || !!busy}
              onClick={async () => {
                if (direct) {
                  let id = ''
                  const ok = await run('add', async () => {
                    id = await createThread([...others, ...picked])
                  })
                  if (ok && id) {
                    close()
                    navigate(`/messages/${id}`)
                  }
                } else {
                  const ok = await run('add', () => addThreadMembers(threadId, picked), 'Added to the chat')
                  if (ok) {
                    setPicked([])
                    setView('main')
                  }
                }
              }}
            >
              {busy === 'add' ? 'Adding…' : direct ? `Create group · ${picked.length + others.length + 1}` : `Add ${picked.length || ''}`.trim()}
            </button>
          </div>
        }
      >
        <button className="msg-sheet-back" onClick={() => setView('main')}>
          <Icon name="chevron-left" size={18} /> Back
        </button>
        <FriendPicker selected={picked} onChange={setPicked} exclude={members.map((m) => m.id)} />
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={close} title="Details" width={460}>
      <div className="msg-settings">
        <div className="msg-settings-hero">
          <button
            className="msg-settings-avatar"
            onClick={() => !direct && photoRef.current?.click()}
            disabled={direct || !!busy}
            aria-label={direct ? undefined : 'Change group photo'}
            title={direct ? undefined : 'Change photo'}
          >
            <ThreadAvatar thread={thread} others={others} users={users} size={84} />
            {!direct && (
              <span className="msg-settings-avatar-edit">
                <Icon name="camera" size={16} />
              </span>
            )}
          </button>
          <input
            ref={photoRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = imageFiles(e.target.files)[0]
              e.target.value = ''
              if (!f) return
              run(
                'photo',
                async () => {
                  const { blob } = await toWebp(f, 1024)
                  await setThreadPhoto(threadId, blob)
                },
                'Photo updated',
              )
            }}
          />
          {editing ? (
            <form
              className="msg-rename"
              onSubmit={async (e) => {
                e.preventDefault()
                const ok = await run('rename', () => renameThread(threadId, name ?? ''), 'Renamed')
                if (ok) setName(null)
              }}
            >
              <input
                className="field"
                autoFocus
                value={name}
                maxLength={60}
                placeholder="Group name"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    setName(null)
                  }
                }}
              />
              <button className="pill solid" disabled={busy === 'rename'}>
                Save
              </button>
            </form>
          ) : (
            <div className="msg-settings-name">
              <h2 className="display">{title}</h2>
              {!direct && (
                <button className="icon-btn sm" onClick={() => setName(currentName)} aria-label="Rename" title="Rename">
                  <Icon name="pencil" size={16} />
                </button>
              )}
            </div>
          )}
          {busy === 'photo' && <p className="muted">Uploading photo…</p>}
        </div>

        {error && <p className="msg-inline-error">{error}</p>}

        <div className="msg-settings-toggle">
          <Icon name="bell" size={21} />
          <span>Notifications</span>
          <button
            className={`toggle ${pushOn ? 'on' : ''}`}
            role="switch"
            aria-checked={pushOn}
            aria-label="Push notifications"
            disabled={busy === 'mute'}
            onClick={() => run('mute', () => setThreadFlags(threadId, { pushNotificationsEnabled: !pushOn }))}
          />
        </div>

        <div className="action-list">
          <button className="action-row" onClick={() => setView('add')}>
            <Icon name="user-plus" size={21} />
            <span>{direct ? 'Start a group with…' : 'Add people'}</span>
          </button>
          <button
            className="action-row danger"
            disabled={busy === 'delete'}
            onClick={async (e) => {
              // e.detail > 1: the second half of a double-click must not confirm.
              if (confirm !== 'delete' || e.detail > 1) return setConfirm('delete')
              const ok = await run('delete', () => deleteThreadForMe(threadId), 'Chat deleted')
              if (ok) {
                close()
                navigate('/messages')
              }
            }}
          >
            <Icon name="trash" size={21} />
            <span>{confirm === 'delete' ? 'Click again to delete for you' : 'Delete chat'}</span>
          </button>
          {!direct && (
            <button
              className="action-row danger"
              disabled={busy === 'leave'}
              onClick={async (e) => {
                // e.detail > 1: the second half of a double-click must not confirm.
                if (confirm !== 'leave' || e.detail > 1) return setConfirm('leave')
                const ok = await run('leave', () => leaveThread(threadId), 'You left the group')
                if (ok) {
                  close()
                  navigate('/messages')
                }
              }}
            >
              <Icon name="logout" size={21} />
              <span>{confirm === 'leave' ? 'Click again to leave' : 'Leave group'}</span>
            </button>
          )}
        </div>

        <h3 className="section-title msg-settings-members-title">
          Members <span className="muted">{members.length}</span>
        </h3>
        <div className="msg-members">
          {members.map((m) => {
            const u = m.id === me ? (meDoc ?? undefined) : users.get(m.id)
            return (
              <Link key={m.id} to={`/u/${m.id}`} className="row" onClick={close}>
                <Avatar user={u} size={40} />
                <span className="row-text">
                  <b>{m.id === me ? 'You' : displayName(u)}</b>
                  {u?.fullName && <small>{u.fullName}</small>}
                </span>
                {(m.isCreator || m.isAdmin) && !direct && <span className="msg-badge">{m.isCreator ? 'Creator' : 'Admin'}</span>}
              </Link>
            )
          })}
        </div>
      </div>
    </Sheet>
  )
}
