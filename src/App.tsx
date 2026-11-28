import { useEffect, useState } from 'react'

type EventItem = {
  id: number
  start: string
  end: string
  title: string
  room: string
  type: string
  description: string
  speaker?: string
}

const events: EventItem[] = [
  { id: 1, start: '09:00', end: '11:00', title: 'Opening keynote: The next digital decade', room: 'BCT1 Aurel', type: 'Main stage', description: 'A bold look at how human creativity and emerging technology will shape the next ten years.', speaker: 'Mira Murati · Technology leader' },
  { id: 2, start: '11:00', end: '12:00', title: 'AI that works for everyone', room: 'Congress Hall', type: 'Breakout', description: 'From ambitious ideas to useful tools: designing AI people can understand, trust and enjoy.', speaker: 'Lena Hoffmann · VP Digital Products' },
  { id: 3, start: '11:00', end: '12:00', title: 'The sustainable network', room: 'G.0.31', type: 'Breakout', description: 'An honest conversation about building faster, smarter and more sustainable infrastructure.', speaker: 'David Okafor · Network Innovation' },
  { id: 4, start: '12:00', end: '13:00', title: 'Lunch & meaningful connections', room: 'BCT2 Canteen Platz', type: 'Community', description: 'Refuel, meet someone new and exchange the idea you cannot stop thinking about.' },
  { id: 5, start: '12:00', end: '13:00', title: 'Designing trust in a digital world', room: 'Congress Hall', type: 'Breakout', description: 'Practical principles for creating digital products that feel transparent, safe and human.', speaker: 'Sofia Weber · Experience Design' },
  { id: 6, start: '12:00', end: '13:00', title: 'Open network lab', room: 'G.0.31', type: 'Workshop', description: 'Drop in, meet our network experts and explore hands-on demos of tomorrow’s connectivity.' },
  { id: 7, start: '13:00', end: '13:45', title: 'Signals from the future', room: 'BCT1 Aurel', type: 'Main stage', description: 'Five signals that reveal where customer expectations, culture and connectivity are heading.', speaker: 'Nora Klein · Futurist' },
  { id: 8, start: '13:00', end: '13:45', title: 'From idea to impact', room: 'Congress Hall', type: 'Panel', description: 'Three founders share what it really takes to turn a promising idea into lasting change.', speaker: 'Hosted by Daniel Kim' },
  { id: 9, start: '14:00', end: '15:00', title: 'Co-create tomorrow', room: 'Innovation Lab', type: 'Workshop', description: 'A hands-on sprint turning the day’s biggest questions into tangible concepts.' },
]

