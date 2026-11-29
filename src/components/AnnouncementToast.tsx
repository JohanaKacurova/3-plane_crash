import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { announcementShowMs } from '../data/announcementData'
import { useLiveAnnouncement } from '../hooks/useAnnouncement'

/**
 * The organiser's notice, shown on top of whatever page the visitor is reading.
 * It closes itself after ten seconds, and the ✕ lets a fast reader get rid of it
 * immediately. A dismissed notice stays away until the page is reloaded, so the
 * poll that keeps it up to date cannot make it pop back up.
 */
export function AnnouncementToast() {
  const announcement = useLiveAnnouncement()
  const [dismissed, setDismissed] = useState<string[]>([])
  const visible = announcement && !dismissed.includes(announcement.id)

  useEffect(() => {
    if (!announcement || !visible) return
    const timer = window.setTimeout(() => {
      setDismissed((current) => (current.includes(announcement.id) ? current : [...current, announcement.id]))
    }, announcementShowMs)
    return () => window.clearTimeout(timer)
  }, [announcement, visible])

  if (!announcement || !visible) return null

  return (
    <div className={`announcement-toast ${announcement.tone}`} role="status" aria-live="polite" key={announcement.id}>
      <span className="announcement-icon">
        <Icon name="bell" />
      </span>
      <p className="announcement-message">{announcement.message}</p>
      <button
        className="announcement-close"
        aria-label="Close the announcement"
        onClick={() => setDismissed((current) => [...current, announcement.id])}
      >
        <Icon name="close" />
      </button>
      <span className="announcement-timer" aria-hidden="true" style={{ animationDuration: `${announcementShowMs}ms` }} />
    </div>
  )
}
