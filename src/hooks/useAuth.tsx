import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { User } from '@supabase/supabase-js'
import { supabaseConfigured } from '../lib/supabase'
import {
  clearAdminCache,
  fetchIsAdmin,
  onAuthChange,
  readSession,
  signIn as signInRequest,
  signOut as signOutRequest,
  signUp as signUpRequest,
  type AuthResult,
} from '../data/authStore'

/**
 * One auth state for the whole app. The organiser form, the visitor modal and
 * every page guard read the same values, so signing in through any of them
 * updates all of them at once.
 *
 * Two kinds of account share this pool: visitors, and organisers that are also
 * listed in `public.admin_users`. Signing in never grants admin rights on its
 * own — `isAdmin` is a database answer, and RLS enforces it regardless.
 */
export type AuthState = {
  user: User | null
  /** True until the stored session has been read, so guards do not flash. */
  loading: boolean
  configured: boolean
  /** True only when the account is listed in `public.admin_users`. */
  isAdmin: boolean
  /** True while the admin membership check is in flight. */
  adminLoading: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (email: string, password: string) => Promise<AuthResult>
  signOut: () => Promise<void>
  /** Re-checks `admin_users`, e.g. after the organiser ran the bootstrap SQL. */
  refreshAdmin: () => Promise<boolean>
}
const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(supabaseConfigured)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminLoading, setAdminLoading] = useState(false)

  const checkAdmin = useCallback(async (id: string | null) => {
    if (!id) {
      setIsAdmin(false)
      setAdminLoading(false)
      return false
    }
    setAdminLoading(true)
    const admin = await fetchIsAdmin(id)
    setIsAdmin(admin)
    setAdminLoading(false)
    return admin
  }, [])

  useEffect(() => {
    let active = true

    readSession()
      .then((session) => {
        if (!active) return
        const nextUser = session?.user ?? null
        setUser(nextUser)
        setLoading(false)
        void checkAdmin(nextUser?.id ?? null)
      })
      .catch(() => active && setLoading(false))

    const subscription = onAuthChange((session) => {
      if (!active) return
      const nextUser = session?.user ?? null
      setUser(nextUser)
      setLoading(false)
      // A different account must not inherit the previous one's answer.
      void checkAdmin(nextUser?.id ?? null)
    })

    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [checkAdmin])

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await signInRequest(email, password)
    if (result.user) {
      setUser(result.user)
      // The auth listener fires too; this only makes the guard instant.
      void checkAdmin(result.user.id)
    }
    return { error: result.error }
  }, [checkAdmin])

  const signUp = useCallback(async (email: string, password: string) => {
    const result = await signUpRequest(email, password)
    if (result.user) setUser(result.user)
    return result
  }, [])

  const signOut = useCallback(async () => {
    // The cached membership belongs to the account that is leaving.
    clearAdminCache(user?.id ?? null)
    await signOutRequest()
    setUser(null)
    setIsAdmin(false)
    setAdminLoading(false)
  }, [user?.id])

  const refreshAdmin = useCallback(async () => checkAdmin(user?.id ?? null), [checkAdmin, user?.id])

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      configured: supabaseConfigured,
      isAdmin,
      adminLoading,
      signIn,
      signUp,
      signOut,
      refreshAdmin,
    }),
    [user, loading, isAdmin, adminLoading, signIn, signUp, signOut, refreshAdmin],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}

/** Shared by the visitor modal and the organiser modal, so both read the same. */
export type { AuthResult }
export type { User }
export type AuthChildren = ReactElement | ReactElement[]
