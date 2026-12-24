import { AnimatePresence, motion } from 'motion/react'
import type { ComponentType } from 'react'
import { Link, useParams } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Icon, type IconName } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { useMe } from '../../data/hooks'
import { useMediaQuery } from './hooks'
import { AboutSection } from './sections/About'
import { AccountSection } from './sections/Account'
import { AppearanceSection } from './sections/Appearance'
import { EmailSection } from './sections/Email'
import { NotificationsSection } from './sections/Notifications'
import { PostcardsSection } from './sections/Postcards'
import { PrivacySection } from './sections/Privacy'
import { ProfileSection } from './sections/Profile'
import './settings.css'

type Section = { id: string; label: string; icon: IconName; desc: string; Body: ComponentType }

const SECTIONS: Section[] = [
  { id: 'profile', label: 'Profile', icon: 'profile', desc: 'Your photo, name and username.', Body: ProfileSection },
  { id: 'notifications', label: 'Notifications', icon: 'bell', desc: 'Choose which alerts you get on your phone.', Body: NotificationsSection },
  { id: 'email', label: 'Email', icon: 'mail', desc: 'Choose which emails you get.', Body: EmailSection },
  { id: 'privacy', label: 'Privacy & safety', icon: 'lock', desc: 'Friend requests, locations and blocked people.', Body: PrivacySection },
  { id: 'appearance', label: 'Appearance', icon: 'sparkle', desc: 'How Modern looks on this device.', Body: AppearanceSection },
  { id: 'postcards', label: 'Postcards', icon: 'send', desc: 'Your mailing address and postcard credits.', Body: PostcardsSection },
  { id: 'account', label: 'Account', icon: 'gear', desc: 'Codes, subscription and signing out.', Body: AccountSection },
  { id: 'about', label: 'About', icon: 'note', desc: 'Version and policies.', Body: AboutSection },
]

const ease = [0.22, 1, 0.36, 1] as const

export function SettingsScreen() {
  const { section } = useParams()
  const narrow = useMediaQuery('(max-width: 899px)')
  const known = SECTIONS.find((s) => s.id === section) ?? null
  return narrow ? <Narrow active={known} /> : <Wide active={known ?? SECTIONS[0]} />
}

function Wide({ active }: { active: Section }) {
  const Body = active.Body
  return (
    <div className="page-wrap wide set-page">
      <PageHeader title="Settings" />
      <div className="set-layout">
        <nav className="set-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => {
            const on = s.id === active.id
            return (
              <Link
                key={s.id}
                to={`/settings/${s.id}`}
                className={`set-nav-item ${on ? 'on' : ''}`}
                aria-current={on ? 'page' : undefined}
              >
                {on && (
                  <motion.span
                    layoutId="set-nav-hl"
                    className="set-nav-hl"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <Icon name={s.icon} size={19} />
                <span>{s.label}</span>
              </Link>
            )
          })}
        </nav>
        <div className="set-content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease } }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.14 } }}
            >
              <header className="set-section-head">
                <h2 className="set-h2 display">{active.label}</h2>
                <p>{active.desc}</p>
              </header>
              <Body />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

function Narrow({ active }: { active: Section | null }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {active ? (
        <motion.div
          key={active.id}
          className="page-wrap set-page"
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.3, ease } }}
          exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
        >
          <PageHeader title={active.label} subtitle={active.desc} back="/settings" />
          <active.Body />
        </motion.div>
      ) : (
        <motion.div
          key="list"
          className="page-wrap set-page"
          initial={{ opacity: 0, x: -40 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.3, ease } }}
          exit={{ opacity: 0, x: -40, transition: { duration: 0.18 } }}
        >
          <PageHeader title="Settings" />
          <MeCard />
          <nav className="set-card set-mnav" aria-label="Settings sections">
            {SECTIONS.map((s) => (
              <Link key={s.id} to={`/settings/${s.id}`} className="set-row set-row-click">
                <span className="set-row-icon">
                  <Icon name={s.icon} size={20} />
                </span>
                <span className="set-row-text">
                  <b>{s.label}</b>
                </span>
                <Icon name="chevron-right" size={18} className="set-chev" />
              </Link>
            ))}
          </nav>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function MeCard() {
  const { data: me } = useMe()
  return (
    <Link to="/settings/profile" className="set-card set-me">
      <Avatar user={me} size={56} />
      <span className="set-row-text">
        <b>{me?.fullName || me?.username || 'Your profile'}</b>
        {me?.username && <small>@{me.username}</small>}
      </span>
      <Icon name="chevron-right" size={18} className="set-chev" />
    </Link>
  )
}
