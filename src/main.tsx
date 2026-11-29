import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import './index.css'
import { SiteHeader } from './components/SiteHeader'
import { InstallPrompt } from './components/InstallPrompt'
import { VenueClock } from './components/VenueClock'
import { OrganizerModal } from './components/OrganizerModal'
import { AdminPage } from './pages/AdminPage'
import { HomePage } from './pages/HomePage'
import { MaterialsPage } from './pages/MaterialsPage'
import { useAuth } from './hooks/useAuth'
import { GuideProvider, useEventGuide } from './hooks/useEventGuide'
import { goTo, useHashRoute } from './hooks/useHashRoute'
import { registerServiceWorker } from './pwa/registerServiceWorker'

function App() {
  const route = useHashRoute()
  const { guide } = useEventGuide()
  const { user, loading, configured, signIn, signOut } = useAuth()
  const [signingIn, setSigningIn] = useState(false)

  const openOrganizer = () => {
    // A signed-in organiser goes straight to the editor, not through the form.
    if (user) goTo('admin')
    else setSigningIn(true)
  }

  /*
    Signing out always ends on the visitor home page, whichever button started it
    (header or the editor's toolbar) — otherwise #/admin would be left showing the
    sign-in guard.
  */
  const exitOrganizer = async () => {
    goTo('home')
    await signOut()
  }

  return (
    <>
      <SiteHeader
        route={route}
        event={guide.event}
        organizerEmail={user?.email ?? null}
        onOrganizer={openOrganizer}
        onSignOut={() => void exitOrganizer()}
      />

      <main>
        {route === 'materials' && <MaterialsPage />}
        {route === 'admin' &&
          (user ? (
            <AdminPage organizerEmail={user.email ?? null} onSignOut={() => void exitOrganizer()} />
          ) : (
            <section className="admin-section">
              <div className="container-xl">
                <div className="admin-guard">
                  <h2>{loading ? 'Checking your session…' : 'Organizer sign-in required'}</h2>
                  <p>
                    {configured
                      ? 'Sign in with the organiser account created in Supabase to edit the programme.'
                      : 'Supabase is not configured yet. Add your project URL and key to .env first.'}
                  </p>
                  {!loading && (
                    <button className="schedule-btn" onClick={() => setSigningIn(true)}>
                      Sign in
                    </button>
                  )}
                </div>
              </div>
            </section>
          ))}
        {route === 'home' && <HomePage onOrganizer={openOrganizer} />}
      </main>

      <OrganizerModal
        open={signingIn}
        onClose={() => setSigningIn(false)}
        signIn={signIn}
        configured={configured}
        onSignedIn={() => goTo('admin')}
      />

      <InstallPrompt />
      <VenueClock city={guide.venue.city} timeZone={guide.venue.timeZone} />
    </>
  )
}

function Root() {
  return (
    <StrictMode>
      <GuideProvider>
        <App />
      </GuideProvider>
    </StrictMode>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
registerServiceWorker()
