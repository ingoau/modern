import { AnimatePresence, motion } from 'motion/react'
import { updatePrivateSettings } from '../../../data/api'
import type { PrivateSettings } from '../../../data/types'
import { Icon } from '../../../components/Icon'
import { Group, LoadError, Segmented, SkeletonRows, ToggleRow } from '../controls'
import { useNow, usePrivateFlags } from '../hooks'

const PAUSES = [
  { label: '1 hour', secs: 3600 },
  { label: '8 hours', secs: 8 * 3600 },
  { label: '24 hours', secs: 24 * 3600 },
  { label: '1 week', secs: 7 * 24 * 3600 },
]

type Freq = NonNullable<PrivateSettings['reminderFrequency']>
const FREQS: { value: Freq; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'never', label: 'Never' },
]

function formatUntil(ms: number) {
  const d = new Date(ms)
  const sameDay = d.toDateString() === new Date().toDateString()
  return d.toLocaleString(undefined, sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

export function NotificationsSection() {
  const { s, loading, error, flag, run, pick } = usePrivateFlags()
  const now = useNow(15_000)

  if (loading) return <SkeletonRows n={6} />

  const until = pick('pause', s.timeToMutePushNotifsTill ?? 0)
  const paused = until * 1000 > now
  const setPause = (secs: number) => {
    const next = secs ? Math.floor(Date.now() / 1000) + secs : 0
    void run('pause', next, () => updatePrivateSettings({ timeToMutePushNotifsTill: next }))
  }
  const freq = pick<Freq>('freq', s.reminderFrequency ?? 'weekly')
  const push = (key: Parameters<typeof flag>[0]) => flag(key, { invert: true })

  return (
    <>
      <LoadError error={error} />
      <div className="set-callout">
        <Icon name="bell" size={20} />
        <p>
          Only Retro’s mobile apps receive push notifications. These settings apply to all devices where you’re signed in.
        </p>
      </div>

      <Group title="Pause all">
        <div className={`set-pause ${paused ? 'is-paused' : ''}`}>
          <AnimatePresence mode="wait" initial={false}>
            {paused ? (
              <motion.div
                key="paused"
                className="set-pause-inner"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
              >
                <span className="set-pause-icon">
                  <Icon name="pause" size={18} stroke={2.2} />
                </span>
                <span className="set-row-text">
                  <b>Paused until {formatUntil(until * 1000)}</b>
                  <small>You won't get push notifications until then.</small>
                </span>
                <button className="pill sm solid" onClick={() => setPause(0)}>
                  Resume
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="off"
                className="set-pause-inner"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
              >
                <span className="set-row-text">
                  <b>Pause all notifications</b>
                  <small>Choose how long to pause alerts.</small>
                </span>
                <div className="chips">
                  {PAUSES.map((p) => (
                    <button key={p.secs} className="chip" onClick={() => setPause(p.secs)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Group>

      <Group title="Posts & likes">
        <ToggleRow label="New posts from friends" {...push('pushDisabledForPosts')} />
        <ToggleRow label="Likes on your photos" {...push('pushDisabledForLikes')} />
        <ToggleRow label="Reposts of your photos" {...push('pushDisabledForRepostedMedia')} />
      </Group>

      <Group title="Comments">
        <ToggleRow label="Comments on your photos" {...push('pushDisabledForComments')} />
        <ToggleRow label="Likes on your comments" {...push('pushDisabledForCommentLikes')} />
        <ToggleRow label="Replies to your comments" {...push('pushDisabledForCommentReplies')} />
        <ToggleRow label="Mentions" {...push('pushDisabledForMentions')} />
      </Group>

      <Group title="Friends">
        <ToggleRow label="Friend requests" {...push('pushDisabledForFriendRequests')} />
        <ToggleRow label="Contacts who join" {...push('pushDisabledForContactJoined')} />
        <ToggleRow label="Keys" sub="When a friend gives you a key" {...push('pushDisabledForKeys')} />
      </Group>

      <Group title="Messages">
        <ToggleRow label="New messages" {...push('pushDisabledForMessageThreadMessage')} />
      </Group>

      <Group title="Reminders">
        <ToggleRow label="End-of-week reminder" sub="Get a reminder before the week ends" {...push('pushDisabledForEndOfWeekReminder')} />
        <ToggleRow
          label="On this week reminders"
          sub="Reminders about photos from this week in past years"
          {...flag('onThisWeekRemindersDisabled', { invert: true })}
        />
        <ToggleRow label="On this week" sub="Show memories from this week in past years" {...flag('onThisWeekMuted', { invert: true })} />
        <div className="set-row set-row-stack">
          <span className="set-row-text">
            <b>Reminder frequency</b>
            <small>How often we remind you to post</small>
          </span>
          <Segmented
            label="Reminder frequency"
            value={freq}
            options={FREQS}
            onChange={(v) => void run('freq', v, () => updatePrivateSettings({ reminderFrequency: v }))}
          />
        </div>
      </Group>
    </>
  )
}
