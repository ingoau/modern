import { AnimatePresence, motion } from 'motion/react'
import { useId, useState } from 'react'
import { clearAddress, updatePrivateSettings } from '../../../data/api'
import { usePostcardCredits } from '../../../data/hooks'
import type { PrivateSettings } from '../../../data/types'
import { COUNTRIES } from '../../../lib/countries'
import { errorMessage } from '../../../lib/errors'
import { toast } from '../../../lib/ui'
import { Group, InfoRow, LoadError, SkeletonRows, Spinner } from '../controls'
import { usePrivateFlags } from '../hooks'

type Address = Required<NonNullable<PrivateSettings['address']>>
const EMPTY: Address = { line1: '', line2: '', city: '', state: '', postalCode: '', country: '' }
const KEYS = Object.keys(EMPTY) as (keyof Address)[]

const COUNTRY_OPTIONS = [...COUNTRIES].sort((a, b) => a[1].localeCompare(b[1]))

export function PostcardsSection() {
  const { s, loading, error } = usePrivateFlags()
  const credits = usePostcardCredits()
  const n = credits.data?.availableCredits ?? 0

  return (
    <>
      <Group note="Order postcards in the Retro app.">
        <InfoRow
          icon="send"
          label={
            credits.loading && !credits.data ? (
              <span className="skel set-skel-line" />
            ) : (
              `${n} postcard credit${n === 1 ? '' : 's'} available`
            )
          }
          sub="Use credits to send postcards"
        >
          <span className="set-credits display">{credits.loading && !credits.data ? '–' : n}</span>
        </InfoRow>
      </Group>

      <LoadError error={error} />
      {loading ? <SkeletonRows n={4} /> : <AddressForm stored={s.address} />}
    </>
  )
}

function AddressForm({ stored }: { stored: PrivateSettings['address'] }) {
  // The Android app stores missing lines as null; treat those as empty strings.
  const saved = Object.fromEntries(KEYS.map((k) => [k, (stored as Partial<Address> | undefined)?.[k] ?? ''])) as Address
  const [draft, setDraft] = useState<Address | null>(null)
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null)
  const a = draft ?? saved
  const dirty = draft !== null && KEYS.some((k) => draft[k].trim() !== saved[k])
  const hasStored = !!stored && KEYS.some((k) => !!stored[k])
  const complete = !!(a.line1.trim() && a.city.trim() && a.postalCode.trim() && a.country.trim())
  const known = COUNTRY_OPTIONS.some(([code]) => code === a.country)

  const set = (k: keyof Address) => (v: string) => setDraft({ ...a, [k]: v })

  const save = async () => {
    if (!draft) return
    setBusy('save')
    try {
      const clean = Object.fromEntries(KEYS.map((k) => [k, draft[k].trim()])) as Address
      await updatePrivateSettings({ address: clean })
      setDraft(null)
      toast('Saved')
    } catch (err) {
      toast(errorMessage(err, "Couldn't save your address."), 'error')
    } finally {
      setBusy(null)
    }
  }

  const clear = async () => {
    setBusy('clear')
    try {
      await clearAddress()
      setDraft(null)
      toast('Address cleared')
    } catch (err) {
      toast(errorMessage(err, "Couldn't clear your address."), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Group title="Mailing address">
      <form
        className="set-fields set-address"
        onSubmit={(e) => {
          e.preventDefault()
          if (dirty && complete) void save()
        }}
      >
        <Field label="Address line 1" value={a.line1} onChange={set('line1')} autoComplete="address-line1" wide />
        <Field label="Address line 2" value={a.line2} onChange={set('line2')} autoComplete="address-line2" optional wide />
        <Field label="City" value={a.city} onChange={set('city')} autoComplete="address-level2" />
        <Field label="State / region" value={a.state} onChange={set('state')} autoComplete="address-level1" optional />
        <Field label="Postal code" value={a.postalCode} onChange={set('postalCode')} autoComplete="postal-code" />
        <CountrySelect value={a.country} known={known} onChange={set('country')} />

        <div className="set-form-actions">
          <button
            type="button"
            className="pill ghost"
            disabled={!hasStored || busy !== null}
            onClick={() => void clear()}
          >
            {busy === 'clear' ? <Spinner size={16} /> : 'Clear address'}
          </button>
          <AnimatePresence initial={false}>
            {dirty && (
              <motion.div
                className="set-form-actions-right"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
              >
                <button type="button" className="pill ghost" onClick={() => setDraft(null)}>
                  Discard
                </button>
                <button type="submit" className="pill solid" disabled={!complete || busy !== null}>
                  {busy === 'save' ? <Spinner size={16} /> : 'Save address'}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </form>
    </Group>
  )
}

function Field({
  label,
  value,
  onChange,
  autoComplete,
  optional,
  wide,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  autoComplete?: string
  optional?: boolean
  wide?: boolean
}) {
  const id = useId()
  return (
    <div className={`set-field ${wide ? 'wide' : ''}`}>
      <label className="set-label" htmlFor={id}>
        {label} {optional && <span className="muted">(optional)</span>}
      </label>
      <input id={id} className="field" value={value} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function CountrySelect({ value, known, onChange }: { value: string; known: boolean; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <div className="set-field">
      <label className="set-label" htmlFor={id}>
        Country
      </label>
      <select id={id} className="field set-select" value={value} autoComplete="country" onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {value && !known && <option value={value}>{value}</option>}
        {COUNTRY_OPTIONS.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </div>
  )
}
