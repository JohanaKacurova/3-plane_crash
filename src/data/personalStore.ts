import type { SessionItem } from './eventGuide'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { readUser } from './authStore'
import { demoSeatBase, readDemoPersonal, writeDemoPersonal, type DemoPersonal } from './demoPersonal'

/** A pooled seat count for one session. Aggregate only — no visitor rows. */
export type SeatCount = { sessionId: string; capacity: number | null; enrolledCount: number }

/**
 * The visitor's own data: a personal schedule, and a reserved seat in every
 * session that has a capacity. Both live behind `user_id = auth.uid()` RLS, so
 * one visitor can never read another visitor's rows.
 *
 * The two tables are deliberately separate: a session without a capacity only
 * ever writes `user_schedule_items`, and a session with a seat always writes
 * both — which is why the helpers below exist instead of two loose insert calls.
 */

export type PersonalState = {
  /** Session ids in the personal schedule. */
  schedule: string[]
  /** Session ids with a reserved seat. */
  enrollments: string[]
}

export type PersonalResult = { error: string | null }

const signedOutError = 'Sign in to keep a personal schedule.'

/**
 * No client, no `.env`, or no event row — the built-in demo programme, whose
 * session ids exist nowhere in a database. All three fall back to
 * `localStorage`, so "add to my schedule" still does something visible instead
 * of failing on a foreign-key error for a session that was never real.
 */
const localMode = (eventId?: string) => !supabaseConfigured || !supabase || !eventId

const describeError = (error: { message: string; code?: string }) => {
  if (error.code === '23514') return error.message || 'This session is full.'
  if (error.code === '23503') return 'That session no longer exists.'
  if (error.code === '42501') return 'Your account cannot do that. Sign in again.'
  if (error.code === '42P01' || error.code === 'PGRST205') {
    return 'Personal schedules need the newest supabase/schema.sql. Run it and reload.'
  }
  return error.message
}

const emptyState = (): PersonalState => ({ schedule: [], enrollments: [] })

const readLocal = (): PersonalState => {
  const state = readDemoPersonal()
  return { schedule: state.schedule, enrollments: state.enrollments }
}

/** Applies a change to the offline copy and returns it, so callers stay simple. */
const writeLocal = (mutate: (state: DemoPersonal) => void): PersonalResult => {
  const current = readDemoPersonal()
  const next: DemoPersonal = {
    schedule: [...current.schedule],
    enrollments: [...current.enrollments],
  }
  mutate(next)
  writeDemoPersonal(next)
  return { error: null }
}

const collect = (rows: unknown) => {
  if (!Array.isArray(rows)) return []
  return rows.map((row) => (row as { session_id: string }).session_id).filter((id) => typeof id === 'string')
}

/**
 * Live seat counts for the sessions listed in `ids`.
 *
 * `session_seat_counts()` is a sealed aggregate: it returns a number per
 * session and never an enrolment row. It answers with published sessions for
 * everyone and with drafts too for an organiser, which is exactly what the
 * admin list needs. Asking for a session the caller may not see simply yields
 * no row, so an id filter keeps the result honest.
 */
export const fetchSeatCounts = async (ids: string[]): Promise<Record<string, SeatCount>> => {
  if (ids.length === 0) return {}
  // Note the deliberate difference from `localMode(eventId)`: a seat count by
  // id needs no event, so only a missing project makes it a demo number.
  if (!supabaseConfigured || !supabase) {
    const personal = readDemoPersonal()
    const counts: Record<string, SeatCount> = {}
    for (const id of ids) {
      const base = demoSeatBase[id] ?? 0
      counts[id] = {
        sessionId: id,
        capacity: null,
        enrolledCount: base + (personal.enrollments.includes(id) ? 1 : 0),
      }
    }
    return counts
  }

  try {
    const { data, error } = await supabase.rpc('session_seat_counts')
    if (error || !data) return {}
    const counts: Record<string, SeatCount> = {}
    for (const row of data as { session_id: string; capacity: number | null; enrolled_count: number }[]) {
      if (!ids.includes(row.session_id)) continue
      counts[row.session_id] = {
        sessionId: row.session_id,
        capacity: row.capacity ?? null,
        enrolledCount: row.enrolled_count ?? 0,
      }
    }
    return counts
  } catch {
    return {}
  }
}

/**
 * What the signed-in visitor already saved. A signed-out visitor, a missing
 * table or a network blip all read as "nothing saved yet" — the programme must
 * still render.
 */
