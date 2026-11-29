import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { announcementShowMs } from '../data/announcementData'
import { useLiveAnnouncement } from '../hooks/useAnnouncement'

/**
 * The organiser's notice, shown on top of whatever page the visitor is reading.
 * It closes itself after ten seconds, and the ✕ lets a fast reader get rid of it
 * immediately. Only a notice explicitly closed with ✕ stays hidden after a
 * reload during this browser tab session.
 */
const dismissedKey = 'dismissed-announcements'

const readDismissed = (): string[] => {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(dismissedKey) ?? '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function AnnouncementToast() {
  const announcement = useLiveAnnouncement()
  const [dismissed, setDismissed] = useState<string[]>(readDismissed)
  const visible = announcement && !dismissed.includes(announcement.id)

  useEffect(() => {
    if (!announcement || !visible) return
    const timer = window.setTimeout(() => {
      setDismissed((current) => (current.includes(announcement.id) ? current : [...current, announcement.id]))
    }, announcementShowMs)
    return () => window.clearTimeout(timer)
  }, [announcement, visible])

  if (!announcement || !visible) return null

  const close = () => {
    try {
      window.sessionStorage.setItem(dismissedKey, JSON.stringify([...new Set([...readDismissed(), announcement.id])]))
    } catch {
      // The notice still closes if storage is unavailable.
    }
    setDismissed((current) => (current.includes(announcement.id) ? current : [...current, announcement.id]))
  }

  return (
    <div className={`announcement-toast ${announcement.tone}`} role="status" aria-live="polite" key={announcement.id}>
      <span className="announcement-icon">
        <Icon name="bell" />
      </span>
      <p className="announcement-message">{announcement.message}</p>
      <button
        className="announcement-close"
        aria-label="Close the announcement"
        onClick={close}
      >
        <Icon name="close" />
      </button>
      <span className="announcement-timer" aria-hidden="true" style={{ animationDuration: `${announcementShowMs}ms` }} />
    </div>
  )
}
