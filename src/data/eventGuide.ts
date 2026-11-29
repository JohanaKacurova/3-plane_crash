import type { Material } from './materialData'

/** One slot on the agenda, already resolved for display. */
export type SessionItem = {
  id: string
  title: string
  description: string
  speaker?: string
  /** Short type name shown in the pill, e.g. "Main stage". */
  type: string
  room: string
  roomColor: string
  startsAt: Date
  endsAt: Date
  /**
   * Seats available. `null` means unlimited: the session needs no enrolment,
   * so it can simply be dropped into the personal schedule.
   */
  capacity: number | null
  /** How many seats are taken right now. 0 for unlimited sessions. */
  enrolledCount: number
  /** True when the signed-in visitor holds a seat. */
  isEnrolled: boolean
  /** True when the session sits in the signed-in visitor's personal schedule. */
  isInPersonalSchedule: boolean
}

export type EventVenue = {
  city: string
  /** IANA zone the programme is authored in, e.g. "Europe/Bratislava". */
  timeZone: string
  /** Calendar day the programme starts on, already in the venue zone. */
  startsOn: Date | null
}

export type EventInfo = {
  /** Database slug, or `demo` when the built-in dataset is in use. */
  slug: string
  /** Database id. Empty for the demo dataset, which writes nothing to SQL. */
  id: string
  name: string
  tagline: string
}

export type EventGuide = {
  event: EventInfo
  venue: EventVenue
  /** Sorted by start, then by title so parallel slots stay stable. */
  sessions: SessionItem[]
  materials: Material[]
  /** Room name → accent colour. */
  roomColors: Record<string, string>
  /** Where the data came from, so the UI can be honest about it. */
  source: 'supabase' | 'demo'
  /** Why the demo dataset is in use, when it is. */
  reason?: 'not-configured' | 'empty' | 'error'
  error?: string
}