const roomColors: Record<string, string> = {
  'BCT1 Aurel': '#6c63ff',
  'Congress Hall': '#e20074',
  'G.0.31': '#18a37b',
  'BCT2 Canteen Platz': '#f0a000',
  'Innovation Lab': '#1476ff',
}

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function Icon({ name }: { name: 'pin' | 'arrow' | 'close' | 'calendar' | 'user' | 'edit' | 'plus' }) {
  const paths = {
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.7-4 3.4-6 8-6s7.3 2 8 6" /></>,
    edit: <><path d="m14 5 5 5L9 20H4v-5L14 5Z" /><path d="m12 7 5 5" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
  }
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

export default function App() {
  const [now, setNow] = useState(new Date())
  const [selected, setSelected] = useState<EventItem | null>(null)
  const [wholeSchedule, setWholeSchedule] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [adminMode, setAdminMode] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const isEventDay = now.getFullYear() === 2027 && now.getMonth() === 4 && now.getDate() === 12
  const currentMinutes = isEventDay ? now.getHours() * 60 + now.getMinutes() : 11 * 60 + 24
  const current = events.filter((event) => toMinutes(event.start) <= currentMinutes && toMinutes(event.end) > currentMinutes)
  const past = events.filter((event) => toMinutes(event.end) <= currentMinutes)
  const upcoming = events.filter((event) => toMinutes(event.start) > currentMinutes)
  const nextTimes = [...new Set(upcoming.map((event) => event.start))].slice(0, 3)
  const upcomingGroups = nextTimes.map((start) => ({ start, items: upcoming.filter((event) => event.start === start) }))
  const scheduleGroups = [...new Set(events.map((event) => event.start))].map((start) => ({ start, items: events.filter((event) => event.start === start) }))

  const openInfo = () => {
    window.setTimeout(() => document.querySelector('#info')?.scrollIntoView({ behavior: 'smooth' }), 0)
  }

  return (
    <div className="app-shell">
      <header className="app-header sticky-top">
        <div className="container-xl header-inner">
          <button className="brand btn p-0 border-0" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <span className="brand-t">T</span><span className="brand-divider" /><strong className="d-none d-sm-inline">TECH FORWARD</strong>
          </button>
          <nav className="header-nav">
            <button className="nav-link-btn d-none d-sm-inline" onClick={openInfo}>Event info</button>
          </nav>
          <button className="organizer-btn" onClick={() => setAdminOpen(true)}><Icon name="user" /><span className="d-none d-sm-inline">Organizer</span></button>
        </div>
      </header>

          <section className="hero">
            <div className="hero-glow" />
            <div className="container-xl position-relative py-5">
              <div className="event-kicker mb-5"><span>12 MAY 2027</span><i /><span>BRATISLAVA</span><i /><span>ONE DAY. NEW PERSPECTIVES.</span></div>
              <div className="row g-5 align-items-end">
                <div className="col-lg-5">
                  <p className="magenta fw-bold mb-2">Welcome to</p>
                  <h1 className="hero-title">TECH<br /><span>FORWARD</span></h1>
                  <p className="hero-copy mt-4">Ideas move fast. Today, we move together. Your live guide to every conversation, connection and breakthrough.</p>
                </div>
                <div className="col-lg-7">
                  <div className="live-panel">
                    <div className="d-flex align-items-center justify-content-between mb-3">
                      <span className="live-label"><i className="live-dot" /> HAPPENING NOW</span>
                      <span className="demo-time">{isEventDay ? now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Demo · 11:24'}</span>
                    </div>
                    <div className="d-grid gap-2">
                      {current.map((event) => (
                        <button className="live-card" key={event.id} onClick={() => setSelected(event)}>
                          <div className="flex-grow-1">
                            <div className="event-meta magenta">{event.start}—{event.end} <span>·</span> <b>{event.room}</b></div>
                            <h2>{event.title}</h2>
                            <p>{event.description}</p>
                          </div>
                          <span className="round-arrow"><Icon name="arrow" /></span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="schedule-section" id="schedule">
            <div className="container-xl">
              <div className="d-flex justify-content-end mb-5">
                <button
                  className="btn schedule-btn"
                  onClick={() => setWholeSchedule((open) => !open)}
                  aria-expanded={wholeSchedule}
                  aria-controls="schedule-content"
                >
                  <Icon name="calendar" /> {wholeSchedule ? 'Hide whole schedule' : 'See whole schedule'}
                </button>
              </div>

              <div id="schedule-content">
                {!wholeSchedule ? (
                  <>
              {past.length > 0 && (
                <div className="past-section">
                  <div className="past-heading">
                    <div>
                      <p className="eyebrow">YOUR DAY, SO FAR</p>
                      <h2 className="past-title">Earlier today</h2>
                    </div>
                    <span className="past-count">
                      {past.length} completed {past.length === 1 ? 'session' : 'sessions'}
                    </span>
                  </div>

                  <div className="d-grid gap-2">
                    {past.map((event) => (
                      <button
                        className="past-row"
                        key={event.id}
                        onClick={() => setSelected(event)}
                      >
                        <b>{event.start}—{event.end}</b>
                        <strong>{event.title}</strong>
                        <span><Icon name="pin" />{event.room}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <h2 className="upcoming-title">Coming up next</h2>
              <div className="upcoming-list">
                {upcomingGroups.map((group) => (
                  <div className="time-group" key={group.start}>
                    <div className="time-heading">
                      <strong>{group.start}</strong>
                      <small>
                        {group.items.length}{' '}
                        {group.items.length === 1 ? 'activity' : 'activities'}
                      </small>
                    </div>
                    <div className="row g-3 flex-grow-1">
                      {group.items.map((event) => (
                        <div className="col-lg-4" key={event.id}>
                          <button
                            className="upcoming-card h-100"
                            onClick={() => setSelected(event)}
                          >
                            <span
                              className="room-accent"
                              style={{ backgroundColor: roomColors[event.room] }}
                            />
                            <div className="p-4 d-flex flex-column h-100">
                              <div className="d-flex justify-content-between gap-2 mb-4">
                                <span className="type-pill">{event.type}</span>
                                <span className="room-label">
                                  <Icon name="pin" />{event.room}
                                </span>
                              </div>
                              <div className="d-flex align-items-end justify-content-between gap-3 mt-auto">
                                <h3>{event.title}</h3>
                                <Icon name="arrow" />
                              </div>
                            </div>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
                  </>
                ) : (
                <div className="whole-schedule">
          <div className="schedule-container">
            <p className="eyebrow">12 MAY 2027 · YOUR DAY</p>
            <h2 className="section-title">Full programme</h2>
            <p className="text-secondary mt-3 mb-5">Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p>
            <div className="timeline">
              {scheduleGroups.map((group) => {
                const isPast = group.items.every((event) => toMinutes(event.end) <= currentMinutes)
                const isNow = group.items.some((event) => toMinutes(event.start) <= currentMinutes && toMinutes(event.end) > currentMinutes)
                return (
                  <div className={`timeline-group ${isPast ? 'is-past' : ''}`} key={group.start}>
                    <div className="timeline-time">
                      <strong className={isNow ? 'now' : ''}>
                        <span>{group.start}</span>
                        {isNow && <small>NOW</small>}
                        {isPast && <small>FINISHED</small>}
                      </strong>
                    </div>
                    <div className="row g-2 flex-grow-1">
                      {group.items.map((event) => {
                        const eventIsPast = toMinutes(event.end) <= currentMinutes
                        return (
                          <div className={group.items.length > 1 ? 'col-lg-6' : 'col-12'} key={event.id}>
                            <button
                              className={`timeline-card ${isNow && !eventIsPast ? 'current' : ''}`}
                              onClick={eventIsPast ? undefined : () => setSelected(event)}
                              disabled={eventIsPast}
                            >
                              <span style={{ backgroundColor: eventIsPast ? '#bcbcc2' : roomColors[event.room] }} />
                              <div><small>{event.start}—{event.end} · {event.room} · {event.type}</small><strong>{event.title}</strong></div>
                              {!eventIsPast && <Icon name="arrow" />}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
                </div>
                )}
              </div>
            </div>
          </section>
          <section className="info-strip" id="info">
            <div className="container-xl"><div className="row align-items-center g-4"><div className="col-lg"><p className="eyebrow text-white-50">NEED A HAND?</p><h2>Everything you need. Right here.</h2><p>Find your room, connect to Wi-Fi or speak to our event crew at the welcome desk.</p></div><div className="col-lg-auto d-flex flex-wrap gap-2"><div className="info-chip"><small>WI-FI</small><b>TechForward_Guest</b></div><div className="info-chip"><small>HASHTAG</small><b>#TechForward27</b></div></div></div></div>
          </section>

      <footer><div className="container-xl d-flex justify-content-between flex-wrap gap-2"><span>© 2027 Deutsche Telekom AG</span><span>Life is for sharing.</span></div></footer>

      {selected && (
        <div className="modal-layer" onMouseDown={(e) => e.target === e.currentTarget && setSelected(null)}>
          <div className="event-modal">
            <div className="modal-hero"><button className="modal-close" onClick={() => setSelected(null)}><Icon name="close" /></button><p>{selected.type}</p><h2>{selected.title}</h2></div>
            <div className="modal-content">
              <div className="row g-3 mb-4"><div className="col-6"><div className="detail-box"><small>TIME</small><b>{selected.start}—{selected.end}</b></div></div><div className="col-6"><div className="detail-box"><small>LOCATION</small><b>{selected.room}</b></div></div></div>
              <p className="description">{selected.description}</p>
              {selected.speaker && <div className="speaker"><small>FEATURING</small><b>{selected.speaker}</b></div>}
              {/* <button className="btn magenta-btn w-100 mt-4"><Icon name="calendar" /> Add to my calendar</button> */}            </div>
          </div>
        </div>
      )}

      {adminOpen && (
        <div className="modal-layer" onMouseDown={(e) => e.target === e.currentTarget && setAdminOpen(false)}>
          {!adminMode ? (
            <div className="login-modal"><button className="modal-close dark" onClick={() => setAdminOpen(false)}><Icon name="close" /></button><p className="eyebrow">TECH FORWARD</p><h2>Organizer access</h2><label>Email address</label><input className="form-control" defaultValue="organizer@telekom.com" /><label>Password</label><input className="form-control" type="password" defaultValue="password" /><button className="btn magenta-btn w-100 mt-4" onClick={() => setAdminMode(true)}>Continue to dashboard</button><small className="d-block text-center text-secondary mt-3">Prototype access — use the prefilled demo details.</small></div>
          ) : (
            <div className="admin-modal"><div className="admin-head"><div><p className="eyebrow mb-0">EVENT CONTROL</p><h2>Schedule manager</h2></div><button className="modal-close dark position-static" onClick={() => setAdminOpen(false)}><Icon name="close" /></button></div><div className="admin-body"><div className="d-flex justify-content-between mb-4"><div><b>12 May 2027</b><small className="d-block text-secondary">{events.length} sessions published</small></div><button className="btn magenta-btn"><Icon name="plus" /> Add session</button></div><div className="d-grid gap-2">{events.map((event) => <div className="admin-row" key={event.id}><b>{event.start}</b><span><strong>{event.title}</strong><small>{event.room} · {event.type}</small></span><button><Icon name="edit" /></button></div>)}</div></div></div>
          )}
        </div>
      )}
    </div>
  )
}