export const fetchPersonalState = async (eventId?: string): Promise<PersonalState> => {
  if (localMode(eventId)) return readLocal()
  if (!supabase) return emptyState()

  const user = await readUser()
  if (!user) return emptyState()

  const [schedule, enrollments] = await Promise.all([
    supabase.from('user_schedule_items').select('session_id').eq('user_id', user.id),
    supabase.from('session_enrollments').select('session_id').eq('user_id', user.id),
  ])

  return {
    schedule: schedule.error ? [] : collect(schedule.data),
    enrollments: enrollments.error ? [] : collect(enrollments.data),
  }
}

/**
 * Sessions without a capacity only need the personal schedule. The toggle is
 * a delete-then-insert: the delete tells us whether the row existed, and the
 * unique constraint keeps a double tap harmless.
 */
export const togglePersonalSchedule = async (session: SessionItem, eventId: string): Promise<PersonalResult> => {
  if (localMode(eventId)) {
    return writeLocal((state) => {
      state.schedule = state.schedule.includes(session.id)
        ? state.schedule.filter((id) => id !== session.id)
        : [...state.schedule, session.id]
    })
  }
  if (!supabase) return { error: signedOutError }

  const user = await readUser()
  if (!user) return { error: signedOutError }

  const removed = await supabase
    .from('user_schedule_items')
    .delete()
    .eq('user_id', user.id)
    .eq('session_id', session.id)
    .select('session_id')

  if (removed.error) return { error: describeError(removed.error) }
  if (collect(removed.data).length > 0) return { error: null }

  const added = await supabase
    .from('user_schedule_items')
    .insert({ user_id: user.id, event_id: eventId, session_id: session.id })
    .select('session_id')

  if (added.error && added.error.code !== '23505') return { error: describeError(added.error) }
  return { error: null }
}

/**
 * The one shared step for a session with seats: reserve a seat *and* put the
 * session in the personal schedule. If the second write fails the seat is
 * released again, so the two tables can never disagree.
 *
 * The capacity itself is enforced in the database (trigger + row lock), which
 * is the only place that can survive two visitors tapping at the same moment.
 */
export const enrollAndAddToSchedule = async (session: SessionItem, eventId: string): Promise<PersonalResult> => {
  if (localMode(eventId)) {
    if (session.capacity !== null && session.enrolledCount >= session.capacity) {
      return { error: 'This session is full.' }
    }
    return writeLocal((state) => {
      if (!state.enrollments.includes(session.id)) state.enrollments.push(session.id)
      if (!state.schedule.includes(session.id)) state.schedule.push(session.id)
    })
  }
  if (!supabase) return { error: signedOutError }

  const user = await readUser()
  if (!user) return { error: signedOutError }

  const enrollment = await supabase
    .from('session_enrollments')
    .insert({ user_id: user.id, session_id: session.id })
    .select('id')

  const alreadyEnrolled = enrollment.error?.code === '23505'
  if (enrollment.error && !alreadyEnrolled) return { error: describeError(enrollment.error) }

  const schedule = await supabase
    .from('user_schedule_items')
    .insert({ user_id: user.id, event_id: eventId, session_id: session.id })
    .select('session_id')

  if (schedule.error && schedule.error.code !== '23505') {
    // Roll back only a seat this call created; an existing seat stays untouched.
    if (!alreadyEnrolled) {
      await supabase.from('session_enrollments').delete().eq('user_id', user.id).eq('session_id', session.id)
    }
    return { error: describeError(schedule.error) }
  }

  return { error: null }
}

/**
 * Cancels the reservation *and* removes the session from the personal
 * schedule. Used both for "leave this session" and for deleting a session with
 * a capacity from the personal schedule, so a seat is never held in secret.
 */
export const unenrollAndRemoveFromSchedule = async (session: SessionItem, eventId: string): Promise<PersonalResult> => {
  if (localMode(eventId)) {
    return writeLocal((state) => {
      state.enrollments = state.enrollments.filter((id) => id !== session.id)
      state.schedule = state.schedule.filter((id) => id !== session.id)
    })
  }
  if (!supabase) return { error: signedOutError }

  const user = await readUser()
  if (!user) return { error: signedOutError }

  const schedule = await supabase
    .from('user_schedule_items')
    .delete()
    .eq('user_id', user.id)
    .eq('session_id', session.id)
    .select('session_id')

  if (schedule.error) return { error: describeError(schedule.error) }

  const enrollment = await supabase
    .from('session_enrollments')
    .delete()
    .eq('user_id', user.id)
    .eq('session_id', session.id)
    .select('session_id')

  if (enrollment.error) {
    // The seat could not be released, so the schedule entry goes back: an
    // enrolled session always stays in the personal schedule.
    await supabase
      .from('user_schedule_items')
      .insert({ user_id: user.id, event_id: eventId, session_id: session.id })
      .select('session_id')
    return { error: describeError(enrollment.error) }
  }

  return { error: null }
}
