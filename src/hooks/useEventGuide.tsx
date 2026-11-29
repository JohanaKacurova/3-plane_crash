import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { fetchEventGuide } from '../data/eventStore'
import { demoGuide } from '../data/demoGuide'
import type { EventGuide } from '../data/eventGuide'
import { useHashRoute } from './useHashRoute'

type GuideState = {
  guide: EventGuide
  loading: boolean
  /** Re-reads Supabase. The admin view calls this after a successful save. */
  refresh: () => Promise<void>
}

const GuideContext = createContext<GuideState | null>(null)

/**
 * One shared read for the whole app: the visitor view and the admin view consume
 * the same guide, so there is a single place that knows where data comes from.
 */
export function GuideProvider({ children }: { children: ReactElement | ReactElement[] }) {
  const [guide, setGuide] = useState<EventGuide>(() => demoGuide())
  const [loading, setLoading] = useState(true)
  const route = useHashRoute()
  const lastRoute = useRef(route)
  /*
    Two refreshes can overlap — the one on mount, which runs before the stored
    session is known, and the one after sign-in. Only the newest answer may win,
    otherwise a slow, signed-out read could overwrite the personal schedule that
    the fast one already delivered.
  */
  const sequence = useRef(0)

  const refresh = useCallback(async () => {
    const call = ++sequence.current
    setLoading(true)
    const result = await fetchEventGuide()
    if (call !== sequence.current) return
    setGuide(result.guide)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  /*
    The organizer edits through a separate admin read. Re-reading on every route
    change means a save made in #/admin is already in the guide by the time the
    visitor pages render, even if a caller forgot to refresh after the write.
  */
  useEffect(() => {
    if (lastRoute.current === route) return
    lastRoute.current = route
    void refresh()
  }, [route, refresh])

  const value = useMemo(() => ({ guide, loading, refresh }), [guide, loading, refresh])

  return <GuideContext.Provider value={value}>{children}</GuideContext.Provider>
}

export function useEventGuide() {
  const context = useContext(GuideContext)
  if (!context) throw new Error('useEventGuide must be used inside <GuideProvider>')
  return context
}

/** The true bounds of the programme, derived from whatever sessions exist. */
export const scheduleBounds = (guide: EventGuide) => {
  if (guide.sessions.length === 0) return { start: null, end: null }
  const last = guide.sessions.reduce((latest, session) => (session.endsAt > latest.endsAt ? session : latest), guide.sessions[0])
  return { start: guide.sessions[0].startsAt, end: last.endsAt }
}
