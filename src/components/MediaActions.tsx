import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  createShareLink,
  deleteCaption,
  deleteMedia,
  getDirectThread,
  mediaRefOf,
  reportMedia,
  saveCaption,
  sendMessage,
  setMediaLocation,
  tagUser,
  untagUser,
} from '../data/api'
import { useUid } from '../data/hooks'
import type { MediaDoc } from '../data/types'
import { errorMessage } from '../lib/errors'
import { toast, useUI } from '../lib/ui'
import { videoExtension } from '../lib/video'
import { rememberCaption, useCaption } from './caption'
import { FriendPicker } from './FriendPicker'
import { ActionList, Sheet } from './Sheet'

type Mode = 'menu' | 'caption' | 'tag' | 'location' | 'send' | 'report' | 'delete'

export function MediaActions({ item, open, onClose }: { item: MediaDoc; open: boolean; onClose: () => void }) {
  const uid = useUid()
  const mine = item.creatorId === uid
  const ref = mediaRefOf(item)
  const [mode, setMode] = useState<Mode>('menu')
  const [tags, setTags] = useState<string[]>([])
  const [location, setLocation] = useState('')
  const [captionText, setCaptionText] = useState('')
  const { id: captionId, caption, ready: captionReady } = useCaption(item, open && mine)
  // The caption may load after the editor opens: fill it in once, when it does.
  const [seeded, setSeeded] = useState(false)
  if (mode === 'caption' && captionReady && !seeded) {
    setSeeded(true)
    setCaptionText(caption?.text ?? '')
  }
  const captionField = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (mode === 'caption' && captionReady) captionField.current?.focus()
  }, [mode, captionReady])
  const [sendTo, setSendTo] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const closeViewer = useUI((s) => s.closeViewer)
  const navigate = useNavigate()

  const done = () => {
    setMode('menu')
    onClose()
  }
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast(ok)
      done()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const copyLink = () =>
    run(async () => {
      const url = item.publicShareSlug ? `https://retro.app/m/${item.publicShareSlug}` : await createShareLink(ref)
      await navigator.clipboard.writeText(url)
    }, 'Link copied')

  const download = () =>
    run(async () => {
      const res = await fetch(item.videoURL || item.fullSizeURL)
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      const ext = item.videoURL ? videoExtension(blob.type, item.videoURL) : blob.type.split('/')[1] || 'webp'
      a.download = `${item.id}.${ext}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    })

  const title =
    mode === 'caption'
      ? captionId
        ? 'Edit caption'
        : 'Add a caption'
      : mode === 'tag'
      ? 'Tag friends'
      : mode === 'location'
        ? 'Location'
        : mode === 'send'
          ? 'Send to'
          : mode === 'report'
            ? 'Report photo'
            : mode === 'delete'
              ? 'Delete photo?'
              : undefined

  return (
    <Sheet
      open={open}
      onClose={done}
      dark
      title={title}
      width={mode === 'menu' ? 400 : 460}
      footer={
        mode === 'caption' ? (
          <button
            className="pill solid block lg"
            disabled={busy || !captionReady || (!captionText.trim() && !caption)}
            onClick={() =>
              run(async () => {
                const t = captionText.trim()
                if (t === (caption?.text ?? '')) return
                if (!t) {
                  await deleteCaption(ref, captionId!)
                  rememberCaption(item.id, null)
                } else rememberCaption(item.id, await saveCaption(ref, t, item, caption ? captionId : null))
              }, 'Caption saved')
            }
          >
            Save
          </button>
        ) : mode === 'tag' ? (
          <button
            className="pill solid block lg"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const before = item.taggedUsers ?? []
                await Promise.all([
                  ...tags.filter((t) => !before.includes(t)).map((t) => tagUser(ref, t)),
                  ...before.filter((t) => !tags.includes(t)).map((t) => untagUser(ref, t)),
                ])
              }, 'Tags updated')
            }
          >
            Save tags
          </button>
        ) : mode === 'location' ? (
          <button
            className="pill solid block lg"
            disabled={busy}
            onClick={() => run(() => setMediaLocation(ref, location.trim() || null), 'Location updated')}
          >
            Save
          </button>
        ) : mode === 'send' ? (
          <button
            className="pill solid block lg"
            disabled={busy || !sendTo.length}
            onClick={() =>
              run(async () => {
                const threadId = await getDirectThread(sendTo[0])
                await sendMessage(threadId, {
                  type: 'post',
                  postOwnerId: item.creatorId,
                  postMediaId: item.id,
                  ...(item.journalId ? { postJournalId: item.journalId } : { postWeekId: item.weekId }),
                })
                closeViewer()
                navigate(`/messages/${threadId}`)
              })
            }
          >
            Send
          </button>
        ) : undefined
      }
    >
      {mode === 'menu' && (
        <ActionList
          actions={[
            {
              label: captionId ? 'Edit caption' : 'Add a caption',
              icon: 'pencil',
              hidden: !mine,
              onClick: () => {
                setSeeded(false)
                setCaptionText('')
                setMode('caption')
              },
            },
            {
              label: 'Tag friends',
              icon: 'tag',
              hidden: !mine,
              onClick: () => {
                setTags(item.taggedUsers ?? [])
                setMode('tag')
              },
            },
            {
              label: item.locationName ? 'Edit location' : 'Add location',
              icon: 'location',
              hidden: !mine,
              onClick: () => {
                setLocation(item.locationName ?? '')
                setMode('location')
              },
            },
            { label: 'Send in a message', icon: 'send', onClick: () => setMode('send') },
            { label: 'Copy share link', icon: 'link', onClick: copyLink },
            { label: 'Download', icon: 'download', onClick: download },
            { label: 'Report', icon: 'eye-off', hidden: mine, danger: true, onClick: () => setMode('report') },
            { label: 'Delete', icon: 'trash', hidden: !mine, danger: true, onClick: () => setMode('delete') },
          ]}
        />
      )}
      {mode === 'caption' && (
        <textarea
          ref={captionField}
          className="field"
          rows={3}
          disabled={!captionReady}
          placeholder={captionReady ? 'Add a caption…' : 'Loading caption…'}
          value={captionText}
          onChange={(e) => setCaptionText(e.target.value)}
        />
      )}
      {mode === 'tag' && <FriendPicker selected={tags} onChange={setTags} />}
      {mode === 'send' && <FriendPicker selected={sendTo} onChange={setSendTo} single />}
      {mode === 'location' && (
        <input
          className="field"
          autoFocus
          placeholder="Neighborhood, city…"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />
      )}
      {mode === 'report' && (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Reports are anonymous. Why are you reporting this?
          </p>
          <ActionList
            actions={['Nudity or sexual activity', "I don't like it", 'Other'].map((label) => ({
              label,
              onClick: () => run(() => reportMedia(ref), 'Thanks — we got your report'),
            }))}
          />
        </>
      )}
      {mode === 'delete' && (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            This removes the photo from your week for everyone. You can't undo this.
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="pill ghost block" onClick={() => setMode('menu')}>
              Cancel
            </button>
            <button
              className="pill block"
              style={{ background: 'var(--red)', borderColor: 'var(--red)', color: '#fff' }}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await deleteMedia(ref)
                  closeViewer()
                }, 'Photo deleted')
              }
            >
              Delete
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
