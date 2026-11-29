import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { SessionItem } from '../data/eventGuide'
import {
  enrollAndAddToSchedule,
  togglePersonalSchedule,
  unenrollAndRemoveFromSchedule,
  type PersonalResult,
} from '../data/personalStore'
import { Icon } from '../components/Icon'
import { AuthModal, type AuthMode } from '../components/AuthModal'
import { useAuth } from './useAuth'
import { useEventGuide } from './useEventGuide'

/**
 * The visitor's personal actions, shared by every card and the session modal.
 *
 * The interesting part is the guard: a signed-out visitor can still tap "add to
 * my schedule". That tap is remembered as a pending action, the sign-in modal
 * opens, and the action runs as soon as the account is confirmed — so the
 * visitor never has to find the same session again.
 */

type PendingAction = { kind: 'toggle' | 'enroll' | 'leave'; session: SessionItem }

type PersonalActions = {
  /** Session id with a write in flight, so only that button shows a spinner. */
  busyId: string | null
  error: string | null
  clearError: () => void
  authOpen: boolean
  authMode: AuthMode
  setAuthMode: (mode: AuthMode) => void
  openAuth: (mode?: AuthMode) => void
  closeAuth: () => void
  /**
   * True when a Supabase project is configured. Without one there is no account
   * and no database, so the buttons work against the offline copy instead of
   * asking for a sign-in that could never succeed.
   */
  needsAccount: boolean
  /** Add/remove an unlimited session from the personal schedule. */
  toggle: (session: SessionItem) => Promise<void>
  /** Reserve a seat *and* add the session to the personal schedule. */
  enroll: (session: SessionItem) => Promise<void>
  /** Release the seat *and* drop the session from the personal schedule. */
  leave: (session: SessionItem) => Promise<void>
}

const PersonalContext = createContext<PersonalActions | null>(null)

export function PersonalProvider({ children }: { children: ReactNode }) {
  const { user, configured } = useAuth()
  const { guide, refresh } = useEventGuide()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<AuthMode>('signIn')
  const pending = useRef<PendingAction | null>(null)
  const eventId = guide.event.id
  /*
    A sign-in is only worth asking for when there is somewhere to write: a
    configured project *and* a real event row. In the demo fallback the write
    goes to the offline copy instead, so the buttons act immediately.
  */
  const needsAccount = configured && Boolean(eventId)

  const openAuth = useCallback((mode: AuthMode = 'signIn') => {
    setAuthMode(mode)
    setAuthOpen(true)
  }, [])

  const closeAuth = useCallback(() => {
    // Closing the form abandons whatever the visitor was about to do.
    pending.current = null
    setAuthOpen(false)
  }, [])

  const clearError = useCallback(() => setError(null), [])

  const run = useCallback(
    async (session: SessionItem, action: (item: SessionItem) => Promise<PersonalResult>) => {
      setBusyId(session.id)
      setError(null)
      const result = await action(session)
      setBusyId(null)
      if (result.error) {
        setError(result.error)
        return
      }
      // Seats and schedule rows live in the guide, so re-read it either way.
      await refresh()
    },
    [refresh],
  )

  const perform = useCallback(
    async (action: PendingAction) => {
      const { kind, session } = action
      if (kind === 'toggle') await run(session, (item) => togglePersonalSchedule(item, eventId))
      else if (kind === 'enroll') await run(session, (item) => enrollAndAddToSchedule(item, eventId))
      else await run(session, (item) => unenrollAndRemoveFromSchedule(item, eventId))
    },
    [eventId, run],
  )

  /** Every entry point goes through here: signed out means "ask, then resume". */
  const request = useCallback(
    async (kind: PendingAction['kind'], session: SessionItem) => {
      /*
        Without a Supabase project no account can exist, so there is nothing to
        ask for: the offline copy of the schedule is the only place to write,
        exactly as the guide already reads it.
      */
      if (!needsAccount) {
        await perform({ kind, session })
        return
      }
      if (!user) {
        pending.current = { kind, session }
        openAuth('signIn')
        return
      }
      await perform({ kind, session })
    },
    [needsAccount, openAuth, perform, user],
  )

  const toggle = useCallback((session: SessionItem) => request('toggle', session), [request])
  const enroll = useCallback((session: SessionItem) => request('enroll', session), [request])
  const leave = useCallback((session: SessionItem) => request('leave', session), [request])

  // Dimming while preserving the pending action, so the visitor's intent is
  // completed rather than silently dropped.
  useEffect(() => {
    if (!user || !pending.current) return
    const action = pending.current
    pending.current = null
    void perform(action)
  }, [user, perform])

  /*
    The guide was read before anyone was signed in, so it carries no personal
    rows. Re-reading it when the account changes is what makes the saved sessions
    and reserved seats appear (and disappear again on sign-out).
  */
  const userId = user?.id ?? null
  const lastUserId = useRef(userId)
  useEffect(() => {
    if (lastUserId.current === userId) return
    lastUserId.current = userId
    void refresh()
  }, [userId, refresh])

  const value = useMemo<PersonalActions>(
    () => ({
      busyId,
      error,
      clearError,
      authOpen,
      authMode,
      setAuthMode,
      openAuth,
      closeAuth,
      needsAccount,
      toggle,
      enroll,
      leave,
    }),
    [busyId, error, clearError, authOpen, authMode, openAuth, closeAuth, needsAccount, toggle, enroll, leave],
  )

  return (
    <PersonalContext.Provider value={value}>
      {children}

      <AuthModal
        open={authOpen}
        mode={authMode}
        onModeChange={setAuthMode}
        onClose={closeAuth}
        onSuccess={() => {
          setAuthOpen(false)
        }}
      />

      {error && (
        <div className="personal-toast" role="alert">
          <Icon name="close" />
          <span>{error}</span>
          <button type="button" onClick={clearError} aria-label="Dismiss">
            <Icon name="close" />
          </button>
        </div>
      )}
    </PersonalContext.Provider>
  )
}

export function usePersonalActions(): PersonalActions {
  const context = useContext(PersonalContext)
  if (!context) throw new Error('usePersonalActions must be used inside <PersonalProvider>')
  return context
}
