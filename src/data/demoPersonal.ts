/**
 * The demo dataset has no database behind it, so a visitor's own schedule and
 * seat reservations are kept in `localStorage`. That keeps the offline fallback
 * honest: pressing "add to my schedule" still works, and it survives a reload.
 */

export type DemoPersonal = {
  /** Sessions in the personal schedule. */
  schedule: string[]
  /** Sessions with a reserved seat (only sessions that have a capacity). */
  enrollments: string[]
}

const storageKey = 'eventGuide.demoPersonal.v1'

/**
 * Seats already taken by the imaginary crowd, so the demo shows a realistic
 * "23 / 24" instead of an empty session. Mirrors nothing in the database —
 * it exists only to make the local fallback feel like the real thing.
 */
export const demoSeatBase: Record<string, number> = {
  'demo-s2': 37,
  'demo-s6': 23,
  'demo-s9': 12,
}

export const emptyDemoPersonal = (): DemoPersonal => ({ schedule: [], enrollments: [] })

export const readDemoPersonal = (): DemoPersonal => {
  if (typeof window === 'undefined') return emptyDemoPersonal()
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return emptyDemoPersonal()
    const parsed = JSON.parse(raw) as Partial<DemoPersonal> | null
    return {
      schedule: Array.isArray(parsed?.schedule) ? parsed!.schedule.filter((id) => typeof id === 'string') : [],
      enrollments: Array.isArray(parsed?.enrollments) ? parsed!.enrollments.filter((id) => typeof id === 'string') : [],
    }
  } catch {
    // A corrupt or blocked storage must never break the guide.
    return emptyDemoPersonal()
  }
}

export const writeDemoPersonal = (state: DemoPersonal) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state))
  } catch {
    // Private mode with storage disabled: the change stays in memory only.
  }
}
