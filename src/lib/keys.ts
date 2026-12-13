import type { IconName } from '../components/Icon'

export const GOTO: Record<string, { to: string; label: string; icon: IconName }> = {
  h: { to: '/', label: 'Home', icon: 'home' },
  f: { to: '/friends', label: 'Friends', icon: 'friends' },
  r: { to: '/rewind', label: 'Rewind', icon: 'rewind' },
  a: { to: '/activity', label: 'Activity', icon: 'bell' },
  p: { to: '/me', label: 'Profile', icon: 'profile' },
  m: { to: '/messages', label: 'Messages', icon: 'chat' },
  l: { to: '/albums', label: 'Albums', icon: 'book' },
  s: { to: '/settings', label: 'Settings', icon: 'gear' },
}

export const navHints = Object.fromEntries(Object.entries(GOTO).map(([key, item]) => [item.to, `G ${key.toUpperCase()}`]))

/** The key event comes from somewhere the user is typing. */
export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || !!t.closest?.('input, textarea, select, [contenteditable]'))
}

/** Modifier chords belong to the browser/OS (copy, address bar, save…). */
export const hasModifier = (e: KeyboardEvent) => e.metaKey || e.ctrlKey || e.altKey

/** A sheet or the command palette is on top and owns the keyboard. */
export const overlayOpen = () => !!document.querySelector('.sheet-root, .pal-scrim')

/** Space/Enter on a focused button should press it, not drive a page shortcut. */
export const onButton = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.('button, a, [role="button"]')

/** Two short taps of the same modifier. A chord, held key or lost focus cancels the pair. */
export function doubleModifier() {
  type Tap = Pick<KeyboardEvent, 'key' | 'timeStamp'>
  let down: Tap | undefined
  let last: Tap | undefined
  return (e?: KeyboardEvent) => {
    if (
      !e || (e.key !== 'Control' && e.key !== 'Meta') || e.repeat ||
      e.altKey || e.shiftKey || (e.key === 'Control' ? e.metaKey : e.ctrlKey)
    ) {
      down = last = undefined
      return false
    }
    if (e.type === 'keydown' && !down) {
      down = { key: e.key, timeStamp: e.timeStamp }
      return false
    }
    const tap = e.type === 'keyup' && down?.key === e.key && e.timeStamp - down.timeStamp <= 400
    down = undefined
    const twice = tap && last?.key === e.key && e.timeStamp - last.timeStamp <= 450
    last = tap && !twice ? { key: e.key, timeStamp: e.timeStamp } : undefined
    return twice
  }
}
