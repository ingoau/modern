import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Ambient } from '../components/Ambient'
import { Icon } from '../components/Icon'
import { sendCode, verifyCode } from '../lib/auth'
import { COUNTRIES, flag, guessCountry, toE164 } from '../lib/countries'
import { errorMessage } from '../lib/errors'
import './login.css'

type Step = 'phone' | 'code'

const slide = {
  initial: (dir: number) => ({ opacity: 0, x: dir * 40, filter: 'blur(6px)' }),
  animate: { opacity: 1, x: 0, filter: 'blur(0px)' },
  exit: (dir: number) => ({ opacity: 0, x: dir * -40, filter: 'blur(6px)' }),
}

export function Login() {
  const [step, setStep] = useState<Step>('phone')
  const [country, setCountry] = useState(guessCountry)
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)

  const dial = COUNTRIES.find((c) => c[0] === country)?.[2] ?? ''
  // Without a country, only a number typed with its own + code can be used.
  const e164 = useMemo(() => (dial || number.trim().startsWith('+') ? toE164(dial, number) : ''), [dial, number])
  const validPhone = /^\+\d{8,15}$/.test(e164)

  useEffect(() => {
    if (resendIn <= 0) return
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  async function submitPhone(e?: React.FormEvent) {
    e?.preventDefault()
    if (!validPhone || busy) return
    setBusy(true)
    setError(null)
    try {
      await sendCode(e164)
      setStep('code')
      setCode('')
      setResendIn(30)
    } catch (err) {
      setError(errorMessage(err, "Couldn't send a code to that number."))
    } finally {
      setBusy(false)
    }
  }

  async function submitCode(value = code) {
    if (value.length < 6 || busy) return
    setBusy(true)
    setError(null)
    try {
      await verifyCode(e164, value)
      // onAuthStateChanged takes it from here
    } catch (err) {
      setError(errorMessage(err, "That code didn't work. Try again."))
      setCode('')
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <Ambient tone="oxblood" />
      <div className="login-inner">
        <motion.header
          className="login-hero"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="login-mark display">Modern</div>
          <h1 className="login-tag serif">A web client for Retro</h1>
          <p className="login-description">Share photos from your week and catch up with friends.</p>
        </motion.header>

        <motion.div
          className="login-card"
          initial={{ opacity: 0, y: 40, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
          <AnimatePresence mode="wait" custom={step === 'code' ? 1 : -1} initial={false}>
            {step === 'phone' ? (
              <motion.form
                key="phone"
                custom={-1}
                variants={slide}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={submitPhone}
              >
                <h2 className="login-title">Sign in to Retro</h2>
                <p className="login-sub">We'll text you a sign-in code.</p>
                <div className="phone-row">
                  <label className="country">
                    <span aria-hidden="true">
                      {country ? (
                        <>
                          <b className="cc">{country}</b> +{dial}
                        </>
                      ) : (
                        'Country'
                      )}
                    </span>
                    <Icon name="chevron-down" size={16} />
                    <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
                      <option value="" disabled>
                        Choose your country
                      </option>
                      {COUNTRIES.map(([iso, name, d]) => (
                        <option key={iso} value={iso}>
                          {flag(iso)} {name} (+{d})
                        </option>
                      ))}
                    </select>
                  </label>
                  <input
                    className="phone-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="Phone number"
                    value={number}
                    autoFocus
                    onChange={(e) => setNumber(e.target.value)}
                  />
                </div>
                <ErrorLine error={error} />
                <button className="login-cta" disabled={!validPhone || busy}>
                  {busy ? <Spinner /> : 'Send code'}
                </button>
                <p className="login-fine">Your phone number and sign-in details go directly to Retro.</p>
              </motion.form>
            ) : (
              <motion.div
                key="code"
                custom={1}
                variants={slide}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                <button
                  type="button"
                  className="login-back"
                  onClick={() => {
                    setStep('phone')
                    setError(null)
                  }}
                >
                  <Icon name="chevron-left" size={18} /> {e164}
                </button>
                <h2 className="login-title">Enter the code</h2>
                <p className="login-sub">We texted a 6-digit code to {e164}.</p>
                <CodeInput
                  value={code}
                  disabled={busy}
                  onChange={(v) => {
                    setCode(v)
                    setError(null)
                    if (v.length === 6) void submitCode(v)
                  }}
                />
                <ErrorLine error={error} />
                <button className="login-cta" disabled={code.length < 6 || busy} onClick={() => submitCode()}>
                  {busy ? <Spinner /> : 'Verify'}
                </button>
                <button
                  type="button"
                  className="login-resend"
                  disabled={resendIn > 0 || busy}
                  onClick={() => submitPhone()}
                >
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  )
}

function ErrorLine({ error }: { error: string | null }) {
  return (
    <AnimatePresence>
      {error && (
        <motion.p
          className="login-error"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto', x: [0, -6, 6, -4, 4, 0] }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.35 }}
        >
          {error}
        </motion.p>
      )}
    </AnimatePresence>
  )
}

export function Spinner({ size = 20 }: { size?: number }) {
  return <Icon name="spinner" className="spinner" size={size} stroke={2.5} role="img" aria-hidden={false} aria-label="Loading" />
}

function CodeInput({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <label className="code-input" onClick={() => ref.current?.focus()}>
      <input
        ref={ref}
        className="sr-only"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        disabled={disabled}
        aria-label="Verification code"
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />
      {Array.from({ length: 6 }, (_, i) => (
        <motion.span
          key={i}
          className={`code-box ${i === value.length ? 'active' : ''}`}
          animate={value[i] ? { scale: [1, 1.12, 1] } : { scale: 1 }}
          transition={{ duration: 0.2 }}
        >
          {value[i] ?? ''}
        </motion.span>
      ))}
    </label>
  )
}
