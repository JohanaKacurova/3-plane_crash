import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { useAuth } from '../hooks/useAuth'

export type AuthMode = 'signIn' | 'signUp'

type AuthModalProps = {
  open: boolean
  mode: AuthMode
  onModeChange: (mode: AuthMode) => void
  onClose: () => void
  /** Called after Supabase confirms the account, so callers can resume work. */
  onSuccess: () => void
}

/**
 * The visitor door: the same Bootstrap-modal look as the organiser form, but it
 * also offers sign-up. Visitors never gain admin rights here — a new account is
 * just a row in `auth.users`, and the programme stays read-only for it.
 */
export function AuthModal({ open, mode, onModeChange, onClose, onSuccess }: AuthModalProps) {
  const { signIn, signUp, configured } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Each opening starts clean, but the typed address is kept on a mode switch.
  useEffect(() => {
    if (!open) return
    setPassword('')
    setError(null)
    setNotice(null)
    setBusy(false)
  }, [open, mode])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const signingUp = mode === 'signUp'

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)

    if (signingUp) {
      const result = await signUp(email.trim(), password)
      setBusy(false)
      if (result.error) {
        setError(result.error)
        return
      }
      if (result.needsConfirmation) {
        setNotice('Almost there — open the confirmation link we sent to your inbox, then sign in.')
        return
      }
      onClose()
      onSuccess()
      return
    }

    const result = await signIn(email.trim(), password)
    setBusy(false)
    if (result.error) {
      setError(result.error)
      return
    }
    onClose()
    onSuccess()
  }

  const switchMode = () => onModeChange(signingUp ? 'signIn' : 'signUp')

  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <form
        className="login-modal"
        role="dialog"
        aria-modal="true"
        aria-label={signingUp ? 'Create a visitor account' : 'Visitor sign in'}
        onSubmit={submit}
      >
        <button type="button" className="modal-close dark" onClick={onClose} aria-label="Close sign in">
          <Icon name="close" />
        </button>

        <p className="eyebrow">Your event account</p>
        <h2>{signingUp ? 'Create an account' : 'Sign in'}</h2>
        <p className="text-secondary small mb-0">
          Keep a personal schedule and reserve seats in limited sessions. Browsing the programme stays open to everyone.
        </p>

        {!configured && (
          <p className="login-note">
            Supabase is not configured yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to
            <code> .env</code> to enable accounts.
          </p>
        )}

        <label htmlFor="visitor-email">Email</label>
        <input
          id="visitor-email"
          className="form-control"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label htmlFor="visitor-password">Password</label>
        <input
          id="visitor-password"
          className="form-control"
          type="password"
          autoComplete={signingUp ? 'new-password' : 'current-password'}
          minLength={signingUp ? 6 : undefined}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        {signingUp && <small className="login-hint">At least 6 characters.</small>}

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="login-notice" role="status">
            {notice}
          </p>
        )}

        <button className="btn magenta-btn w-100 mt-4" type="submit" disabled={busy || !configured}>
          {busy ? (signingUp ? 'Creating your account…' : 'Signing in…') : signingUp ? 'Create account' : 'Sign in'}
        </button>

        <p className="login-switch">
          {signingUp ? 'Already have an account?' : 'New here?'}{' '}
          <button type="button" onClick={switchMode}>
            {signingUp ? 'Sign in' : 'Create one'}
          </button>
        </p>
      </form>
    </div>
  )
}
