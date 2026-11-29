import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { MaterialPreviewModal } from '../components/MaterialPreviewModal'
import { useEventGuide } from '../hooks/useEventGuide'
import { goTo, showSchedule, useHashQuery } from '../hooks/useHashRoute'
import { useNow } from '../hooks/useNow'
import {
  materialActionDisplay,
  materialActionHref,
  materialActionTarget,
  materialActions,
  materialKinds,
  materialKindOrder,
  runMaterialAction,
  type Material,
  type MaterialAction,
  type MaterialKind,
} from '../data/materialData'
import { timeLabel, visitorTimeZone, zoneLabel } from '../data/schedule'

type KindFilter = 'all' | MaterialKind

export function MaterialsPage() {
  const { guide } = useEventGuide()
  const query = useHashQuery()
  const now = useNow()
  const [kind, setKind] = useState<KindFilter>('all')
  const [room, setRoom] = useState<string>('all')
  const [preview, setPreview] = useState<Material | null>(null)

  const { materials, sessions, venue } = guide

  const sessionById = useMemo(() => new Map(sessions.map((session) => [session.id, session])), [sessions])

  /*
    The schedule links here as #/materials?session=<id>, so the page opens on the
    session the visitor came from instead of every material. An id that no longer
    exists falls back to the full list rather than an empty page.
  */
  const requestedSession = query.get('session') ?? 'all'
  const sessionFilter = sessionById.has(requestedSession) ? requestedSession : 'all'

  /** Everything the page is currently scoped to, before the chip filters apply. */
  const scoped = useMemo(
    () => (sessionFilter === 'all' ? materials : materials.filter((material) => material.lectureId === sessionFilter)),
    [materials, sessionFilter],
  )

  const clearSessionFilter = () => {
    if (query.has('session')) goTo('materials')
  }

  const kindCounts = useMemo(() => {
    const counts = {} as Record<MaterialKind, number>
    for (const material of scoped) counts[material.kind] = (counts[material.kind] ?? 0) + 1
    return counts
  }, [scoped])

  const rooms = useMemo(() => {
    const names = new Set<string>()
    for (const material of scoped) {
      const session = sessionById.get(material.lectureId)
      if (session) names.add(session.room)
    }
    return [...names].sort()
  }, [scoped, sessionById])

  const filtered = useMemo(
    () =>
      scoped.filter((material) => {
        if (kind !== 'all' && material.kind !== kind) return false
        if (room !== 'all' && sessionById.get(material.lectureId)?.room !== room) return false
        return true
      }),
    [scoped, kind, room, sessionById],
  )

  /** One block per session, in programme order, so the page reads like the day. */
  const groups = useMemo(
    () =>
      sessions
        .map((session) => ({
          session,
          items: filtered
            .filter((material) => material.lectureId === session.id)
            .sort((a, b) => materialKindOrder.indexOf(a.kind) - materialKindOrder.indexOf(b.kind)),
        }))
        .filter((group) => group.items.length > 0),
    [sessions, filtered],
  )

  const orphaned = useMemo(() => filtered.filter((material) => !sessionById.has(material.lectureId)), [filtered, sessionById])

  const visitorZone = visitorTimeZone !== venue.timeZone ? zoneLabel(now, visitorTimeZone) : ''

  return (
    <>
      <section className="materials-hero">
        <div className="hero-glow" />
        <div className="container-xl position-relative pt-5">
          <div className="event-kicker">
            <span className="magenta">MATERIALS</span>
            <i />
            <span>{venue.city.toUpperCase()}</span>
            <i />
            <span>{materials.length} FILES</span>
            {visitorZone && (
              <>
                <i />
                <span>YOUR TIME: {visitorZone}</span>
              </>
            )}
          </div>

          <div className="row g-5 align-items-end mt-4">
            <div className="col-lg-7">
              <h1 className="hero-title">
                Take the <span>ideas</span> with you
              </h1>
              <p className="hero-copy mt-4">
                {sessionFilter === 'all'
                  ? 'Presentations, documents, recordings and links from every session. Read them here, or download them for later.'
                  : `Everything shared for “${sessionById.get(sessionFilter)?.title}”. Read it here, or download it for later.`}
              </p>
              <div className="hero-actions">
                <button className="hero-cta" onClick={showSchedule}>
                  Back to the programme <Icon name="arrow" />
                </button>
              </div>
            </div>
            <div className="col-lg-5">
              <div className="materials-stats">
                <div>
                  <b>{scoped.length}</b>
                  <small>{sessionFilter === 'all' ? 'MATERIALS' : 'IN THIS SESSION'}</small>
                </div>
                <div>
                  <b>{groups.length}</b>
                  <small>SESSIONS</small>
                </div>
                <div>
                  <b>{kindCounts.recording ?? 0}</b>
                  <small>RECORDINGS</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="schedule-section">
        <div className="container-xl">
          <div className="material-filters">
            {sessionFilter !== 'all' && (
              <div className="filter-chips" role="group" aria-label="Filter by session">
                <span className="filter-label">Materials for</span>
                <button className="filter-chip active" onClick={clearSessionFilter} title="Show every material">
                  <Icon name="calendar" />
                  {sessionById.get(sessionFilter)?.title}
                </button>
                <button className="filter-chip filter-chip-clear" onClick={clearSessionFilter}>
                  <Icon name="close" /> Show all materials
                </button>
              </div>
            )}

            <div className="filter-chips" role="group" aria-label="Filter by kind">
              <button className={`filter-chip${kind === 'all' ? ' active' : ''}`} onClick={() => setKind('all')}>
                {sessionFilter === 'all' ? 'All materials' : 'Every kind'}
                <span className="filter-chip-count">{scoped.length}</span>
              </button>
              {materialKindOrder.map((entry) => (
                <button
                  key={entry}
                  className={`filter-chip${kind === entry ? ' active' : ''}`}
                  onClick={() => setKind(entry)}
                >
                  <Icon name={materialKinds[entry].icon} />
                  {materialKinds[entry].label}
                  <span className="filter-chip-count">{kindCounts[entry] ?? 0}</span>
                </button>
              ))}
            </div>

            {rooms.length > 1 && (
              <div className="filter-chips" role="group" aria-label="Filter by room">
                <button className={`filter-chip${room === 'all' ? ' active' : ''}`} onClick={() => setRoom('all')}>
                  Every room
                </button>
                {rooms.map((name) => (
                  <button key={name} className={`filter-chip${room === name ? ' active' : ''}`} onClick={() => setRoom(name)}>
                    <span className="filter-chip-dot" style={{ background: guide.roomColors[name] ?? '#6c63ff' }} />
                    {name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {groups.length === 0 && orphaned.length === 0 ? (
            <div className="materials-empty">
              <h2>Nothing matches these filters</h2>
              <p>Try another kind or room, or head back to the programme.</p>
              <button
                className="schedule-btn"
                onClick={() => {
                  setKind('all')
                  setRoom('all')
                  clearSessionFilter()
                }}
              >
                Clear filters <Icon name="arrow" />
              </button>
            </div>
          ) : (
            <div className="d-grid gap-4">
              {groups.map(({ session, items }) => (
                <article className="material-lecture" key={session.id}>
                  <div className="material-lecture-head">
                    <span className="material-lecture-accent" style={{ background: session.roomColor }} />
                    <div>
                      <h2>{session.title}</h2>
                      <div className="material-lecture-meta">
                        <Icon name="clock" />
                        {timeLabel(session.startsAt, venue.timeZone)} – {timeLabel(session.endsAt, venue.timeZone)}
                        <i />
                        <Icon name="pin" />
                        {session.room}
                        <i />
                        <span className="type-pill">{session.type}</span>
                        <i />
                        <span>
                          {items.length} {items.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="row g-3">
                    {items.map((material) => (
                      <div className="col-md-6" key={material.id}>
                        <MaterialCard material={material} onPreview={setPreview} />
                      </div>
                    ))}
                  </div>
                </article>
              ))}

              {orphaned.length > 0 && (
                <article className="material-lecture">
                  <div className="material-lecture-head">
                    <span className="material-lecture-accent" style={{ background: '#999' }} />
                    <div>
                      <h2>General materials</h2>
                      <div className="material-lecture-meta">Not tied to a single session</div>
                    </div>
                  </div>
                  <div className="row g-3">
                    {orphaned.map((material) => (
                      <div className="col-md-6" key={material.id}>
                        <MaterialCard material={material} onPreview={setPreview} />
                      </div>
                    ))}
                  </div>
                </article>
              )}
            </div>
          )}

          <div className="d-flex justify-content-center mt-5">
            <button className="schedule-btn" onClick={() => goTo('home')}>
              Back to event info <Icon name="arrow" />
            </button>
          </div>
        </div>
      </section>

      <footer>
        <div className="container-xl d-flex flex-wrap justify-content-between gap-3">
          <span>© {new Date().getFullYear()} {guide.event.name}. Materials belong to their speakers.</span>
          <span>Times shown in {venue.city} ({venue.timeZone}).</span>
        </div>
      </footer>

      <MaterialPreviewModal material={preview} onClose={() => setPreview(null)} />
    </>
  )
}

type MaterialCardProps = {
  material: Material
  onPreview: (material: Material) => void
}

/** One card per material, with the actions its kind and its data actually allow. */
function MaterialCard({ material, onPreview }: MaterialCardProps) {
  const kind = materialKinds[material.kind]
  const actions = materialActions(material)

  return (
    <div className="material-card h-100 p-3 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-center mb-2">
        <span className="type-pill material-kind-pill">
          <Icon name={kind.icon} />
          {kind.label}
        </span>
        {material.size && <span className="material-size">{material.size}</span>}
      </div>

      <h3>{material.title}</h3>
      <p>{material.description}</p>

      <div className="material-actions mt-auto">
        {actions.map((action) => (
          <MaterialActionButton key={action} action={action} material={material} onPreview={onPreview} />
        ))}
      </div>
    </div>
  )
}

type MaterialActionButtonProps = {
  action: MaterialAction
  material: Material
  onPreview: (material: Material) => void
}

/**
 * A real link when the action leaves the app, a button when it opens the in-app
 * viewer. Downloads are links too, so they survive popup blockers — and they
 * carry `download`, otherwise the browser renders the file instead of saving it
 * (same origin only; other origins use a `?download=` URL, see materialData).
 */
function MaterialActionButton({ action, material, onPreview }: MaterialActionButtonProps) {
  const display = materialActionDisplay(action, material)
  const href = materialActionHref(action, material)
  const className = `material-btn${display.primary ? ' primary' : ''}`
  const target = href ? materialActionTarget(href) : undefined
  const content = (
    <>
      <Icon name={display.icon} /> {display.label}
    </>
  )

  if (href) {
    return (
      <a
        className={className}
        href={href}
        target={target}
        rel={target ? 'noopener noreferrer' : undefined}
        download={action === 'download' && !target ? material.file : undefined}
      >
        {content}
      </a>
    )
  }

  return (
    <button className={className} onClick={() => runMaterialAction(action, material, { preview: onPreview })}>
      {content}
    </button>
  )
}
