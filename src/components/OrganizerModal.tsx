import { useEffect, useState } from 'react'
import { Icon } from './Icon'

type OrganizerModalProps = {
  open: boolean
  onClose: () => void
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  configured: boolean
  /** Called once Supabase confirms the credentials, so the shell can redirect. */
  onSignedIn: () => void
}

/**
 * The only door into the admin view. Credentials are checked by Supabase Auth;
 * a successful sign-in swaps the route to #/admin from the caller.
 */
export function OrganizerModal({ open, onClose, signIn, configured, onSignedIn }: OrganizerModalProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setPassword('')
    setError(null)
    setBusy(false)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await signIn(email.trim(), password)
    setBusy(false)
    if (result.error) {
      setError(result.error)
      return
    }
    onClose()
    onSignedIn()
  }

  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <form className="login-modal" role="dialog" aria-modal="true" aria-label="Organizer sign in" onSubmit={submit}>
        <button type="button" className="modal-close dark" onClick={onClose} aria-label="Close sign in">
          <Icon name="close" />
        </button>

        <p className="eyebrow">Organizer access</p>
        <h2>Sign in</h2>
        <p className="text-secondary small mb-0">
          Manage the programme and its materials. Visitors never see this screen.
        </p>

        {!configured && (
          <p className="login-note">
            Supabase is not configured yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to
            <code> .env</code> to enable editing.
          </p>
        )}

        <label htmlFor="organizer-email">Email</label>
        <input
          id="organizer-email"
          className="form-control"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label htmlFor="organizer-password">Password</label>
        <input
          id="organizer-password"
          className="form-control"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        <button className="btn magenta-btn w-100 mt-4" type="submit" disabled={busy || !configured}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  )
}
