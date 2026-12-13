import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useMe } from '../data/hooks'
import { navHints } from '../lib/keys'
import { useUI } from '../lib/ui'
import { Avatar } from './Avatar'
import { Icon, type IconName } from './Icon'
import './shell.css'

type NavItem = { to: string; label: string; icon: IconName; activeIcon?: IconName; badge?: number; end?: boolean }

const PAGE_SCALE_FROM = 0.96
const PAGE_TRANSITION = { duration: 0.22, ease: [0.2, 0, 0, 1] } as const

export function Shell({ children, badges }: { children: ReactNode; badges?: Partial<Record<string, number>> }) {
  const location = useLocation()
  const { data: me } = useMe()
  const openComposer = useUI((s) => s.openComposer)

  const primary: NavItem[] = [
    { to: '/', label: 'Home', icon: 'home', activeIcon: 'home-fill', end: true },
    { to: '/friends', label: 'Friends', icon: 'friends', activeIcon: 'friends-fill', badge: badges?.friends },
    { to: '/rewind', label: 'Rewind', icon: 'rewind' },
    { to: '/activity', label: 'Activity', icon: 'bell', activeIcon: 'bell-fill', badge: badges?.activity },
    { to: '/me', label: 'Profile', icon: 'profile', activeIcon: 'profile-fill' },
  ]
  const secondary: NavItem[] = [
    { to: '/albums', label: 'Albums', icon: 'book' },
    { to: '/messages', label: 'Messages', icon: 'chat', activeIcon: 'chat-fill', badge: badges?.messages },
  ]

  const section = '/' + (location.pathname.split('/')[1] ?? '')
  const immersive = section === '/rewind'

  return (
    <div className={`shell ${immersive ? 'immersive' : ''}`}>
      <aside className="sidebar">
        <NavLink to="/" className="wordmark display" aria-label="Modern home">
          <span className="wm-full">Modern</span>
          <span className="wm-short">M</span>
        </NavLink>
        <nav className="side-nav" aria-label="Main">
          {primary.map((item) => (
            <SideLink key={item.to} item={item} />
          ))}
          <div className="side-sep" />
          {secondary.map((item) => (
            <SideLink key={item.to} item={item} />
          ))}
        </nav>
        <button className="side-post" onClick={() => openComposer()} aria-label="Add photos" aria-keyshortcuts="N">
          <Icon name="plus" size={20} stroke={2} />
          <span>Add photos</span>
        </button>
        <div className="side-foot">
          <NavLink to="/settings" className="side-me" aria-label="Settings" data-shortcut={navHints['/settings']}>
            <Avatar user={me} size={34} />
            <span className="side-me-text">
              <b>{me?.username ?? '…'}</b>
              <small>{me?.fullName ?? 'Settings'}</small>
            </span>
            <Icon name="gear" size={18} className="side-me-gear" />
          </NavLink>
        </div>
      </aside>

      <main className="main">
        {/* An exiting copy of Routes would also mount the incoming screen. */}
        {/* Like the app, a new screen scales up into place. */}
        <motion.div
          key={section}
          className="page"
          initial={{ opacity: 0, scale: PAGE_SCALE_FROM }}
          animate={{ opacity: 1, scale: 1 }}
          transition={PAGE_TRANSITION}
        >
          {children}
        </motion.div>
      </main>

      <nav className="tabbar" aria-label="Tabs">
        {primary.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className="tab" aria-label={item.label} data-shortcut={navHints[item.to]}>
            {({ isActive }) => (
              <motion.span whileTap={{ scale: 0.85 }} className="tab-icon">
                <Icon name={isActive ? (item.activeIcon ?? item.icon) : item.icon} size={27} stroke={isActive ? 2.1 : 1.7} />
                {!!item.badge && <span className="tab-dot" />}
              </motion.span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

function SideLink({ item }: { item: NavItem }) {
  return (
    <NavLink to={item.to} end={item.end} className="side-link" aria-label={item.label} data-shortcut={navHints[item.to]}>
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="side-active"
              className="side-active"
              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
            />
          )}
          <span className="side-icon">
            <Icon name={isActive ? (item.activeIcon ?? item.icon) : item.icon} size={25} stroke={isActive ? 2.1 : 1.7} />
          </span>
          <span className="side-label">{item.label}</span>
          {!!item.badge && <span className="side-badge">{item.badge > 99 ? '99+' : item.badge}</span>}
        </>
      )}
    </NavLink>
  )
}
