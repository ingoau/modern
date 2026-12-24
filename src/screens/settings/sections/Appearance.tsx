import { flushSync } from 'react-dom'
import { useTheme, type ThemePref } from '../../../lib/theme'
import { Group, LoadError, Segmented, ToggleRow } from '../controls'
import { useMediaQuery, usePrivateFlags } from '../hooks'

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

type VTDocument = Document & { startViewTransition?: (cb: () => void) => unknown }

export function AppearanceSection() {
  const pref = useTheme((t) => t.pref)
  const setPref = useTheme((t) => t.set)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const resolved = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
  const { error, flag } = usePrivateFlags()

  const change = (p: ThemePref) => {
    const d = document as VTDocument
    if (!reduceMotion && typeof d.startViewTransition === 'function') {
      // Cross-fade the whole page between themes where the browser supports it.
      d.startViewTransition(() => flushSync(() => setPref(p)))
    } else {
      setPref(p)
    }
  }

  return (
    <>
      <Group title="Theme">
        <div className="set-theme">
          <div className="set-theme-controls">
            <Segmented label="Theme" value={pref} options={THEMES} onChange={change} />
            <p className="set-hint">
              {pref === 'system'
                ? `Following your device, which is in ${resolved} mode right now.`
                : `Always ${resolved}, whatever your device is set to.`}
            </p>
          </div>
          <ThemePreview />
        </div>
      </Group>

      <LoadError error={error} />
      <Group title="Viewer">
        <ToggleRow
          label="Advance after liking"
          sub="Show the next photo after a like"
          {...flag('advanceOnLikeDisabled', { invert: true })}
        />
      </Group>
    </>
  )
}

/** A miniature of the app drawn with the live theme tokens, so it follows the current theme. */
function ThemePreview() {
  return (
    <div className="set-preview" aria-hidden="true">
      <div className="set-preview-top">
        <span className="set-preview-avatar" />
        <span className="set-preview-lines">
          <span className="set-preview-title">Week 49</span>
          <span className="set-preview-line short" />
        </span>
        <span className="set-preview-pill" />
      </div>
      <div className="set-preview-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`set-preview-tile t${i}`} />
        ))}
      </div>
      <div className="set-preview-bar">
        <span />
        <span />
        <span className="on" />
        <span />
      </div>
    </div>
  )
}
