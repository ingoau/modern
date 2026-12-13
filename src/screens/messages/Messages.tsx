import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { getDirectThread } from '../../data/api'
import { errorMessage } from '../../lib/errors'
import { Conversation } from './Conversation'
import { Inbox } from './Inbox'
import { NewMessageSheet } from './NewMessageSheet'
import './messages.css'
import { useParamFlag } from '../../lib/useParamFlag'

/**
 * Messages: inbox + conversation. Routes:
 *   /messages            inbox (and an empty right pane on wide screens)
 *   /messages/:threadId  a conversation
 *   /messages/to/:uid    resolves the 1:1 thread with `uid`, then redirects
 */
export function MessagesScreen() {
  const { threadId, uid } = useParams()
  const [compose, setCompose] = useState(false)
  useParamFlag('new', useCallback(() => setCompose(true), []))
  const open = !!(threadId || uid)

  return (
    <div className={`msg-root ${open ? 'has-thread' : ''}`}>
      <aside className="msg-pane-list">
        <Inbox activeId={threadId} onCompose={() => setCompose(true)} />
      </aside>
      <section className="msg-pane-main">
        {uid && !threadId ? (
          <ResolveDirect key={uid} uid={uid} />
        ) : threadId ? (
          <Conversation key={threadId} threadId={threadId} />
        ) : (
          <div className="empty-state msg-pane-empty">
            <span className="msg-pane-empty-icon" aria-hidden>
              <Icon name="chat" size={34} stroke={1.6} />
            </span>
            <h3>Your messages</h3>
            <p>Pick a conversation, or start a new one with friends.</p>
            <button className="pill solid" onClick={() => setCompose(true)} aria-keyshortcuts="M">
              New message
            </button>
          </div>
        )}
      </section>
      <NewMessageSheet open={compose} onClose={() => setCompose(false)} />
    </div>
  )
}

function ResolveDirect({ uid }: { uid: string }) {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    getDirectThread(uid).then(
      (id) => live && navigate(`/messages/${id}`, { replace: true }),
      (e) => live && setError(errorMessage(e, "Couldn't open that conversation.")),
    )
    return () => {
      live = false
    }
  }, [uid, navigate])
  return (
    <div className="empty-state msg-pane-empty">
      {error ? (
        <>
          <h3>Can't open chat</h3>
          <p>{error}</p>
          <Link className="pill" to="/messages">
            Back to messages
          </Link>
        </>
      ) : (
        <>
          <span className="msg-spinner" aria-hidden />
          <p>Opening conversation…</p>
        </>
      )}
    </div>
  )
}
