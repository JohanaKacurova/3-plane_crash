import type { Session, Subscription, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

/**
 * Auth primitives for the whole app. Two kinds of account share the same
 * Supabase Auth pool:
 *
 *  - visitors, who build a personal schedule and reserve seats, and
 *  - organisers, additionally listed in `public.admin_users`.
 *
 * Signing in never grants admin rights on its own; `fetchIsAdmin` is the only
 * thing that answers that question, and the database enforces it with RLS.
 */

export type AuthResult = {
  user: User | null
  error: string | null
  /** `signUp` only: true when the project requires an e-mail confirmation first. */
  needsConfirmation?: boolean
}

const notConfigured = 'Supabase is not configured yet. Add your project URL and key to .env.'

/**
 * Supabase returns developer-facing English strings. These are the cases a
 * visitor can actually run into, rewritten into something actionable.
 */
export const describeAuthError = (message: string) => {
  const text = message.toLowerCase()
  if (text.includes('invalid login credentials')) return 'Wrong e-mail or password. Check both, then try again.'
  if (text.includes('email not confirmed'))
    return 'This e-mail is not confirmed yet. Open the confirmation link in your inbox, then sign in.'
  if (text.includes('user already registered'))
    return 'An account with this e-mail already exists. Switch to “Sign in” instead.'
  if (text.includes('password should be at least'))
    return 'The password is too short. Use at least 6 characters.'
  if (text.includes('unable to validate email') || text.includes('invalid email'))
    return 'That e-mail address does not look valid.'
  if (text.includes('signups not allowed'))
    return 'Public sign-up is switched off for this event. Ask the organiser for an account.'
  if (text.includes('rate limit') || text.includes('too many requests'))
    return 'Too many attempts. Wait a minute, then try again.'
  if (text.includes('failed to fetch') || text.includes('network'))
    return 'The server could not be reached. Check your connection and try again.'
  return message
}

/** The stored session, or null. Never throws — a broken token means "signed out". */
export const readSession = async (): Promise<Session | null> => {
  if (!supabase) return null
  try {
    const { data } = await supabase.auth.getSession()
    return data.session ?? null
  } catch {
    return null
  }
}

export const readUser = async (): Promise<User | null> => (await readSession())?.user ?? null

export const signIn = async (email: string, password: string): Promise<AuthResult> => {
  if (!supabase) return { user: null, error: notConfigured }
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  return { user: data.user ?? null, error: error ? describeAuthError(error.message) : null }
}

/**
 * Public sign-up. It creates a visitor account only: a new row in
 * `auth.users` is not a row in `admin_users`, so the account cannot write to
 * the programme until an organiser adds it in the SQL editor.
 */
export const signUp = async (email: string, password: string, displayName?: string): Promise<AuthResult> => {
  if (!supabase) return { user: null, error: notConfigured }
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: displayName ? { data: { display_name: displayName } } : undefined,
  })
  if (error) return { user: null, error: describeAuthError(error.message) }
  // With e-mail confirmation switched on, no session comes back yet.
  return { user: data.user ?? null, error: null, needsConfirmation: !data.session }
}

export const signOut = async () => {
  if (!supabase) return
  await supabase.auth.signOut()
}

/**
 * Cached per user id: the answer changes only when the organiser edits
 * `admin_users`, and every admin page render must not cost a round trip.
 * A missing table (an older deployment) simply means "not an admin".
 */
const adminCache = new Map<string, boolean>()

export const fetchIsAdmin = async (userId?: string | null): Promise<boolean> => {
  if (!supabase) return false
  const id = userId ?? (await readUser())?.id
  if (!id) return false
  const cached = adminCache.get(id)
  if (cached !== undefined) return cached

  try {
    const { data, error } = await supabase
      .from('admin_users')
      .select('user_id')
      .eq('user_id', id)
      .maybeSingle()

    const isAdmin = !error && Boolean(data)
    // A network blip must not be cached as "not an admin".
    if (!error) adminCache.set(id, isAdmin)
    return isAdmin
  } catch {
    return false
  }
}

/** Used after signing out, so the next account is checked from scratch. */
export const clearAdminCache = (userId?: string | null) => {
  if (userId) adminCache.delete(userId)
  else adminCache.clear()
}

export const onAuthChange = (handler: (session: Session | null) => void): Subscription | null => {
  if (!supabase) return null
  const { data } = supabase.auth.onAuthStateChange((_event, session) => handler(session))
  return data.subscription
}
