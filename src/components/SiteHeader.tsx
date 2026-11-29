import { Icon } from './Icon'
import { goTo, type Route } from '../hooks/useHashRoute'
import type { EventInfo } from '../data/eventGuide'

type SiteHeaderProps = {
  route: Route
  event: EventInfo
  /** The signed-in visitor's e-mail, or null when nobody is signed in. */
  visitorEmail?: string | null
  /** Whether that account may edit the programme. */
  isAdmin?: boolean
  onOrganizer: () => void
  onVisitorAuth: () => void
  onSignOut: () => void
}

/**
 * Two controls, two doors. "Organizer" leads to the editor (and its own sign-in
 * form); the account chip is the visitor's own account. A visitor therefore
 * never lands in `#/admin` by tapping the wrong button.
 */
export function SiteHeader({
  route,
  event,
  visitorEmail,
  isAdmin = false,
  onOrganizer,
  onVisitorAuth,
  onSignOut,
}: SiteHeaderProps) {
  return (
    <header className="app-header sticky-top">
      <div className="container-xl header-inner">
        <a className="brand text-decoration-none text-dark" href="#/">
          <span className="brand-t">T</span>
          <span className="brand-divider" />
          <span className="fw-bold brand-name">{event.name.toLowerCase().replace(/\s+/g, '_')}</span>
        </a>

        <nav className="header-nav" aria-label="Main">
          <button className="nav-link-btn" onClick={() => goTo('home')}>
            Event info
          </button>
          <button
            className={`nav-link-btn${route === 'materials' ? ' active' : ''}`}
            onClick={() => goTo('materials')}
            aria-current={route === 'materials' ? 'page' : undefined}
          >
            Materials
          </button>
          <button
            className={`nav-link-btn${route === 'assistant' ? ' active' : ''}`}
            onClick={() => goTo('assistant')}
            aria-current={route === 'assistant' ? 'page' : undefined}
          >
            AI planner
          </button>

          {isAdmin && (
            <button
              className={`nav-link-btn${route === 'admin' ? ' active' : ''}`}
              onClick={() => goTo('admin')}
              aria-current={route === 'admin' ? 'page' : undefined}
            >
              Organizer
            </button>
          )}

          {visitorEmail ? (
            <button className="header-account-chip" onClick={onSignOut} title={`${visitorEmail} — click to sign out`}>
              <Icon name="user" />
              <span className="account-label">{visitorEmail}</span>
              <Icon name="close" />
            </button>
          ) : (
            <button className="header-account-btn" onClick={onVisitorAuth}>
              <Icon name="user" /> <span className="organizer-label">Sign in</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  )
}
