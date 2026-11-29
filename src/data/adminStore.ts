import { materialsBucket, storageUrl, supabase } from '../lib/supabase'
import type { AnnouncementTone } from './announcementData'
import { notifyAnnouncementsChanged } from './announcementData'
import { fetchIsAdmin } from './authStore'
import type { MaterialKind } from './materialData'
import { fileName, localMaterialUrl } from './materialData'
import { fetchSeatCounts } from './personalStore'

/** Everything the admin view can write. Mirrors `supabase/schema.sql`. */
export type AdminEvent = {
  id: string
  slug: string
  name: string
  tagline: string
  city: string
  timezone: string
  startsOn: string
  endsOn: string
  isPublished: boolean
}

export type AdminRoom = { id: string; name: string; color: string; sortOrder: number }

export type AdminSessionType = { id: string; name: string; sortOrder: number }

export type AdminSession = {
  id: string
  title: string
  description: string
  speaker: string
  roomId: string
  typeId: string
  /** `datetime-local` value in the venue zone, e.g. "2025-05-14T09:00". */
  startsAt: string
  endsAt: string
  /** `null` = unlimited seats: no enrolment, the session is open to everyone. */
  capacity: number | null
  /** Seats taken right now, from `session_seat_counts()`. 0 when unknown. */
  enrolledCount: number
  isPublished: boolean
}

export type AdminMaterial = {
  id: string
  sessionId: string
  title: string
  description: string
  kind: MaterialKind
  storagePath: string
  previewPath: string
  externalUrl: string
  sizeLabel: string
  sortOrder: number
  isPublished: boolean
}

export type AdminAnnouncement = {
  id: string
  message: string
  tone: AnnouncementTone
  /** `datetime-local` value in the venue zone; empty means "no expiry". */
  expiresAt: string
  isPublished: boolean
  /** ISO instant, so the list can say "expired" without re-parsing the zone. */
  expiresAtIso: string | null
}

export type AdminData = {
  event: AdminEvent
  rooms: AdminRoom[]
  sessionTypes: AdminSessionType[]
  sessions: AdminSession[]
  materials: AdminMaterial[]
  announcements: AdminAnnouncement[]
  /**
   * Whether the signed-in account is listed in `public.admin_users`. The
   * database enforces this with RLS; the flag is only here to explain a 42501.
   */
  isAdmin: boolean
  /** False while the announcements table from `schema.sql` § 14 is missing. */
  announcementsReady: boolean
  /** A real failure (permissions, network) — never set for a missing table. */
  announcementsError: string | null
}

export type WriteResult = { error: string | null }

const client = () => {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

/** Turns a Postgres/Supabase error into something a person can act on. */
const describeError = (error: { message: string; code?: string; details?: string | null }) => {
  if (error.code === '23514') return 'The values break a database rule (a session must end after it starts).'
  if (error.code === '23505') return 'That name is already used in this event.'
  if (error.code === '42501') return 'Your account is not allowed to change this. Check the RLS policies.'
  if (error.code === '42P01' || error.code === 'PGRST205') {
    return 'This needs one more table in the database. Open the Announcement tab — there is a one-click fix.'
  }
  return error.details ? `${error.message} (${error.details})` : error.message
}

/**
 * `datetime-local` gives venue wall-clock text with no zone. Supabase needs an
 * instant, so the zone offset is applied here rather than left to the browser.
 */
const wallClockToIso = (value: string, timeZone: string) => {
  const [datePart, timePart = '00:00'] = value.split('T')
  const [year, month, day] = datePart.split('-').map(Number)
  const [hour, minute] = timePart.split(':').map(Number)
  if ([year, month, day, hour, minute].some((part) => Number.isNaN(part))) return null

  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute)
  const offsetAt = (instant: number) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(instant))
    const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0)
    return Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second')) - instant
  }

  const guess = asIfUtc - offsetAt(asIfUtc)
  return new Date(asIfUtc - offsetAt(guess)).toISOString()
}

/** The inverse, for filling the edit form. */
export const isoToWallClock = (iso: string, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso))
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '00'
  return `${read('year')}-${read('month')}-${read('day')}T${read('hour')}:${read('minute')}`
}

type EventRow = {
  id: string
  slug: string
  name: string
  tagline: string | null
  city: string
  timezone: string
  starts_on: string | null
  ends_on: string | null
  is_published: boolean
}

