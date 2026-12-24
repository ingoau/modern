import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Ambient } from '../components/Ambient'
import { setFullName, setUsername } from '../data/api'
import { logout } from '../lib/auth'
import { errorMessage } from '../lib/errors'
import { Spinner } from './Login'
import './login.css'

const USERNAME = /^[a-z0-9._]{3,30}$/

/** Shown after first sign-in when the account has no username yet. */
export function Onboarding({ initialName }: { initialName?: string }) {
  const [step, setStep] = useState<'name' | 'username'>(initialName ? 'username' : 'name')
  const [name, setName] = useState(initialName ?? '')
  const [username, setUser] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submitName(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await setFullName(name.trim())
      setStep('username')
    } catch (err) {
      setError(errorMessage(err, "Couldn't save your name."))
    } finally {
      setBusy(false)
    }
  }

  async function submitUsername(e: React.FormEvent) {
    e.preventDefault()
    const u = username.trim().toLowerCase()
    if (!USERNAME.test(u)) return setError('3–30 characters: letters, numbers, periods and underscores.')
    setBusy(true)
    setError(null)
    try {
      await setUsername(u, true)
      // The live user doc updates and App moves on by itself.
    } catch (err) {
      setError(errorMessage(err, 'That username is taken.'))
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <Ambient tone="olive" />
      <div className="login-inner">
        <header className="login-hero">
          <div className="login-mark display">Modern</div>
          <h1 className="login-tag serif">Set up your Retro profile</h1>
        </header>
        <motion.div className="login-card" layout>
          <AnimatePresence mode="wait" initial={false}>
            {step === 'name' ? (
              <motion.form key="name" onSubmit={submitName} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
                <h2 className="login-title">What's your name?</h2>
                <p className="login-sub">Friends will see this name.</p>
                <input className="phone-input onb-input" autoFocus placeholder="Full name" autoComplete="name" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
                {error && <p className="login-error">{error}</p>}
                <button className="login-cta" disabled={!name.trim() || busy}>
                  {busy ? <Spinner /> : 'Continue'}
                </button>
              </motion.form>
            ) : (
              <motion.form key="user" onSubmit={submitUsername} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
                <h2 className="login-title">Pick a username</h2>
                <p className="login-sub">Friends can find you by username. You can change it later.</p>
                <div className="onb-user">
                  <span>@</span>
                  <input
                    className="phone-input"
                    autoFocus
                    placeholder="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={username}
                    maxLength={30}
                    onChange={(e) => setUser(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))}
                  />
                </div>
                {error && <p className="login-error">{error}</p>}
                <button className="login-cta" disabled={username.length < 3 || busy}>
                  {busy ? <Spinner /> : 'Finish'}
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </motion.div>
        <button className="login-back onb-switch" onClick={() => logout()}>
          Use a different number
        </button>
      </div>
    </div>
  )
}
