import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { SavedMarker, SeatMeter, SessionAction } from '../components/SessionAction'
import { scheduleBounds, useEventGuide } from '../hooks/useEventGuide'
import { goTo, showSchedule, useHashQuery } from '../hooks/useHashRoute'
import { useNow } from '../hooks/useNow'
import { useAuth } from '../hooks/useAuth'
import { usePersonalActions } from '../hooks/usePersonalActions'
import type { SessionItem } from '../data/eventGuide'
import {
  countdownTo,
  dayKey,
  eventDateLabel,
  eventDateLong,
  eventPhase,
  isRunning,
  timeLabel,
  visitorTimeZone,
  zoneLabel,
} from '../data/schedule'

type HomePageProps = {
  onOrganizer: () => void
}

/** Which programme the visitor is looking at. */
type View = 'all' | 'mine'

const pad = (value: number) => String(value).padStart(2, '0')

/** Groups parallel sessions under one start time, keeping the agenda readable. */
const groupByStart = (sessions: SessionItem[], timeZone: string) => {
  const groups: { key: string; label: string; sessions: SessionItem[] }[] = []
  for (const session of sessions) {
    const key = timeLabel(session.startsAt, timeZone)
    const current = groups[groups.length - 1]
    if (current && current.key === key) current.sessions.push(session)
    else groups.push({ key, label: key, sessions: [session] })
  }
  return groups
}

