import { eventSlug, storageUrl, supabase, supabaseConfigured } from '../lib/supabase'
import type { Announcement, AnnouncementTone } from './announcementData'
import { isAnnouncementLive } from './announcementData'
import { demoGuide } from './demoGuide'
import type { EventGuide, SessionItem } from './eventGuide'
import type { Material, MaterialKind } from './materialData'
import { fileName, localMaterialUrl } from './materialData'
import { fetchPersonalState, fetchSeatCounts } from './personalStore'

type EventRow = {
  id: string
  slug: string
  name: string
  tagline: string | null
  city: string
  timezone: string
  starts_on: string | null
}

type RoomRow = { id: string; name: string; color: string }

type SessionRow = {
  id: string
  title: string
  description: string
  speaker: string | null
  starts_at: string
  ends_at: string
  room_id: string | null
  capacity: number | null
  session_types: { name: string } | null
}

type MaterialRow = {
  id: string
  session_id: string | null
  title: string
  description: string
  kind: MaterialKind
  storage_path: string | null
  preview_path: string | null
  external_url: string | null
  size_label: string | null
}

type AnnouncementRow = {
  id: string
  message: string
  tone: string
  expires_at: string | null
}

export type GuideResult =
  | { ok: true; guide: EventGuide }
  | { ok: false; guide: EventGuide }

/** Postgres reports a missing table as 42P01; anything like that means "not set up yet". */
const isSetupProblem = (code?: string) => code === '42P01' || code === 'PGRST205' || code === 'PGRST116'

const emptyGuide = (reason: 'not-configured' | 'empty' | 'error', error?: string): EventGuide => ({
  ...demoGuide(),
  source: 'demo',
  reason,
  error,
})

/** Supabase returns `text` for `date`; parse it as the calendar day it already is. */
const parseCalendarDay = (value: string | null) => (value ? new Date(`${value}T00:00:00Z`) : null)

/**
 * A seeded row stores only a bare file name; the file ships in `public/materials`.
 * Uploaded rows store `eventId/name` and resolve through Storage.
 */
const materialUrl = (path: string | null) => localMaterialUrl(path) ?? storageUrl(path) ?? undefined

const mapMaterial = (row: MaterialRow): Material => {
  const file = fileName(row.storage_path ?? undefined)
  return {
    id: row.id,
    lectureId: row.session_id ?? '',
    title: row.title,
    description: row.description,
    kind: row.kind,
    fileUrl: materialUrl(row.storage_path),
    file: file || undefined,
    url: row.external_url ?? undefined,
    size: row.size_label ?? undefined,
  }
}

/**
 * Reads one event and everything hanging off it. Four round trips, not one per
 * session, and every failure path returns the demo guide rather than throwing —
 * a visitor must never see a blank schedule because the network blipped.
 */
export const fetchEventGuide = async (): Promise<GuideResult> => {
  if (!supabaseConfigured || !supabase) return { ok: false, guide: emptyGuide('not-configured') }

  try {
    const eventQuery = await supabase
      .from('events')
      .select('id, slug, name, tagline, city, timezone, starts_on')
      .eq('slug', eventSlug)
      .maybeSingle()

    if (eventQuery.error) {
      const reason = isSetupProblem(eventQuery.error.code) ? 'not-configured' : 'error'
      return { ok: false, guide: emptyGuide(reason, eventQuery.error.message) }
    }

    const event = eventQuery.data as EventRow | null
    if (!event) return { ok: false, guide: emptyGuide('empty', `No event with slug "${eventSlug}".`) }

    const [roomsResult, sessionsResult, materialsResult, personal] = await Promise.all([
      supabase.from('rooms').select('id, name, color').eq('event_id', event.id).order('sort_order'),
      supabase
        .from('sessions')
        .select('id, title, description, speaker, starts_at, ends_at, room_id, capacity, session_types ( name )')
        .eq('event_id', event.id)
        .order('starts_at'),
      supabase
        .from('materials')
        .select('id, session_id, title, description, kind, storage_path, preview_path, external_url, size_label')
        .eq('event_id', event.id)
        .order('sort_order'),
      fetchPersonalState(event.id),
    ])

    const failure = roomsResult.error ?? sessionsResult.error ?? materialsResult.error
    if (failure) return { ok: false, guide: emptyGuide('error', failure.message) }

    const rooms = (roomsResult.data ?? []) as RoomRow[]
    const roomById = new Map(rooms.map((room) => [room.id, room]))
    const roomColors = Object.fromEntries(rooms.map((room) => [room.name, room.color]))

    const sessionRows = (sessionsResult.data ?? []) as unknown as SessionRow[]
    // One sealed aggregate call for every seat number, right after the ids are known.
    const seats = await fetchSeatCounts(sessionRows.map((row) => row.id))

    const sessions: SessionItem[] = sessionRows
      .map((row) => {
        const room = row.room_id ? roomById.get(row.room_id) : undefined
        const seat = seats[row.id]
        return {
          id: row.id,
          title: row.title,
          description: row.description,
          speaker: row.speaker ?? undefined,
          type: row.session_types?.name ?? 'Session',
          room: room?.name ?? 'To be announced',
          roomColor: room?.color ?? '#6c63ff',
          startsAt: new Date(row.starts_at),
          endsAt: new Date(row.ends_at),
          capacity: row.capacity ?? seat?.capacity ?? null,
          enrolledCount: seat?.enrolledCount ?? 0,
          isEnrolled: personal.enrollments.includes(row.id),
          isInPersonalSchedule: personal.schedule.includes(row.id),
        }
      })
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.title.localeCompare(b.title))

    const materials = ((materialsResult.data ?? []) as MaterialRow[]).map(mapMaterial)

    if (sessions.length === 0) return { ok: false, guide: emptyGuide('empty', 'The event has no published sessions.') }

    return {
      ok: true,
      guide: {
        event: { id: event.id, slug: event.slug, name: event.name, tagline: event.tagline ?? '', },
        venue: { city: event.city, timeZone: event.timezone, startsOn: parseCalendarDay(event.starts_on) },
        sessions,
        materials,
        roomColors,
        source: 'supabase',
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The event could not be loaded.'
    return { ok: false, guide: emptyGuide('error', message) }
  }
}

/**
 * The one live announcement, if any. Deliberately a separate read: the
 * notification re-checks it every few seconds, and a missing table (an older
 * deployment) must simply mean "no announcements", never a broken page.
 */
export const fetchLiveAnnouncement = async (): Promise<Announcement | null> => {
  if (!supabaseConfigured || !supabase) return null

  try {
    const eventQuery = await supabase.from('events').select('id').eq('slug', eventSlug).maybeSingle()
    if (eventQuery.error || !eventQuery.data) return null

    const result = await supabase
      .from('announcements')
      .select('id, message, tone, expires_at')
      .eq('event_id', (eventQuery.data as { id: string }).id)
      .eq('is_published', true)
      .order('created_at', { ascending: false })
      .limit(5)

    if (result.error || !result.data) return null

    const now = new Date()
    const live = ((result.data ?? []) as AnnouncementRow[])
      .map((row) => ({
        id: row.id,
        message: row.message,
        tone: (row.tone === 'alert' ? 'alert' : 'info') as AnnouncementTone,
        expiresAt: row.expires_at,
      }))
      .filter((announcement) => isAnnouncementLive(announcement, now))

    return live[0] ?? null
  } catch {
    return null
  }
}
