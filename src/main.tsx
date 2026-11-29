import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import './index.css'
import { SiteHeader } from './components/SiteHeader'
import { AnnouncementToast } from './components/AnnouncementToast'
import { InstallPrompt } from './components/InstallPrompt'
import { VenueClock } from './components/VenueClock'
import { OrganizerModal } from './components/OrganizerModal'
import { AdminPage } from './pages/AdminPage'
import { AssistantPage } from './pages/AssistantPage'
import { HomePage } from './pages/HomePage'
import { MaterialsPage } from './pages/MaterialsPage'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { GuideProvider, useEventGuide } from './hooks/useEventGuide'
import { PersonalProvider, usePersonalActions } from './hooks/usePersonalActions'
import { goTo, useHashRoute } from './hooks/useHashRoute'
import { registerServiceWorker } from './pwa/registerServiceWorker'
import { Icon } from './components/Icon'

function App() {
  const route = useHashRoute()
  const { guide } = useEventGuide()
  const { user, loading, configured, isAdmin, signIn, signOut } = useAuth()
  const { openAuth } = usePersonalActions()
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
  const exitSession = async () => {
    if (route === 'admin') goTo('home')
    await signOut()
  }

  return (
    <>
      <SiteHeader
        route={route}
        event={guide.event}
        visitorEmail={user?.email ?? null}
        isAdmin={isAdmin}
        onOrganizer={openOrganizer}
        onVisitorAuth={() => openAuth('signIn')}
        onSignOut={() => void exitSession()}
      />

      <main>
        {route === 'materials' && <MaterialsPage />}
        {route === 'assistant' && <AssistantPage />}
        {route === 'admin' &&
          (user ? (
            <AdminPage organizerEmail={user.email ?? null} onSignOut={() => void exitSession()} />
          ) : (
            <section className="admin-section">
              <div className="container-xl">
                <div className="admin-guard">
                  <Icon name="user" />
                  <h2>{loading ? 'Checking your session…' : 'Organizer sign-in required'}</h2>
                  <p>
                    {configured
                      ? 'Sign in with the organiser account created in Supabase to edit the programme.'
                      : 'Supabase is not configured yet. Add your project URL and key to .env first.'}
                  </p>
                  {!loading && (
                    <div className="d-flex gap-2 flex-wrap justify-content-center">
                      <button className="schedule-btn" onClick={() => setSigningIn(true)}>
                        Organizer sign in
                      </button>
                      <button className="schedule-btn" onClick={() => openAuth('signIn')}>
                        Visitor sign in
                      </button>
                    </div>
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
      {/* Visitors see the organiser's notice on every page; the editor already shows the draft list. */}
      {route !== 'admin' && <AnnouncementToast />}
    </>
  )
}

function Root() {
  return (
    <StrictMode>
      <AuthProvider>
        <GuideProvider>
          <PersonalProvider>
            <App />
          </PersonalProvider>
        </GuideProvider>
      </AuthProvider>
    </StrictMode>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
registerServiceWorker()