export function HomePage({ onOrganizer }: HomePageProps) {
  const { guide } = useEventGuide()
  const { user, isAdmin } = useAuth()
  const { openAuth, needsAccount } = usePersonalActions()
  const now = useNow()
  const query = useHashQuery()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [wholeSchedule, setWholeSchedule] = useState(false)
  const [view, setView] = useState<View>('all')

  const { venue, sessions, event } = guide
  const bounds = useMemo(() => scheduleBounds(guide), [guide])
  const phase = eventPhase(now, bounds)

  // The guide is re-read after every write, so always render the fresh session
  // rather than the copy captured when the modal opened.
  const detail = detailId ? (sessions.find((session) => session.id === detailId) ?? null) : null

  const mine = useMemo(() => sessions.filter((session) => session.isInPersonalSchedule), [sessions])
  const visible = view === 'mine' ? mine : sessions

  const groups = useMemo(() => groupByStart(visible, venue.timeZone), [visible, venue.timeZone])
  const allGroups = useMemo(() => groupByStart(sessions, venue.timeZone), [sessions, venue.timeZone])

  // The condensed view shows what has finished and what has not started yet;
  // whatever is running right now already has the live card in the hero.
  const past = useMemo(() => sessions.filter((session) => session.endsAt <= now), [sessions, now])
  const ahead = useMemo(() => sessions.filter((session) => session.startsAt > now), [sessions, now])
  const comingGroups = useMemo(() => groupByStart(ahead, venue.timeZone).slice(0, 3), [ahead, venue.timeZone])

  const runningSessions = sessions.filter((session) => isRunning(now, session.startsAt, session.endsAt))
  const nextStart = ahead.length ? Math.min(...ahead.map((session) => session.startsAt.getTime())) : null
  const latestEnd = sessions.length ? Math.max(...sessions.map((session) => session.endsAt.getTime())) : null
  const liveSessions = runningSessions.length
    ? runningSessions
    : nextStart !== null
      ? ahead.filter((session) => session.startsAt.getTime() === nextStart)
      : sessions.filter((session) => session.endsAt.getTime() === latestEnd)
  const countdown = bounds.start ? countdownTo(bounds.start, now) : null
  const visitorZone = visitorTimeZone !== venue.timeZone ? zoneLabel(now, visitorTimeZone) : ''

  const liveTitle = runningSessions.length ? 'Happening now' : phase === 'ended' ? 'Programme finished' : 'Up next'

  const openMine = () => {
    if (!user && needsAccount) {
      openAuth('signIn')
      return
    }
    setView('mine')
    setWholeSchedule(true)
    window.requestAnimationFrame(() => {
      document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  /*
    The assistant links back with `#/?view=mine`, so a shared URL opens the same
    tab; the buttons keep working because they set the view directly as before.
  */
  const queryView = query.get('view')
  useEffect(() => {
    if (queryView !== 'mine') return
    setView('mine')
    window.requestAnimationFrame(() => {
      document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [queryView])

  /* Switching tabs by hand clears `?view=`, so the address keeps matching the tab. */
  const selectView = (next: View) => {
    setView(next)
    if (queryView) goTo('home')
  }

  return (
    <>
      <section className="hero">
        <div className="hero-glow" />
        <div className="container-xl position-relative pt-5 pb-5">
          <div className="event-kicker">
            <span className="magenta">
              {bounds.start ? eventDateLabel(bounds.start, venue.timeZone) : 'PROGRAMME'}
            </span>
            <i />
            <span>{venue.city.toUpperCase()}</span>
            <i />
            <span>{sessions.length} SESSIONS</span>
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
                {event.name.split(' ').slice(0, -1).join(' ')}{' '}
                <span>{event.name.split(' ').slice(-1)}</span>
              </h1>
              <p className="hero-copy mt-4">
                {event.tagline || 'One day of ideas, people and the technology shaping what comes next.'}
              </p>
              <div className="hero-actions">
                <button className="hero-cta" onClick={showSchedule}>
                  Explore the programme
                </button>
                <button className="hero-cta hero-cta-secondary" onClick={openMine}>
                  <Icon name="calendar" /> My schedule
                  {mine.length > 0 && <span className="hero-cta-count">{mine.length}</span>}
                </button>
              </div>
            </div>

            <div className="col-lg-5">
              <div className="live-panel">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <span className="live-label">
                    <span className={`live-dot${runningSessions.length ? '' : ' idle'}`} />
                    {liveTitle.toUpperCase()}
                  </span>
                  <span className="live-clock">
                    <Icon name="clock" />
                    {timeLabel(now, venue.timeZone)} {zoneLabel(now, venue.timeZone)}
                  </span>
                </div>

                {phase === 'before' && countdown && (
                  <>
                    <div className="countdown mb-3">
                      {[
                        { value: countdown.days, label: 'DAYS' },
                        { value: countdown.hours, label: 'HOURS' },
                        { value: countdown.minutes, label: 'MIN' },
                        { value: countdown.seconds, label: 'SEC' },
                      ].map((unit) => (
                        <div className="countdown-unit" key={unit.label}>
                          <b>{pad(unit.value)}</b>
                          <small>{unit.label}</small>
                        </div>
                      ))}
                    </div>
                    <p className="live-note mb-3">
                      The first session starts {bounds.start ? eventDateLong(bounds.start, venue.timeZone) : ''} at{' '}
                      {bounds.start ? timeLabel(bounds.start, venue.timeZone) : ''} {venue.city} time.
                    </p>
                  </>
                )}

                {liveSessions.length > 0 && (
                  <div className="live-card-list">
                    {liveSessions.map((session) => (
                      <button
                        className={`live-card${liveSessions.length > 1 ? ' live-card-compact' : ''}`}
                        key={session.id}
                        onClick={() => setDetailId(session.id)}
                      >
                        <div className="flex-grow-1">
                          <div className="event-meta">
                            <b>{timeLabel(session.startsAt, venue.timeZone)}</b>
                            <span>—</span>
                            <b>{timeLabel(session.endsAt, venue.timeZone)}</b>
                          </div>
                          <h2>{session.title}</h2>
                          {liveSessions.length === 1 && <p>{session.description}</p>}
                          <SavedMarker session={session} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="schedule-section" id="schedule">
        <div className="container-xl">
          <div className="schedule-head">
            <p className="text-secondary small mb-0">
              All times are {venue.city} time
              {visitorZone ? ` (${zoneLabel(now, venue.timeZone)}) · yours is ${visitorZone}` : ''}
            </p>

            <div className="schedule-controls">
              <div className="view-toggle" role="tablist" aria-label="Programme view">
                <button
                  role="tab"
                  aria-selected={view === 'all'}
                  className={`view-toggle-btn${view === 'all' ? ' active' : ''}`}
                  onClick={() => selectView('all')}
                >
                  Full programme
                </button>
                <button
                  role="tab"
                  aria-selected={view === 'mine'}
                  className={`view-toggle-btn${view === 'mine' ? ' active' : ''}`}
                  onClick={openMine}
                >
                  My schedule
                  {mine.length > 0 && <span className="view-toggle-count">{mine.length}</span>}
                </button>
              </div>

              {view === 'all' && (
                <button
                  className="schedule-btn"
                  onClick={() => setWholeSchedule((open) => !open)}
                  aria-expanded={wholeSchedule}
                  aria-controls="schedule-content"
                >
                  <Icon name="calendar" /> {wholeSchedule ? 'Hide whole schedule' : 'See whole schedule'}
                </button>
              )}
            </div>
          </div>

          <div id="schedule-content" className="schedule-container">
            {view === 'mine' ? (
              <MySchedule
                sessions={mine}
                groups={groups}
                now={now}
                timeZone={venue.timeZone}
                onOpen={setDetailId}
                onBrowse={() => selectView('all')}
                onSignIn={() => openAuth('signIn')}
                signedIn={Boolean(user) || !needsAccount}
                canSignIn={needsAccount}
              />
            ) : wholeSchedule ? (
              <>
                <div className="upcoming-head">
                  <h2 className="upcoming-title">The programme</h2>
                  <div className="upcoming-actions">
                    <span className="past-count">
                      {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'} in total
                    </span>
                    <button className="assistant-cta" onClick={() => goTo('assistant')}>
                      <Icon name="sparkle" /> Plan with AI
                    </button>
                  </div>
                </div>
                <SessionTimeline groups={allGroups} now={now} timeZone={venue.timeZone} onOpen={setDetailId} />
              </>
            ) : (
              <>
                {past.length > 0 && (
                  <div className="past-section">
                    <div className="past-heading">
                      <div>
                        <p className="eyebrow">YOUR DAY, SO FAR</p>
                        <h2 className="past-title">Earlier today</h2>
                      </div>
                      <span className="past-count">
                        {past.length} finished {past.length === 1 ? 'session' : 'sessions'}
                      </span>
                    </div>
                    <div className="d-grid gap-2">
                      {past.map((session) => (
                        <button className="past-row" key={session.id} onClick={() => setDetailId(session.id)}>
                          <b>
                            {timeLabel(session.startsAt, venue.timeZone)}—{timeLabel(session.endsAt, venue.timeZone)}
                          </b>
                          <strong>{session.title}</strong>
                          <span>
                            <SavedMarker session={session} />
                            {!session.isInPersonalSchedule && (
                              <>
                                <Icon name="pin" />
                                {session.room}
                              </>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {ahead.length > 0 && (
                  <div className="upcoming-head">
                    <h2 className="upcoming-title">Coming up next</h2>
                    <span className="past-count">
                      {ahead.length} {ahead.length === 1 ? 'session' : 'sessions'} still to come
                    </span>
                  </div>
                )}

                {comingGroups.map((group) => (
                  <div className="time-group" key={group.key}>
                    <div className="time-heading">
                      <strong>{group.label}</strong>
                      <small>
                        {group.sessions.length} {group.sessions.length === 1 ? 'activity' : 'activities'}
                      </small>
                    </div>
                    <div className="row g-3 flex-grow-1">
                      {group.sessions.map((session) => (
                        <div className="col-lg-4" key={session.id}>
                          <div className="upcoming-card h-100">
                            <span className="room-accent" style={{ backgroundColor: session.roomColor }} />
                            <button
                              type="button"
                              className="upcoming-card-body"
                              onClick={() => setDetailId(session.id)}
                            >
                              <div className="d-flex justify-content-between gap-2 mb-2">
                                <span className="type-pill">{session.type}</span>
                                <span className="room-label">
                                  <Icon name="pin" />
                                  {session.room}
                                </span>
                              </div>
                              <div className="d-flex align-items-end justify-content-between gap-3">
                                <h3>{session.title}</h3>
                              </div>
                            </button>
                            <div className="upcoming-card-foot">
                              <div className="upcoming-card-capacity">
                                <SeatMeter session={session} />
                              </div>
                              <SessionAction session={session} showMeter={false} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {ahead.length === 0 && sessions.length > 0 && (
                  <div className="materials-empty">
                    <h2>That is a wrap</h2>
                    <p>Every session has finished. Open the whole schedule to look back at the day.</p>
                  </div>
                )}
              </>
            )}

            {sessions.length === 0 && (
              <div className="materials-empty">
                <h2>No sessions yet</h2>
                <p>The programme has not been published. Check back soon.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {guide.source === 'demo' && (
        <section className="info-strip">
          <div className="container-xl">
            <div className="row g-4 align-items-center">
              <div className="col-md-7">
                <h2>{guide.reason === 'error' ? 'Showing the demo programme' : 'This is the demo programme'}</h2>
                <p className="mb-0">
                  {guide.reason === 'error'
                    ? 'The published programme could not be loaded, so the built-in example is shown instead.'
                    : 'Connect a Supabase project to publish a real programme. Until then every visitor sees this example.'}
                </p>
              </div>
              <div className="col-md-5 d-flex gap-2 flex-wrap">
                <div className="info-chip flex-grow-1">
                  <small>VENUE CLOCK</small>
                  <b>{timeLabel(now, venue.timeZone)}</b>
                </div>
                <div className="info-chip flex-grow-1">
                  <small>YOUR CLOCK</small>
                  <b>{timeLabel(now, visitorTimeZone)}</b>
                </div>
                <div className="info-chip flex-grow-1">
                  <small>DAY AT VENUE</small>
                  <b>{dayKey(now, venue.timeZone)}</b>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <footer>
        <div className="container-xl d-flex flex-wrap justify-content-between gap-3">
          <span>
            © {new Date().getFullYear()} {event.name}. Times shown in {venue.city} ({venue.timeZone}).
          </span>
          {/* Only organisers listed in `public.admin_users` get a door into the editor. */}
          <span>
            This portal is available as a downloadable app.
          </span>
        </div>
      </footer>

      {detail && (
        <SessionModal session={detail} timeZone={venue.timeZone} onClose={() => setDetailId(null)} />
      )}
    </>
  )
}

type TimelineProps = {
  groups: { key: string; label: string; sessions: SessionItem[] }[]
  now: Date
  timeZone: string
  onOpen: (id: string) => void
}

/** The full-programme timeline: every session at its start time, with its action. */
function SessionTimeline({ groups, now, timeZone, onOpen }: TimelineProps) {
  return (
    <div className="timeline">
      {groups.map((group) => {
        const first = group.sessions[0]
        const isPast = first.endsAt <= now
        const current = group.sessions.some((session) => isRunning(now, session.startsAt, session.endsAt))
        return (
          <div className={`timeline-group${isPast ? ' is-past' : ''}`} key={group.key}>
            <div className="timeline-time">
              <strong className={current ? 'now' : undefined}>
                {group.label}
                <small>
                  {timeLabel(first.endsAt, timeZone)} · {zoneLabel(first.startsAt, timeZone)}
                </small>
              </strong>
            </div>
            <div className="row g-3">
              {group.sessions.map((session) => (
                <div className="col-md-6" key={session.id}>
                  <div className={`timeline-card${isRunning(now, session.startsAt, session.endsAt) ? ' current' : ''}`}>
                    <span style={{ background: session.roomColor }} />
                    <button type="button" className="timeline-card-body" onClick={() => onOpen(session.id)}>
                      <small>
                        {session.type} · {session.room}
                      </small>
                      <strong>{session.title}</strong>
                    </button>
                    <div className="timeline-card-capacity">
                      <SeatMeter session={session} />
                    </div>
                    <div className="timeline-card-foot">
                      <SessionAction session={session} showMeter={false} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

type MyScheduleProps = {
  sessions: SessionItem[]
  groups: { key: string; label: string; sessions: SessionItem[] }[]
  now: Date
  timeZone: string
  signedIn: boolean
  /** False when there is no Supabase project, so signing in is not an option. */
  canSignIn: boolean
  onOpen: (id: string) => void
  onBrowse: () => void
  onSignIn: () => void
}

/** The visitor's own day, in exactly the same timeline so nothing has to be relearned. */
function MySchedule({ sessions, groups, now, timeZone, signedIn, canSignIn, onOpen, onBrowse, onSignIn }: MyScheduleProps) {
  if (!signedIn) {
    return (
      <div className="materials-empty">
        <h2>Sign in to build your schedule</h2>
        <p>Save the sessions you want to attend and reserve a seat where places are limited.</p>
        {canSignIn ? (
          <button className="magenta-btn" onClick={onSignIn}>
            <Icon name="user" /> Sign in or create an account
          </button>
        ) : (
          <p className="mb-0">
            Accounts need a Supabase project. Add your URL and key to <code>.env</code> to enable them.
          </p>
        )}
      </div>
    )
  }

  if (sessions.length === 0) {
    return (
      <div className="materials-empty">
        <h2>Your schedule is empty</h2>
        <p>Open the full programme and tap “Add to my schedule” on anything you want to attend.</p>
        <button className="schedule-btn" onClick={onBrowse}>
          <Icon name="calendar" /> Browse the programme
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="upcoming-head">
        <h2 className="upcoming-title">My schedule</h2>
        <span className="past-count">
          {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'} saved ·{' '}
          {sessions.filter((session) => session.isEnrolled).length} with a reserved seat
        </span>
      </div>
      <SessionTimeline groups={groups} now={now} timeZone={timeZone} onOpen={onOpen} />
      <p className="schedule-footnote">
        Removing a session with limited seats also releases your place for someone else.
      </p>
    </>
  )
}

type SessionModalProps = {
  session: SessionItem
  timeZone: string
  onClose: () => void
}

function SessionModal({ session, timeZone, onClose }: SessionModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const saved = session.capacity === null ? session.isInPersonalSchedule : session.isEnrolled

  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="event-modal" role="dialog" aria-modal="true" aria-label={session.title}>
        <div className="modal-hero">
          <button className="modal-close" onClick={onClose} aria-label="Close session">
            <Icon name="close" />
          </button>
          <p>{session.type}</p>
          <h2>{session.title}</h2>
          {saved && (
            <span className="modal-saved">
              <Icon name="check" /> {session.capacity === null ? 'In your schedule' : 'Seat reserved'}
            </span>
          )}
        </div>
        <div className="modal-content">
          <div className="row g-3 mb-4">
            <div className="col-6 col-md-3">
              <div className="detail-box">
                <small>STARTS</small>
                <b>{timeLabel(session.startsAt, timeZone)}</b>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="detail-box">
                <small>ENDS</small>
                <b>{timeLabel(session.endsAt, timeZone)}</b>
              </div>
            </div>
            <div className="col-12 col-md-6">
              <div className="detail-box">
                <small>{session.capacity === null ? 'ROOM' : 'ROOM · SEATS'}</small>
                <b>{session.room}</b>
                <SeatMeter session={session} compact />
              </div>
            </div>
          </div>

          <p className="description mb-0">{session.description}</p>

          {session.speaker && (
            <div className="speaker mt-4">
              <small>SPEAKER</small>
              <b>{session.speaker}</b>
            </div>
          )}

          <div className="modal-actions mt-4">
            <SessionAction session={session} variant="full" />
            <button
              className="material-btn"
              onClick={() => {
                onClose()
                // Carries the session along so the materials page opens filtered to it.
                goTo('materials', { session: session.id })
              }}
            >
              <Icon name="slides" /> Materials
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
