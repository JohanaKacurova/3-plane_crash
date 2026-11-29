import type { SessionItem } from '../data/eventGuide'
import { Icon } from './Icon'
import { useAuth } from '../hooks/useAuth'
import { usePersonalActions } from '../hooks/usePersonalActions'

/**
 * One control, one rule, shared by the cards and by the session modal:
 *
 *  - no capacity -> the session only ever lives in the personal schedule;
 *  - capacity    -> a seat and the schedule entry are written together, and
 *                   leaving releases the seat *and* drops the entry.
 *
 * A signed-out visitor sees the same buttons: the provider opens the sign-in
 * modal and resumes the tap afterwards.
 */
export function SessionAction({ session, variant = 'card', showMeter = true }: { session: SessionItem; variant?: 'card' | 'full'; showMeter?: boolean }) {
  const { user } = useAuth()
  const { busyId, needsAccount, toggle, enroll, leave } = usePersonalActions()
  const busy = busyId === session.id
  const limited = session.capacity !== null
  const seatsLeft = limited ? Math.max((session.capacity ?? 0) - session.enrolledCount, 0) : 0
  const full = limited && seatsLeft <= 0 && !session.isEnrolled
  const saved = limited ? session.isEnrolled : session.isInPersonalSchedule
  // Without a Supabase project the action writes to the offline copy, so there
  // is no account to ask for and the button says what it really does.
  const signedIn = Boolean(user) || !needsAccount

  const label = limited
    ? session.isEnrolled
      ? 'Leave session'
      : full
        ? 'Session full'
        : signedIn
          ? 'Reserve a seat & save'
          : 'Sign in to reserve'
    : saved
      ? 'Remove from my schedule'
      : signedIn
        ? 'Add to my schedule'
        : 'Sign in to save'

  const onClick = () => {
    if (busy || full) return
    if (limited) {
      if (session.isEnrolled) void leave(session)
      else void enroll(session)
      return
    }
    void toggle(session)
  }

  return (
    <div className={`session-action${variant === 'full' ? ' is-full' : ''}`}>
      {showMeter && <SeatMeter session={session} />}
      <button
        type="button"
        className={`session-action-btn${saved ? ' active' : ''}${full ? ' full' : ''}`}
        onClick={onClick}
        disabled={busy || full}
        aria-busy={busy}
        title={full ? 'Every seat is taken. Leaving a session frees one.' : undefined}
      >
        {!saved && <Icon name={full ? 'close' : limited ? 'plus' : 'calendar'} />}
        {busy ? 'Saving...' : label}
      </button>
    </div>
  )
}

/** "37 / 40 - 3 left", the very numbers the capacity trigger enforces. */
export function SeatMeter({ session, compact = false }: { session: SessionItem; compact?: boolean }) {
  if (session.capacity === null) return null
  const left = Math.max(session.capacity - session.enrolledCount, 0)
  return (
    <span className={`seat-meter${compact ? ' compact' : ''}${left === 0 ? ' is-full' : ''}`}>
      <span className="seat-meter-bar" aria-hidden="true">
        <span style={{ width: `${Math.min((session.enrolledCount / session.capacity) * 100, 100)}%` }} />
      </span>
      <span className="seat-meter-text">
        <b>
          {session.enrolledCount} / {session.capacity}
        </b>
        {left === 0 ? ' - full' : ` - ${left} ${left === 1 ? 'seat' : 'seats'} left`}
      </span>
    </span>
  )
}

/** A small "saved" marker for condensed rows. */
export function SavedMarker({ session }: { session: SessionItem }) {
  const saved = session.capacity === null ? session.isInPersonalSchedule : session.isEnrolled
  if (!saved) return null
  return (
    <span className="saved-marker">
      <Icon name="check" />
      {session.capacity === null ? 'In my schedule' : 'Seat reserved'}
    </span>
  )
}
