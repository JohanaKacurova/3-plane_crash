import { useEffect, useState } from 'react'
import type { Announcement } from '../data/announcementData'
import { announcementPollMs, onAnnouncementsChanged } from '../data/announcementData'
import { fetchLiveAnnouncement } from '../data/eventStore'

/**
 * Keeps the newest live announcement in sync while a visitor has the page open.
 * A poll (plus a nudge from the organiser view, and a re-read when the tab comes
 * back) means a notice about a moved lecture lands without a reload.
 */
export function useLiveAnnouncement() {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null)

  useEffect(() => {
    let active = true

    const read = async () => {
      const next = await fetchLiveAnnouncement()
      if (!active) return
      // Keep the same object when nothing changed: the toast restarts its
      // countdown whenever it gets a new one, and a poll must not extend it.
      setAnnouncement((current) => {
        if (current === next) return current
        if (!current || !next) return next
        const same =
          current.id === next.id &&
          current.message === next.message &&
          current.tone === next.tone &&
          current.expiresAt === next.expiresAt
        return same ? current : next
      })
    }

    void read()
    const timer = window.setInterval(() => void read(), announcementPollMs)
    const stopListening = onAnnouncementsChanged(() => void read())
    const onVisible = () => {
      if (document.visibilityState === 'visible') void read()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    return () => {
      active = false
      window.clearInterval(timer)
      stopListening()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  return announcement
}