type RoomRow = { id: string; name: string; color: string; sort_order: number }
type SessionTypeRow = { id: string; name: string; sort_order: number }
type SessionRow = {
  id: string
  title: string
  description: string
  speaker: string | null
  room_id: string | null
  type_id: string | null
  starts_at: string
  ends_at: string
  capacity: number | null
  is_published: boolean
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
  sort_order: number
  is_published: boolean
}
type AnnouncementRow = {
  id: string
  message: string
  tone: string
  expires_at: string | null
  is_published: boolean
}

/** Reads the draft copy of one event, including everything the visitor cannot see. */
export const fetchAdminData = async (slug: string): Promise<{ data: AdminData | null; error: string | null }> => {
  if (!supabase) return { data: null, error: 'Supabase is not configured.' }

  const eventResult = await supabase
    .from('events')
    .select('id, slug, name, tagline, city, timezone, starts_on, ends_on, is_published')
    .eq('slug', slug)
    .maybeSingle()

  if (eventResult.error) return { data: null, error: describeError(eventResult.error) }
  const event = eventResult.data as EventRow | null
  if (!event) return { data: null, error: `No event with slug "${slug}". Run supabase/schema.sql to create it.` }

  const [rooms, types, sessions, materials, announcements, isAdmin] = await Promise.all([
    supabase.from('rooms').select('id, name, color, sort_order').eq('event_id', event.id).order('sort_order'),
    supabase.from('session_types').select('id, name, sort_order').eq('event_id', event.id).order('sort_order'),
    supabase
      .from('sessions')
      .select('id, title, description, speaker, room_id, type_id, starts_at, ends_at, capacity, is_published')
      .eq('event_id', event.id)
      .order('starts_at'),
    supabase
      .from('materials')
      .select('id, session_id, title, description, kind, storage_path, preview_path, external_url, size_label, sort_order, is_published')
      .eq('event_id', event.id)
      .order('sort_order'),
    supabase
      .from('announcements')
      .select('id, message, tone, expires_at, is_published')
      .eq('event_id', event.id)
      .order('created_at', { ascending: false }),
    fetchIsAdmin(),
  ])

  const failure = rooms.error ?? types.error ?? sessions.error ?? materials.error
  if (failure) return { data: null, error: describeError(failure) }

  /*
    An older deployment may not have run the announcements part of schema.sql
    yet. That must not lock the organiser out of the programme, so a missing
    table means "no announcements yet" — the Announcement tab then shows a
    one-time setup card instead of a raw database error.
  */
  const announcementsMissing =
    announcements.error?.code === '42P01' || announcements.error?.code === 'PGRST205'
  const announcementRows = announcements.error ? [] : ((announcements.data ?? []) as AnnouncementRow[])

  const sessionRows = (sessions.data ?? []) as SessionRow[]
  // Live occupancy for the list. Drafts are included, which is why the ids are
  // passed in: the aggregate only returns published sessions.
  const seats = await fetchSeatCounts(sessionRows.map((row) => row.id))

  return {
    data: {
      event: {
        id: event.id,
        slug: event.slug,
        name: event.name,
        tagline: event.tagline ?? '',
        city: event.city,
        timezone: event.timezone,
        startsOn: event.starts_on ?? '',
        endsOn: event.ends_on ?? '',
        isPublished: event.is_published,
      },
      rooms: ((rooms.data ?? []) as RoomRow[]).map((room) => ({
        id: room.id,
        name: room.name,
        color: room.color,
        sortOrder: room.sort_order,
      })),
      sessionTypes: ((types.data ?? []) as SessionTypeRow[]).map((type) => ({
        id: type.id,
        name: type.name,
        sortOrder: type.sort_order,
      })),
      sessions: sessionRows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        speaker: row.speaker ?? '',
        roomId: row.room_id ?? '',
        typeId: row.type_id ?? '',
        startsAt: isoToWallClock(row.starts_at, event.timezone),
        endsAt: isoToWallClock(row.ends_at, event.timezone),
        capacity: row.capacity ?? null,
        enrolledCount: seats[row.id]?.enrolledCount ?? 0,
        isPublished: row.is_published,
      })),
      materials: ((materials.data ?? []) as MaterialRow[]).map((row) => ({
        id: row.id,
        sessionId: row.session_id ?? '',
        title: row.title,
        description: row.description,
        kind: row.kind,
        storagePath: row.storage_path ?? '',
        previewPath: row.preview_path ?? '',
        externalUrl: row.external_url ?? '',
        sizeLabel: row.size_label ?? '',
        sortOrder: row.sort_order,
        isPublished: row.is_published,
      })),
      announcements: announcementRows.map((row) => ({
        id: row.id,
        message: row.message,
        tone: (row.tone === 'alert' ? 'alert' : 'info') as AnnouncementTone,
        expiresAt: row.expires_at ? isoToWallClock(row.expires_at, event.timezone) : '',
        isPublished: row.is_published,
        expiresAtIso: row.expires_at,
      })),
      announcementsReady: !announcementsMissing,
      announcementsError: announcements.error && !announcementsMissing ? describeError(announcements.error) : null,
      isAdmin,
    },
    error: null,
  }
}

