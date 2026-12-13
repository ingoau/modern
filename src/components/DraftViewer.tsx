import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useUid, useUser } from '../data/hooks'
import type { UserDoc } from '../data/types'
import { hasModifier, isTyping } from '../lib/keys'
import { Avatar } from './Avatar'
import { Icon } from './Icon'
import { ActionList, Sheet } from './Sheet'
import './comments.css'
import './viewer.css'

/** What the draft viewer shows and edits of a photo that isn't posted yet. */
export type DraftPost = {
  key: string
  preview: string
  capturedAt: Date
  memory: boolean
  caption: string
  comments: { key: string; text: string }[]
  location: string
  locating: boolean
  /** Uploading or already posted: nothing can change any more. */
  locked: boolean
}

export type DraftPatch = Partial<Pick<DraftPost, 'caption' | 'comments' | 'location'>> & { locationEdited?: boolean }

const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
let seq = 0

/**
 * A photo picked in the composer, shown the way it will look once posted: caption and
 * comments beside it, and the place name from its GPS, which a click on it changes.
 */
export function DraftViewer({
  draft,
  index,
  count,
  onChange,
  onRemove,
  onStep,
  onClose,
}: {
  draft: DraftPost
  index: number
  count: number
  onChange: (patch: DraftPatch) => void
  onRemove: () => void
  onStep: (delta: number) => void
  onClose: () => void
}) {
  const uid = useUid()
  const { data: me } = useUser(uid)
  const [menu, setMenu] = useState(false)
  // The draft whose place name is being edited, so another photo starts out of the editor.
  const [locFor, setLocFor] = useState<string | null>(null)
  const editingLoc = locFor === draft.key
  const setEditingLoc = (on: boolean) => setLocFor(on ? draft.key : null)
  const [loc, setLoc] = useState('')
  const [showComments, setShowComments] = useState(() => window.innerWidth > 1100)
  // The menu's Edit caption, for the comment panel to pick up (it may not be mounted yet).
  const [captionReq, setCaptionReq] = useState<{ key: string; n: number } | null>(null)
  const reqSeq = useRef(0)
  const captionRequest = captionReq?.key === draft.key ? captionReq.n : 0
  // Moving to another photo drops an Edit caption that wasn't finished.
  const step = (delta: number) => {
    setCaptionReq(null)
    onStep(delta)
  }
  // The place name the editor opened with; leaving it unchanged saves nothing.
  const [locStart, setLocStart] = useState('')
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    root.current?.focus({ preventScroll: true })
    return () => prev?.focus?.({ preventScroll: true })
  }, [])

  // Escape and the arrow keys belong to this view, not the composer sheet beneath it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Fields handle their own keys (Escape leaves the field) and stop them there.
      if (menu || hasModifier(e) || isTyping(e)) return
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        onClose()
        return
      }
      if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const keepLoc = useRef(false)
  const startLocation = () => {
    if (draft.locked) return
    keepLoc.current = false
    setLoc(draft.location)
    setLocStart(draft.location)
    setEditingLoc(true)
  }
  const saveLocation = () => {
    if (keepLoc.current) return
    keepLoc.current = true
    setEditingLoc(false)
    if (loc.trim() !== locStart.trim()) onChange({ location: loc.trim(), locationEdited: true })
  }

  const place = draft.location || (draft.locating ? 'Finding location…' : draft.locked ? '' : 'Add a location')

  return createPortal(
    <motion.div
      className="viewer draft-viewer with-panel"
      role="dialog"
      aria-modal="true"
      aria-label="Photo before posting"
      ref={root}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="viewer-backdrop">
        <div className="viewer-bg">
          <img src={draft.preview} alt="" />
        </div>
      </div>

      <div className="viewer-col">
        <header className="viewer-head">
          <div className="viewer-bar">
            <span className="viewer-who">
              <Avatar user={me} size={36} />
              <span>
                <b>{me?.username ?? ''}</b>
                <small>Not posted yet</small>
              </span>
            </span>
            {count > 1 && (
              <span className="viewer-count">
                {index + 1} of {count}
              </span>
            )}
            {!draft.locked && (
              <button className="icon-btn glass" onClick={() => setMenu(true)} aria-label="More">
                <Icon name="more" size={22} />
              </button>
            )}
            <button className="icon-btn glass" onClick={onClose} aria-label="Back to all photos" aria-keyshortcuts="Escape" data-shortcut="Esc">
              <Icon name="close" size={20} stroke={2} />
            </button>
          </div>
        </header>

        <div className="viewer-stage draft-stage">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={draft.key}
              className="viewer-media"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.2 }}
            >
              <img src={draft.preview} alt="" draggable={false} />
            </motion.div>
          </AnimatePresence>
          {index > 0 && (
            <button className="viewer-nav prev" onClick={() => step(-1)} aria-label="Previous photo" aria-keyshortcuts="ArrowLeft" data-shortcut="←">
              <Icon name="chevron-left" size={26} stroke={2} />
            </button>
          )}
          {index < count - 1 && (
            <button className="viewer-nav next" onClick={() => step(1)} aria-label="Next photo" aria-keyshortcuts="ArrowRight" data-shortcut="→">
              <Icon name="chevron-right" size={26} stroke={2} />
            </button>
          )}
        </div>

        <footer className="viewer-foot">
          <div className="viewer-meta">
            {editingLoc ? (
              <input
                className="draft-loc-input"
                autoFocus
                value={loc}
                placeholder="Neighborhood, city…"
                aria-label="Location"
                onChange={(e) => setLoc(e.target.value)}
                onBlur={saveLocation}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveLocation()
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    keepLoc.current = true
                    setEditingLoc(false)
                  }
                }}
              />
            ) : (
              <h3>
                <button
                  className={`draft-loc ${draft.location ? '' : 'empty'}`}
                  onClick={startLocation}
                  disabled={draft.locked}
                  title={draft.locked ? undefined : 'Change location'}
                >
                  <Icon name="location" size={17} />
                  {place}
                </button>
              </h3>
            )}
            <h4>
              {fullDate.format(draft.capturedAt)} · {timeFmt.format(draft.capturedAt)}
            </h4>
            {draft.memory && (
              <p className="viewer-memory">
                <Icon name="rewind" size={15} /> Shared as a memory
              </p>
            )}
            {draft.caption && <p className="viewer-caption">{draft.caption}</p>}
          </div>
          <div className="viewer-actions">
            <button
              className={`icon-btn glass ${showComments ? 'on' : ''}`}
              onClick={() => {
                setShowComments((v) => !v)
                setCaptionReq(null)
              }}
              aria-label="Comments"
            >
              <Icon name="comment" size={23} />
            </button>
          </div>
        </footer>
      </div>

      <AnimatePresence initial={false}>
        {showComments && (
          <motion.aside
            className="viewer-panel"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 40 }}
          >
            <div className="viewer-panel-head">
              <b>Comments</b>
              <button
                className="icon-btn sm"
                onClick={() => {
                  setShowComments(false)
                  setCaptionReq(null)
                }}
                aria-label="Hide comments"
              >
                <Icon name="close" size={18} stroke={2} />
              </button>
            </div>
            <DraftComments
              key={draft.key}
              draft={draft}
              me={me}
              onChange={onChange}
              editRequest={captionRequest}
              onCaptionDone={() => setCaptionReq(null)}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      <Sheet open={menu} onClose={() => setMenu(false)} dark width={400}>
        <ActionList
          actions={[
            {
              label: draft.location ? 'Edit location' : 'Add location',
              icon: 'location',
              onClick: () => {
                setMenu(false)
                // After the menu has handed focus back, or it would blur (and close) the editor.
                requestAnimationFrame(startLocation)
              },
            },
            {
              label: draft.caption ? 'Edit caption' : 'Add a caption',
              icon: 'pencil',
              onClick: () => {
                setMenu(false)
                setShowComments(true)
                reqSeq.current += 1
                setCaptionReq({ key: draft.key, n: reqSeq.current })
              },
            },
            {
              label: 'Remove photo',
              icon: 'trash',
              danger: true,
              onClick: () => {
                setMenu(false)
                onRemove()
              },
            },
          ]}
        />
      </Sheet>
    </motion.div>,
    document.body,
  )
}

