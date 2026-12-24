import { Group, LoadError, SkeletonRows, ToggleRow } from '../controls'
import { usePrivateFlags, type EmailKey } from '../hooks'

const EMAILS: { key: EmailKey; label: string }[] = [
  { key: 'taggedInPhoto', label: 'Someone tags you in a photo' },
  { key: 'mentionedInComment', label: 'Someone mentions you in a comment' },
  { key: 'commentedOnPost', label: 'Someone comments on your post' },
  { key: 'newDm', label: 'New direct message' },
  { key: 'friendRequest', label: 'New friend request' },
  { key: 'friendAccepted', label: 'Friend request accepted' },
  { key: 'addedToJournal', label: 'Added to an album' },
]

export function EmailSection() {
  const { loading, error, flag, emailFlag } = usePrivateFlags()
  if (loading) return <SkeletonRows n={8} />
  return (
    <>
      <LoadError error={error} />
      <Group title="Email me when">
        {EMAILS.map((e) => (
          <ToggleRow key={e.key} label={e.label} {...emailFlag(e.key)} />
        ))}
      </Group>
      <Group title="Summaries">
        <ToggleRow
          label="Missed activity & weekly summary"
          sub="A summary of your friends’ posts"
          {...flag('reengagementEmailsEnabled', { fallback: true })}
        />
      </Group>
    </>
  )
}