export const saveEvent = async (event: AdminEvent, data: AdminData): Promise<WriteResult> => {
  try {
    const { error } = await client()
      .from('events')
      .update({
        name: event.name,
        tagline: event.tagline || null,
        city: event.city,
        timezone: event.timezone,
        starts_on: event.startsOn || null,
        ends_on: event.endsOn || null,
        is_published: event.isPublished,
      })
      .eq('id', event.id)
    if (error) return { error: describeError(error) }

    // Moving the event's zone would silently shift every session; re-anchor them
    // so the programme keeps the times the organiser typed.
    if (event.timezone !== data.event.timezone) {
      for (const session of data.sessions) {
        await client()
          .from('sessions')
          .update({
            starts_at: wallClockToIso(session.startsAt, event.timezone),
            ends_at: wallClockToIso(session.endsAt, event.timezone),
          })
          .eq('id', session.id)
      }
    }
    return { error: null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The event could not be saved.' }
  }
}

export const saveSession = async (
  session: AdminSession,
  eventId: string,
  timeZone: string,
): Promise<WriteResult> => {
  const startsAt = wallClockToIso(session.startsAt, timeZone)
  const endsAt = wallClockToIso(session.endsAt, timeZone)
  if (!startsAt || !endsAt) return { error: 'Start and end must both be dates and times.' }
  if (new Date(endsAt) <= new Date(startsAt)) return { error: 'The session must end after it starts.' }
  if (!session.title.trim()) return { error: 'A session needs a title.' }
  if (session.capacity !== null && (!Number.isInteger(session.capacity) || session.capacity < 1)) {
    return { error: 'Capacity must be a whole number of seats, or empty for unlimited.' }
  }

  const payload = {
    event_id: eventId,
    title: session.title.trim(),
    description: session.description,
    speaker: session.speaker.trim() || null,
    room_id: session.roomId || null,
    type_id: session.typeId || null,
    starts_at: startsAt,
    ends_at: endsAt,
    capacity: session.capacity,
    is_published: session.isPublished,
  }

  try {
    const query = session.id
      ? client().from('sessions').update(payload).eq('id', session.id)
      : client().from('sessions').insert(payload)
    const { error } = await query
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The session could not be saved.' }
  }
}

export const deleteSession = async (id: string): Promise<WriteResult> => {
  try {
    const { error } = await client().from('sessions').delete().eq('id', id)
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The session could not be deleted.' }
  }
}

/**
 * Uploads a file into the public `materials` bucket and returns its object path.
 * The path is namespaced by event so two events cannot collide.
 */
export const uploadMaterialFile = async (file: File, eventId: string): Promise<{ path: string | null; error: string | null }> => {
  try {
    const safeName = file.name.replace(/[^\w.\-]+/g, '-')
    const path = `${eventId}/${Date.now()}-${safeName}`
    const { error } = await client().storage.from(materialsBucket).upload(path, file, { upsert: false })
    return { path: error ? null : path, error: error ? describeError(error) : null }
  } catch (error) {
    return { path: null, error: error instanceof Error ? error.message : 'The file could not be uploaded.' }
  }
}

export const saveMaterial = async (
  material: AdminMaterial,
  eventId: string,
): Promise<WriteResult> => {
  if (!material.title.trim()) return { error: 'A material needs a title.' }
  if (!material.storagePath && !material.previewPath && !material.externalUrl) {
    return { error: 'A material needs a file, a preview or a link.' }
  }

  const payload = {
    event_id: eventId,
    session_id: material.sessionId || null,
    title: material.title.trim(),
    description: material.description,
    kind: material.kind,
    storage_path: material.storagePath || null,
    preview_path: material.previewPath || null,
    external_url: material.externalUrl || null,
    size_label: material.sizeLabel.trim() || null,
    sort_order: material.sortOrder,
    is_published: material.isPublished,
  }

  try {
    const query = material.id
      ? client().from('materials').update(payload).eq('id', material.id)
      : client().from('materials').insert(payload)
    const { error } = await query
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The material could not be saved.' }
  }
}

/**
 * Only real Storage objects can be removed. Seeded files are served from
 * `public/materials`, so they are referenced as `/materials/…` or a bare name and
 * must never be sent to Storage.
 */
const storageObjectPath = (path: string) => (path && path.includes('/') && !path.startsWith('/') ? path : null)

export const deleteMaterial = async (material: AdminMaterial): Promise<WriteResult> => {
  try {
    const { error } = await client().from('materials').delete().eq('id', material.id)
    if (error) return { error: describeError(error) }
    // Best effort: a leftover object is harmless, a failed delete is not.
    const objects = [storageObjectPath(material.storagePath), storageObjectPath(material.previewPath)].filter(
      (path): path is string => path !== null,
    )
    if (objects.length > 0) await client().storage.from(materialsBucket).remove(objects)
    return { error: null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The material could not be deleted.' }
  }
}

export const saveRoom = async (eventId: string, name: string, color: string): Promise<WriteResult> => {
  if (!name.trim()) return { error: 'A room needs a name.' }
  try {
    const { error } = await client()
      .from('rooms')
      .insert({ event_id: eventId, name: name.trim(), color, sort_order: Date.now() % 100000 })
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The room could not be added.' }
  }
}

export const saveSessionType = async (eventId: string, name: string): Promise<WriteResult> => {
  if (!name.trim()) return { error: 'A session type needs a name.' }
  try {
    const { error } = await client()
      .from('session_types')
      .insert({ event_id: eventId, name: name.trim(), sort_order: Date.now() % 100000 })
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The session type could not be added.' }
  }
}

export const deleteRoom = async (id: string): Promise<WriteResult> => {
  try {
    const { error } = await client().from('rooms').delete().eq('id', id)
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The room could not be deleted.' }
  }
}

export const deleteSessionType = async (id: string): Promise<WriteResult> => {
  try {
    const { error } = await client().from('session_types').delete().eq('id', id)
    return { error: error ? describeError(error) : null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The session type could not be deleted.' }
  }
}

/**
 * Creates or updates one organiser announcement. Every write pokes the live
 * notification so visitors who already have the page open see it right away.
 */
export const saveAnnouncement = async (
  announcement: AdminAnnouncement,
  eventId: string,
  timeZone: string,
): Promise<WriteResult> => {
  if (!announcement.message.trim()) return { error: 'An announcement needs a message.' }

  const expiresAt = announcement.expiresAt ? wallClockToIso(announcement.expiresAt, timeZone) : null
  if (announcement.expiresAt && !expiresAt) return { error: 'The expiry must be a date and a time.' }

  const payload = {
    event_id: eventId,
    message: announcement.message.trim(),
    tone: announcement.tone,
    expires_at: expiresAt,
    is_published: announcement.isPublished,
  }

  try {
    const query = announcement.id
      ? client().from('announcements').update(payload).eq('id', announcement.id)
      : client().from('announcements').insert(payload)
    const { error } = await query
    if (error) return { error: describeError(error) }
    notifyAnnouncementsChanged()
    return { error: null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The announcement could not be saved.' }
  }
}

export const deleteAnnouncement = async (id: string): Promise<WriteResult> => {
  try {
    const { error } = await client().from('announcements').delete().eq('id', id)
    if (error) return { error: describeError(error) }
    notifyAnnouncementsChanged()
    return { error: null }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The announcement could not be deleted.' }
  }
}

/**
 * URL for an admin preview. A bare file name means a seeded demo file in
 * `public/materials`; a path with a slash is a Storage object.
 */
export const previewUrlFor = (path: string) => localMaterialUrl(path) ?? storageUrl(path) ?? ''

export const materialFileName = (path: string) => fileName(path)
