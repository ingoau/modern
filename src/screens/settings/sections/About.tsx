import { Icon } from '../../../components/Icon'
import { Group, InfoRow } from '../controls'

const VERSION: string = import.meta.env.VITE_APP_VERSION ?? 'dev'

const LINKS = [
  { label: 'Privacy Policy', href: 'https://retro.app/privacy' },
  { label: 'Terms of Service', href: 'https://retro.app/terms' },
]

export function AboutSection() {
  return (
    <>
      <div className="set-about">
        <span className="set-about-name display">Modern</span>
        <span className="set-about-sub">An unofficial web client for Retro</span>
        <span className="set-about-version">Version {VERSION}</span>
      </div>

      <Group note="Modern isn’t affiliated with Retro. Retro’s policies apply to your account and data.">
        {LINKS.map((l) => (
          <a key={l.href} className="set-row set-row-click set-link" href={l.href} target="_blank" rel="noreferrer noopener">
            <span className="set-row-text">
              <b>{l.label}</b>
              <small>{l.href.replace('https://', '')}</small>
            </span>
            <Icon name="link" size={18} />
          </a>
        ))}
      </Group>

      <Group>
        <InfoRow icon="note" label="Version" sub={VERSION} />
      </Group>
    </>
  )
}
