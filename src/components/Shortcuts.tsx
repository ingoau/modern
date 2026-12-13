import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useFriendGroups } from '../data/hooks'
import { useUsers } from '../screens/messages/data'
import { logout } from '../lib/auth'
import { doubleModifier, GOTO, hasModifier, isTyping, overlayOpen } from '../lib/keys'
import { useTheme } from '../lib/theme'
import { useUI } from '../lib/ui'
import { Avatar } from './Avatar'
import { Icon, type IconName } from './Icon'
import { Sheet } from './Sheet'
import './shortcuts.css'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = isMac ? '⌘' : 'Ctrl'

const ACTIONS: Record<string, { id: string; label: string; icon: IconName; to: string }> = {
  m: { id: 'msg-new', label: 'New message', icon: 'send', to: '/messages?new=1' },
  i: { id: 'invite', label: 'Invite friends', icon: 'user-plus', to: '/friends?invite=1' },
  r: { id: 'recap', label: 'Make a recap', icon: 'sparkle', to: '/me?recap=1' },
  k: { id: 'keys', label: 'Manage keys', icon: 'key', to: '/me?keys=1' },
}

const SHORTCUT_GROUPS: { title: string; items: [keys: string[], label: string][] }[] = [
  {
    title: 'Anywhere',
    items: [
      [[MOD, MOD], 'Toggle button hints'],
      [[MOD, 'K'], 'Command palette'],
      [['N'], 'Add photos'],
      ...Object.entries(ACTIONS).map(([k, v]): [string[], string] => [[k.toUpperCase()], v.label]),
      [['/'], 'Search people'],
      [['T'], 'Cycle light / dark / system'],
      [['?'], 'Show shortcuts'],
    ],
  },
  {
    title: 'Go to',
    items: Object.entries(GOTO).map(([k, v]) => [['G', k.toUpperCase()], v.label]),
  },
  {
    title: 'Home',
    items: [
      [['['], 'Previous week'],
      [[']'], 'Next week'],
      [['0'], 'Back to this week'],
      [['U'], 'View unseen photos'],
    ],
  },
  {
    title: 'Photo viewer',
    items: [
      [['←', '→'], 'Previous / next photo'],
      [['Space'], 'Next photo'],
      [['F'], 'Like / unlike'],
      [['C'], 'Toggle comments'],
      [['.'], 'More actions'],
      [['Double-click'], 'Like'],
      [['Esc'], 'Close'],
    ],
  },
  {
    title: 'Rewind',
    items: [
      [['Space'], 'Play / pause'],
      [['S'], 'Shuffle'],
      [['D'], 'Pick a date'],
      [['←', '→'], 'Step through'],
    ],
  },
]