/** The comment panel for a draft: the caption first, then comments, all posted with the photo. */
function DraftComments({
  draft,
  me,
  onChange,
  editRequest,
  onCaptionDone,
}: {
  draft: DraftPost
  me: UserDoc | null | undefined
  onChange: (patch: DraftPatch) => void
  /** Non-zero, and new, to start editing the caption. */
  editRequest: number
  onCaptionDone: () => void
}) {
  const [text, setText] = useState('')
  const [captionMode, setCaptionMode] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)

  // Like a live post, the first comment on a post without a caption becomes its caption.
  const writesCaption = captionMode || (!draft.caption && draft.comments.length === 0)

  const startCaptionEdit = () => {
    setCaptionMode(true)
    setText(draft.caption)
  }
  // The menu's Edit caption asks with a new `editRequest`, possibly as this panel mounts.
  const [askedEdit, setAskedEdit] = useState(0)
  if (editRequest && askedEdit !== editRequest) {
    setAskedEdit(editRequest)
    startCaptionEdit()
  }
  useEffect(() => {
    if (captionMode) input.current?.focus()
  }, [captionMode, askedEdit])

  const submit = () => {
    const t = text.trim()
    if (draft.locked) return
    if (writesCaption) {
      if (!t && !captionMode) return
      onChange({ caption: t })
    } else {
      if (!t) return
      onChange({ comments: [...draft.comments, { key: `c${++seq}`, text: t }] })
    }
    setText('')
    if (captionMode) onCaptionDone()
    setCaptionMode(false)
  }

  const row = (key: string, body: string, isCaption: boolean, onDelete: () => void, onEdit?: () => void) => (
    <motion.div
      key={key}
      className={`comment ${isCaption ? 'caption' : ''}`}
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={{ duration: 0.25 }}
    >
      <Avatar user={me} size={32} />
      <div className="comment-body">
        <div className="comment-head">
          <b>{me?.username ?? ''}</b>
          {!isCaption && <span className="muted">Posts with the photo</span>}
        </div>
        <p className="comment-text">{body}</p>
        {!draft.locked && (
          <div className="comment-actions">
            {onEdit && <button onClick={onEdit}>Edit</button>}
            <button onClick={onDelete}>Delete</button>
          </div>
        )}
      </div>
    </motion.div>
  )

  return (
    <div className="comments">
      <div className="comments-list scroll-y">
        {draft.caption &&
          row('caption', draft.caption, true, () => onChange({ caption: '' }), startCaptionEdit)}
        {!draft.caption && draft.comments.length === 0 && (
          <div className="comments-empty">
            <Icon name="comment" size={30} stroke={1.4} />
            <p>Add a caption or a comment. They're posted with the photo.</p>
          </div>
        )}
        <AnimatePresence initial={false}>
          {draft.comments.map((c) =>
            row(c.key, c.text, false, () => onChange({ comments: draft.comments.filter((x) => x.key !== c.key) })),
          )}
        </AnimatePresence>
      </div>
      {!draft.locked && (
        <form
          className="comments-input"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <textarea
            ref={input}
            rows={1}
            value={text}
            placeholder={writesCaption ? (captionMode && draft.caption ? 'Edit caption…' : 'Add a caption…') : 'Add a comment…'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') (e.target as HTMLElement).blur()
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <motion.button
            className="comments-send"
            disabled={writesCaption ? !text.trim() && !(captionMode && draft.caption) : !text.trim()}
            whileTap={{ scale: 0.85 }}
            aria-label={writesCaption ? 'Save caption' : 'Add comment'}
          >
            <Icon name={writesCaption ? 'check' : 'send'} size={19} stroke={2} />
          </motion.button>
        </form>
      )}
    </div>
  )
}