/** Global keyboard shortcuts, the `?` cheat sheet and the ⌘K palette. */
export function Shortcuts() {
  const navigate = useNavigate()
  const location = useLocation()
  const [help, setHelp] = useState(false)
  const [palette, setPalette] = useState(false)
  const [chord, setChord] = useState(false)
  const chordTimer = useRef<number>(0)

  useEffect(() => {
    const tappedTwice = doubleModifier()
    let scope: HTMLElement | undefined
    function clear() {
      scope?.removeAttribute('data-key-hints')
      scope = undefined
      tappedTwice()
    }
    function onKey(e: KeyboardEvent) {
      if (isTyping(e) || (e.key !== 'Control' && e.key !== 'Meta')) return clear()
      if (!tappedTwice(e)) return
      if (scope) return clear()
      // Portals append after the shell, with nested sheets after their viewer.
      scope = Array.from(document.querySelectorAll<HTMLElement>('.shell, .viewer, .sheet-root, .pal-scrim')).at(-1)
      scope?.setAttribute('data-key-hints', '')
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    window.addEventListener('pointerdown', clear, true)
    window.addEventListener('blur', clear)
    return () => {
      clear()
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
      window.removeEventListener('pointerdown', clear, true)
      window.removeEventListener('blur', clear)
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
        return
      }
      if (hasModifier(e) || isTyping(e)) return
      const ui = useUI.getState()
      // The viewer and sheets own the keyboard while open.
      if (ui.viewer || ui.composer || overlayOpen()) return
      if (chord) {
        window.clearTimeout(chordTimer.current)
        setChord(false)
        const g = GOTO[e.key.toLowerCase()]
        e.preventDefault()
        if (g) navigate(g.to)
        return
      }
      const action = ACTIONS[e.key]
      if (action) {
        e.preventDefault()
        navigate(action.to)
        return
      }
      switch (e.key) {
        case 'g':
          e.preventDefault()
          setChord(true)
          chordTimer.current = window.setTimeout(() => setChord(false), 1200)
          break
        case 'n':
          e.preventDefault()
          ui.openComposer()
          break
        case '/':
          e.preventDefault()
          navigate('/friends?search=1', { replace: location.pathname === '/friends' })
          break
        case '?':
          setHelp(true)
          break
        case 't': {
          const order = ['system', 'light', 'dark'] as const
          const t = useTheme.getState()
          const next = order[(order.indexOf(t.pref) + 1) % 3]
          t.set(next)
          ui.toast?.(`Theme: ${next}`)
          break
        }
        case '[':
        case ']':
        case '0':
          if (location.pathname === '/') {
            e.preventDefault()
            window.dispatchEvent(new CustomEvent('modern:week', { detail: e.key === '[' ? -1 : e.key === ']' ? 1 : 0 }))
          }
          break
        case 'u':
          if (location.pathname === '/') window.dispatchEvent(new Event('modern:unseen'))
          break
      }
    }
    // Capture phase: runs before page-level handlers, which skip events we've
    // already consumed (e.defaultPrevented) — e.g. the H in "G then H" on Rewind.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [chord, navigate, location.pathname])

  return (
    <>
      <AnimatePresence>
        {chord && (
          <motion.div className="kbd-chord" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}>
            <kbd>G</kbd>
            <span>then</span>
            {Object.entries(GOTO).map(([k, v]) => (
              <span key={k} className="kbd-chord-opt">
                <kbd>{k.toUpperCase()}</kbd> {v.label}
              </span>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <Sheet open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" width={640}>
        <div className="kbd-help">
          {SHORTCUT_GROUPS.map((g) => (
            <section key={g.title}>
              <h4>{g.title}</h4>
              {g.items.map(([keys, label]) => (
                <div className="kbd-row" key={label}>
                  <span>{label}</span>
                  <span className="kbd-keys">
                    {keys.map((k, i) => (
                      <Fragment key={i}>
                        {i > 0 && g.title === 'Go to' && <span className="kbd-then">then</span>}
                        <kbd>{k}</kbd>
                      </Fragment>
                    ))}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </Sheet>
      <AnimatePresence>{palette && <Palette onClose={() => setPalette(false)} onHelp={() => setHelp(true)} />}</AnimatePresence>
    </>
  )
}

type Cmd = { id: string; label: string; hint?: string; icon?: IconName; user?: Parameters<typeof Avatar>[0]['user']; run: () => void }

function Palette({ onClose, onHelp }: { onClose: () => void; onHelp: () => void }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const { accepted } = useFriendGroups()
  const friendIds = useMemo(() => accepted.map((f) => f.id), [accepted])
  const users = useUsers(friendIds)
  const setTheme = useTheme((s) => s.set)
  const list = useRef<HTMLDivElement>(null)

  const cmds = useMemo<Cmd[]>(() => {
    const go = (to: string) => () => navigate(to)
    const base: Cmd[] = [
      { id: 'post', label: 'Add photos', hint: 'N', icon: 'plus', run: () => useUI.getState().openComposer() },
      ...Object.entries(GOTO).map(([k, v]) => ({ id: `go-${k}`, label: `Go to ${v.label}`, hint: `G ${k.toUpperCase()}`, icon: v.icon, run: go(v.to) })),
      ...Object.entries(ACTIONS).map(([k, v]) => ({ ...v, hint: k.toUpperCase(), run: go(v.to) })),
      { id: 'light', label: 'Light mode', icon: 'sparkle', run: () => setTheme('light') },
      { id: 'dark', label: 'Dark mode', icon: 'sparkle', run: () => setTheme('dark') },
      { id: 'system', label: 'Match system theme', icon: 'sparkle', run: () => setTheme('system') },
      { id: 'help', label: 'Keyboard shortcuts', hint: '?', icon: 'grid', run: onHelp },
      { id: 'logout', label: 'Log out', icon: 'logout', run: () => logout() },
    ]
    const people: Cmd[] = friendIds.flatMap((id) => {
      const u = users.get(id)
      return u ? [{ id: `u-${id}`, label: u.username ?? id, hint: u.fullName, user: u, run: go(`/u/${id}`) }] : []
    })
    return [...base, ...people]
  }, [friendIds, users, navigate, onHelp, setTheme])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return cmds.filter((c) => !c.user).concat(cmds.filter((c) => c.user).slice(0, 5))
    return cmds
      .map((c) => {
        const hay = `${c.label} ${c.hint ?? ''}`.toLowerCase()
        const i = hay.indexOf(s)
        return { c, score: i < 0 ? -1 : i === 0 ? 2 : hay.includes(' ' + s) ? 1 : 0.5 }
      })
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.c)
      .slice(0, 30)
  }, [cmds, q])

  const active = Math.min(sel, Math.max(shown.length - 1, 0))

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function run(c: Cmd | undefined) {
    if (!c) return
    onClose()
    c.run()
  }

  return (
    <motion.div className="pal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
      <motion.div
        className="pal"
        role="dialog"
        aria-label="Command palette"
        initial={{ opacity: 0, y: -12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 520, damping: 38 }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pal-input">
          <Icon name="search" size={18} />
          <input
            autoFocus
            placeholder="Search friends, pages and actions…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSel((s) => Math.min(s + 1, shown.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel((s) => Math.max(s - 1, 0))
              } else if (e.key === 'Enter') run(shown[active])
              else if (e.key === 'Escape') onClose()
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list" ref={list}>
          {shown.length === 0 && <div className="pal-empty muted">No matches</div>}
          {shown.map((c, i) => (
            <button key={c.id} data-i={i} className={`pal-item ${i === active ? 'on' : ''}`} onMouseMove={() => setSel(i)} onClick={() => run(c)}>
              {c.user ? <Avatar user={c.user} size={26} /> : <span className="pal-icon"><Icon name={c.icon ?? 'sparkle'} size={17} /></span>}
              <span className="pal-label">{c.label}</span>
              {c.hint && (c.user ? <span className="muted pal-sub">{c.hint}</span> : <kbd>{c.hint}</kbd>)}
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  )
}
