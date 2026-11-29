import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import {
  deleteAnnouncement,
  deleteMaterial,
  deleteRoom,
  deleteSession,
  deleteSessionType,
  fetchAdminData,
  materialFileName,
  previewUrlFor,
  saveAnnouncement,
  saveEvent,
  saveMaterial,
  saveRoom,
  saveSession,
  saveSessionType,
  uploadMaterialFile,
  type AdminAnnouncement,
  type AdminData,
  type AdminMaterial,
  type AdminSession,
} from '../data/adminStore'
import { announcementSetupSql, announcementToneOrder, announcementTones } from '../data/announcementData'
import { eventSlug, supabaseSqlEditorUrl } from '../lib/supabase'
import { materialActionHref, materialActionTarget, materialKinds, materialKindOrder } from '../data/materialData'
import { dayMonthLabel, timeLabel } from '../data/schedule'
import { useEventGuide } from '../hooks/useEventGuide'
import { showSchedule } from '../hooks/useHashRoute'

type AdminPageProps = {
  organizerEmail: string | null
  onSignOut: () => void
}

type Tab = 'programme' | 'materials' | 'announcement' | 'event'

type Feedback = { tone: 'ok' | 'error'; message: string } | null

const emptySession = (timeZone: string, data: AdminData | null): AdminSession => {
  const last = data?.sessions[data.sessions.length - 1]
  const base = last?.endsAt ?? new Date().toISOString().slice(0, 16)
  // Default to a one-hour slot after whatever is already there.
  const start = new Date(`${base}:00`)
  const end = new Date(start.getTime() + 60 * 60 * 1000)
  const toLocal = (date: Date) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(date)
    const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '00'
    return `${read('year')}-${read('month')}-${read('day')}T${read('hour')}:${read('minute')}`
  }
  return {
    id: '',
    title: '',
    description: '',
    speaker: '',
    roomId: data?.rooms[0]?.id ?? '',
    typeId: data?.sessionTypes[0]?.id ?? '',
    startsAt: toLocal(start),
    endsAt: toLocal(end),
    capacity: null,
    enrolledCount: 0,
    isPublished: true,
  }
}

const emptyMaterial = (sessionId: string, sortOrder: number): AdminMaterial => ({
  id: '',
  sessionId,
  title: '',
  description: '',
  kind: 'slides',
  storagePath: '',
  previewPath: '',
  externalUrl: '',
  sizeLabel: '',
  sortOrder,
  isPublished: true,
})

const emptyAnnouncement = (): AdminAnnouncement => ({
  id: '',
  message: '',
  tone: 'info',
  expiresAt: '',
  isPublished: true,
  expiresAtIso: null,
})

/** The exact statement the organiser must run to unlock this account. */
const adminBootstrapSql = (email: string | null) =>
  `insert into public.admin_users (user_id)\nselect id from auth.users where email = '${
    email ?? 'organizer@example.com'
  }'\non conflict (user_id) do nothing;`

export function AdminPage({ organizerEmail, onSignOut }: AdminPageProps) {
  const { refresh: refreshGuide } = useEventGuide()
  const [data, setData] = useState<AdminData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('programme')
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [busy, setBusy] = useState(false)
  const [editingSession, setEditingSession] = useState<AdminSession | null>(null)
  const [editingMaterial, setEditingMaterial] = useState<AdminMaterial | null>(null)
  const [editingAnnouncement, setEditingAnnouncement] = useState<AdminAnnouncement | null>(null)

  useEffect(() => {
    if (tab !== 'programme' || !editingSession) return
    document.getElementById('session-edit-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [tab, editingSession?.id])

  const load = async () => {
    setLoading(true)
    const result = await fetchAdminData(eventSlug)
    setData(result.data)
    setLoadError(result.error)
    setLoading(false)
  }

  useEffect(() => {
    void load()
  }, [])

  const timeZone = data?.event.timezone ?? 'UTC'

  const sessionsById = useMemo(() => new Map((data?.sessions ?? []).map((session) => [session.id, session])), [data])

  const run = async (action: () => Promise<{ error: string | null }>, success: string) => {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (result.error) {
      setFeedback({ tone: 'error', message: result.error })
      return false
    }
    setFeedback({ tone: 'ok', message: success })
    // The visitor pages read a separate, shared guide; without this a save
    // would stay invisible until the browser was reloaded.
    await Promise.all([load(), refreshGuide()])
    return true
  }

  if (loading && !data) {
    return (
      <section className="admin-section">
        <div className="container-xl">
          <div className="admin-empty">Loading the programme…</div>
        </div>
      </section>
    )
  }

  if (loadError || !data) {
    return (
      <section className="admin-section">
        <div className="container-xl">
          <div className="admin-guard">
            <Icon name="document" />
            <h2>The admin view needs a database</h2>
            <p>{loadError ?? 'The event could not be loaded.'}</p>
            <p className="admin-field-hint">
              Run <code>supabase/schema.sql</code> in your Supabase project, create an organiser account under
              Authentication → Users, then reload this page.
            </p>
            <div className="d-flex gap-2">
              <button className="schedule-btn" onClick={() => void load()}>
                Try again <Icon name="arrow" />
              </button>
              <button className="schedule-btn" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </section>
    )
  }

  /*
    Signed in but not listed in `public.admin_users`: every write would come back
    as 42501 from RLS. Better to say so here, with the exact SQL that fixes it,
    than to let the organiser discover it by losing an edit.
  */
  if (!data.isAdmin) {
    return (
      <section className="admin-section">
        <div className="container-xl">
          <div className="admin-guard">
            <Icon name="user" />
            <h2>This account cannot edit the programme</h2>
            <p>
              You are signed in as <b>{organizerEmail}</b>, but the account is not listed in{' '}
              <code>public.admin_users</code>. Visitors keep read-only access until the organiser adds it.
            </p>
            <div className="admin-sql-card">
              <p className="eyebrow mb-2">Run this once in the Supabase SQL editor</p>
              <pre className="admin-setup-sql">{adminBootstrapSql(organizerEmail)}</pre>
            </div>
            <div className="d-flex gap-2 flex-wrap">
              <button className="schedule-btn" onClick={() => void load()}>
                Check again <Icon name="arrow" />
              </button>
              {supabaseSqlEditorUrl && (
                <a className="schedule-btn" href={supabaseSqlEditorUrl} target="_blank" rel="noreferrer">
                  Open SQL editor <Icon name="external" />
                </a>
              )}
              <button className="schedule-btn" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const publishedCount = data.sessions.filter((session) => session.isPublished).length

  return (
    <>
      <section className="materials-hero">
        <div className="hero-glow" />
        <div className="container-xl position-relative pt-5">
          <div className="event-kicker">
            <span className="magenta">ORGANIZER</span>
            <i />
            <span>{data.event.city.toUpperCase()}</span>
            <i />
            <span>{publishedCount} PUBLISHED SESSIONS</span>
            <i />
            <span>{data.materials.length} MATERIALS</span>
          </div>

          <div className="row g-5 align-items-end mt-4">
            <div className="col-lg-8">
              <h1 className="hero-title">
                Edit <span>{data.event.name}</span>
              </h1>
              <p className="hero-copy mt-4">
                Changes are saved to Supabase and appear on the visitor pages immediately. Times are entered and shown in{' '}
                {data.event.city} time ({data.event.timezone}).
              </p>
              <div className="hero-actions">
                <button className="hero-cta" onClick={showSchedule}>
                  See the visitor view <Icon name="arrow" />
                </button>
              </div>
            </div>
            <div className="col-lg-4">
              <div className="materials-stats">
                <div>
                  <b>{data.sessions.length}</b>
                  <small>SESSIONS</small>
                </div>
                <div>
                  <b>{data.rooms.length}</b>
                  <small>ROOMS</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="admin-section">
        <div className="container-xl">
          <div className="admin-toolbar">
            <div>
              <p className="eyebrow mb-1">SIGNED IN</p>
              <p className="mb-0 fw-bold small">{organizerEmail}</p>
            </div>
            <div className="admin-toolbar-actions">
              <button className="material-btn" onClick={onSignOut}>
                <Icon name="user" /> Sign out
              </button>
            </div>
          </div>

          {feedback && (
            <div className={`admin-feedback ${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
              <Icon name={feedback.tone === 'ok' ? 'download' : 'close'} />
              {feedback.message}
              <button onClick={() => setFeedback(null)} aria-label="Dismiss">
                <Icon name="close" />
              </button>
            </div>
          )}

          <div className="admin-tabs" role="tablist">
            {(
              [
                { id: 'programme', label: 'Programme', icon: 'calendar' },
                { id: 'materials', label: 'Materials', icon: 'slides' },
                { id: 'announcement', label: 'Announcement', icon: 'bell' },
                { id: 'event', label: 'Event & rooms', icon: 'pin' },
              ] as const
            ).map((entry) => (
              <button
                key={entry.id}
                role="tab"
                aria-selected={tab === entry.id}
                className={`admin-tab${tab === entry.id ? ' active' : ''}`}
                onClick={() => setTab(entry.id)}
              >
                <Icon name={entry.icon} />
                {entry.label}
              </button>
            ))}
          </div>

          {tab === 'programme' && (
            <div className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Programme</h2>
                  <p>Sessions are ordered by their start time on the visitor pages.</p>
                </div>
                <button className="material-btn primary" onClick={() => setEditingSession(emptySession(timeZone, data))}>
                  <Icon name="plus" /> New session
                </button>
              </div>

              {editingSession && (
                <div id="session-edit-form" style={{ scrollMarginTop: 100 }}>
                  <SessionForm
                    session={editingSession}
                    data={data}
                    busy={busy}
                    onChange={setEditingSession}
                    onCancel={() => setEditingSession(null)}
                    onSave={async () => {
                      const saved = await run(
                        () => saveSession(editingSession, data.event.id, data.event.timezone),
                        editingSession.id ? 'Session updated.' : 'Session added to the programme.',
                      )
                      if (saved) setEditingSession(null)
                    }}
                  />
                </div>
              )}

              <div className="admin-list">
                {data.sessions.length === 0 && <div className="admin-empty">No sessions yet. Add the first one.</div>}
                {data.sessions.map((session) => (
                  <div className="admin-item" key={session.id}>
                    <span className="admin-item-accent" style={{ background: roomColor(data, session.roomId) }} />
                    <div className="admin-item-body">
                      <strong>{session.title || 'Untitled session'}</strong>
                      <small>
                        {timeLabel(new Date(session.startsAt), timeZone)} – {timeLabel(new Date(session.endsAt), timeZone)} ·{' '}
                        {roomName(data, session.roomId)} · {typeName(data, session.typeId)}
                        {!session.isPublished && <span className="admin-badge draft ms-2">Draft</span>}
                      </small>
                      <span className={`admin-seat-tag${seatsFull(session) ? ' full' : ''}`}>
                        {session.capacity === null
                          ? 'Unlimited seats'
                          : `${session.enrolledCount} / ${session.capacity} seats taken`}
                      </span>
                    </div>
                    <div className="admin-item-actions">
                      <button
                        className="admin-icon-btn"
                        aria-label={`Edit ${session.title}`}
                        onClick={() => setEditingSession(session)}
                      >
                        <Icon name="edit" />
                      </button>
                      <button
                        className="admin-icon-btn danger"
                        aria-label={`Delete ${session.title}`}
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Delete "${session.title}" and its materials?`)) return
                          void run(() => deleteSession(session.id), 'Session deleted.')
                        }}
                      >
                        <Icon name="close" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'materials' && (
            <div className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <h2>Materials</h2>
                  <p>Upload a file, or point a material at an external link.</p>
                </div>
                <button
                  className="material-btn primary"
                  onClick={() => setEditingMaterial(emptyMaterial(data.sessions[0]?.id ?? '', data.materials.length))}
                >
                  <Icon name="plus" /> New material
                </button>
              </div>

              {editingMaterial && (
                <MaterialForm
                  material={editingMaterial}
                  data={data}
                  busy={busy}
                  onChange={setEditingMaterial}
                  onCancel={() => setEditingMaterial(null)}
                  onSave={async () => {
                    const saved = await run(
                      () => saveMaterial(editingMaterial, data.event.id),
                      editingMaterial.id ? 'Material updated.' : 'Material published.',
                    )
                    if (saved) setEditingMaterial(null)
                  }}
                />
              )}

              <div className="admin-list">
                {data.materials.length === 0 && <div className="admin-empty">No materials yet.</div>}
                {data.materials.map((material) => {
                  const session = sessionsById.get(material.sessionId)
                  // Files are downloaded now; only link materials open a destination.
                  const action = material.storagePath ? 'download' : 'view'
                  const href = materialActionHref(action, {
                    id: material.id,
                    lectureId: material.sessionId,
                    title: material.title,
                    description: material.description,
                    kind: material.kind,
                    fileUrl: previewUrlFor(material.storagePath) ?? undefined,
                    url: material.externalUrl || undefined,
                    file: materialFileName(material.storagePath) || undefined,
                    size: material.sizeLabel || undefined,
                  })
                  return (
                    <div className="admin-item" key={material.id}>
                      <span className="admin-item-accent" style={{ background: roomColor(data, session?.roomId ?? '') }} />
                      <div className="admin-item-body">
                        <strong>{material.title || 'Untitled material'}</strong>
                        <small>
                          {materialKinds[material.kind].label}
                          {' · '}
                          {session?.title ?? 'No session'}
                          {material.sizeLabel && ` · ${material.sizeLabel}`}
                          {!material.isPublished && <span className="admin-badge draft ms-2">Draft</span>}
                        </small>
                      </div>
                      <div className="admin-item-actions">
                        {href && (
                          <a
                            className="admin-icon-btn"
                            href={href}
                            target={materialActionTarget(href)}
                            rel="noopener noreferrer"
                            aria-label={`Open ${material.title}`}
                          >
                            <Icon name="external" />
                          </a>
                        )}
                        <button
                          className="admin-icon-btn"
                          aria-label={`Edit ${material.title}`}
                          onClick={() => setEditingMaterial(material)}
                        >
                          <Icon name="edit" />
                        </button>
                        <button
                          className="admin-icon-btn danger"
                          aria-label={`Delete ${material.title}`}
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm(`Delete "${material.title}"?`)) return
                            void run(() => deleteMaterial(material), 'Material deleted.')
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {tab === 'announcement' &&
            (data.announcementsError ? (
              <div className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>Announcement</h2>
                    <p>The announcements could not be read just now. The programme is not affected.</p>
                  </div>
                </div>
                <div className="admin-empty">{data.announcementsError}</div>
                <div className="admin-setup-actions">
                  <button className="material-btn primary" onClick={() => void load()}>
                    <Icon name="arrow" /> Try again
                  </button>
                </div>
              </div>
            ) : !data.announcementsReady ? (
              <AnnouncementSetup onDone={() => void load()} />
            ) : (
              <div className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>Announcement</h2>
                    <p>
                      A short notice visitors see on top of every page for ten seconds. Use it for last-minute
                      changes, like a lecture moving to another room.
                    </p>
                  </div>
                  <button className="material-btn primary" onClick={() => setEditingAnnouncement(emptyAnnouncement())}>
                    <Icon name="plus" /> New announcement
                  </button>
                </div>

                {editingAnnouncement && (
                  <AnnouncementForm
                    announcement={editingAnnouncement}
                    timeZone={timeZone}
                    busy={busy}
                    onChange={setEditingAnnouncement}
                    onCancel={() => setEditingAnnouncement(null)}
                    onSave={async () => {
                      const saved = await run(
                        () => saveAnnouncement(editingAnnouncement, data.event.id, data.event.timezone),
                        editingAnnouncement.id ? 'Announcement updated.' : 'Announcement is live for visitors.',
                      )
                      if (saved) setEditingAnnouncement(null)
                    }}
                  />
                )}

                <div className="admin-list">
                  {data.announcements.length === 0 && (
                    <div className="admin-empty">No announcements yet. Visitors see nothing extra.</div>
                  )}
                  {data.announcements.map((announcement) => (
                    <div className="admin-item" key={announcement.id}>
                      <span
                        className="admin-item-accent"
                        style={{ background: announcement.tone === 'alert' ? '#e20074' : '#17171a' }}
                      />
                      <div className="admin-item-body">
                        <strong>{announcement.message}</strong>
                        <small>
                          {announcementTones[announcement.tone].label}
                          {' · '}
                          {announcement.expiresAtIso
                            ? `hides ${dayMonthLabel(new Date(announcement.expiresAtIso), timeZone)}, ${timeLabel(new Date(announcement.expiresAtIso), timeZone)}`
                            : 'stays until you unpublish it'}
                          {!announcement.isPublished && <span className="admin-badge draft ms-2">Draft</span>}
                          {announcement.isPublished &&
                            announcement.expiresAtIso &&
                            new Date(announcement.expiresAtIso) <= new Date() && (
                              <span className="admin-badge ms-2">Expired</span>
                            )}
                        </small>
                      </div>
                      <div className="admin-item-actions">
                        <button
                          className="admin-icon-btn"
                          aria-label="Edit announcement"
                          onClick={() => setEditingAnnouncement(announcement)}
                        >
                          <Icon name="edit" />
                        </button>
                        <button
                          className="admin-icon-btn danger"
                          aria-label="Delete announcement"
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm('Delete this announcement?')) return
                            void run(() => deleteAnnouncement(announcement.id), 'Announcement deleted.')
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

          {tab === 'event' && (
            <>
              <div className="admin-panel mb-4">
                <div className="admin-panel-head">
                  <div>
                    <h2>Event</h2>
                    <p>The timezone decides how every time is shown to visitors.</p>
                  </div>
                </div>
                <EventForm
                  data={data}
                  busy={busy}
                  onChange={setData}
                  onSave={() => run(() => saveEvent(data.event, data), 'Event saved.')}
                />
              </div>

              <div className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <h2>Rooms & session types</h2>
                    <p>Two separate lists: the rooms sessions happen in, and the formats they use.</p>
                  </div>
                </div>
                <RoomAndTypeEditor data={data} busy={busy} run={run} />
              </div>
            </>
          )}
        </div>
      </section>
    </>
  )
}

const roomName = (data: AdminData, id: string) => data.rooms.find((room) => room.id === id)?.name ?? 'No room'
const roomColor = (data: AdminData, id: string) => data.rooms.find((room) => room.id === id)?.color ?? '#c4c4c9'
const typeName = (data: AdminData, id: string) => data.sessionTypes.find((type) => type.id === id)?.name ?? 'No type'
/** The trigger rejects a new seat at `enrolledCount >= capacity`, so this must match. */
const seatsFull = (session: AdminSession) =>
  session.capacity !== null && session.enrolledCount >= session.capacity

type SessionFormProps = {
  session: AdminSession
  data: AdminData
  busy: boolean
  onChange: (session: AdminSession) => void
  onCancel: () => void
  onSave: () => void
}

function SessionForm({ session, data, busy, onChange, onCancel, onSave }: SessionFormProps) {
  const patch = (values: Partial<AdminSession>) => onChange({ ...session, ...values })

  return (
    <form
      className="admin-form mb-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <div className="admin-field-row">
        <label className="admin-field">
          <span>Title</span>
          <input className="form-control" value={session.title} onChange={(event) => patch({ title: event.target.value })} required />
        </label>
        <label className="admin-field">
          <span>Speaker</span>
          <input className="form-control" value={session.speaker} onChange={(event) => patch({ speaker: event.target.value })} />
        </label>
      </div>

      <label className="admin-field">
        <span>Description</span>
        <textarea value={session.description} onChange={(event) => patch({ description: event.target.value })} />
      </label>

      <div className="admin-field-row">
        <label className="admin-field">
          <span>Starts</span>
          <input
            className="form-control"
            type="datetime-local"
            value={session.startsAt}
            onChange={(event) => patch({ startsAt: event.target.value })}
            required
          />
        </label>
        <label className="admin-field">
          <span>Ends</span>
          <input
            className="form-control"
            type="datetime-local"
            value={session.endsAt}
            onChange={(event) => patch({ endsAt: event.target.value })}
            required
          />
        </label>
        <label className="admin-field">
          <span>Room</span>
          <select className="form-select" value={session.roomId} onChange={(event) => patch({ roomId: event.target.value })}>
            <option value="">No room</option>
            {data.rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Type</span>
          <select className="form-select" value={session.typeId} onChange={(event) => patch({ typeId: event.target.value })}>
            <option value="">No type</option>
            {data.sessionTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Capacity</span>
          <input
            className="form-control"
            type="number"
            min={1}
            step={1}
            placeholder="Unlimited"
            value={session.capacity ?? ''}
            onChange={(event) =>
              patch({ capacity: event.target.value.trim() === '' ? null : Number(event.target.value) })
            }
          />
          <small className="admin-field-hint">
            {session.capacity === null
              ? 'Empty = unlimited seats: the session only goes into a personal schedule.'
              : session.enrolledCount > 0
                ? `${session.enrolledCount} seat${session.enrolledCount === 1 ? '' : 's'} already taken — a smaller number blocks new reservations.`
                : 'Visitors reserve a seat and get the session in their schedule in one step.'}
          </small>
        </label>
      </div>

      <label className="admin-check">
        <input type="checkbox" checked={session.isPublished} onChange={(event) => patch({ isPublished: event.target.checked })} />
        Published — visible to visitors
      </label>

      <div className="admin-form-actions">
        <button type="button" className="material-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="material-btn primary" disabled={busy}>
          {busy ? 'Saving…' : session.id ? 'Save session' : 'Add session'}
        </button>
      </div>
    </form>
  )
}

type MaterialFormProps = {
  material: AdminMaterial
  data: AdminData
  busy: boolean
  onChange: (material: AdminMaterial) => void
  onCancel: () => void
  onSave: () => void
}

function MaterialForm({ material, data, busy, onChange, onCancel, onSave }: MaterialFormProps) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const patch = (values: Partial<AdminMaterial>) => onChange({ ...material, ...values })

  const upload = async (file: File, target: 'storagePath' | 'previewPath') => {
    setUploading(true)
    setUploadError(null)
    const result = await uploadMaterialFile(file, data.event.id)
    setUploading(false)
    if (result.error || !result.path) {
      setUploadError(result.error ?? 'The upload failed.')
      return
    }
    patch({ [target]: result.path, sizeLabel: material.sizeLabel || formatSize(file.size) } as Partial<AdminMaterial>)
  }

  return (
    <form
      className="admin-form mb-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <div className="admin-field-row">
        <label className="admin-field">
          <span>Title</span>
          <input className="form-control" value={material.title} onChange={(event) => patch({ title: event.target.value })} required />
        </label>
        <label className="admin-field">
          <span>Kind</span>
          <select
            className="form-select"
            value={material.kind}
            onChange={(event) => patch({ kind: event.target.value as AdminMaterial['kind'] })}
          >
            {materialKindOrder.map((kind) => (
              <option key={kind} value={kind}>
                {materialKinds[kind].label}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Session</span>
          <select className="form-select" value={material.sessionId} onChange={(event) => patch({ sessionId: event.target.value })}>
            <option value="">Not tied to a session</option>
            {data.sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="admin-field">
        <span>Description</span>
        <textarea value={material.description} onChange={(event) => patch({ description: event.target.value })} />
      </label>

      <div className="admin-field-row">
        <div className="admin-field">
          <span>File (upload)</span>
          <input
            className="form-control"
            type="file"
            disabled={uploading}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void upload(file, 'storagePath')
            }}
          />
          {material.storagePath && <small className="admin-field-hint">{materialFileName(material.storagePath)}</small>}
        </div>
        <div className="admin-field">
          <span>Preview file (optional)</span>
          <input
            className="form-control"
            type="file"
            disabled={uploading}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void upload(file, 'previewPath')
            }}
          />
          {material.previewPath && <small className="admin-field-hint">{materialFileName(material.previewPath)}</small>}
        </div>
        <label className="admin-field">
          <span>External link</span>
          <input
            className="form-control"
            type="url"
            placeholder="https://…"
            value={material.externalUrl}
            onChange={(event) => patch({ externalUrl: event.target.value })}
          />
          <small className="admin-field-hint">Used by “Link” materials. Same-site paths also work.</small>
        </label>
        <label className="admin-field">
          <span>Size label</span>
          <input
            className="form-control"
            placeholder="12.4 MB"
            value={material.sizeLabel}
            onChange={(event) => patch({ sizeLabel: event.target.value })}
          />
        </label>
      </div>

      {uploading && <p className="admin-field-hint">Uploading…</p>}
      {uploadError && (
        <p className="login-error" role="alert">
          {uploadError}
        </p>
      )}

      <label className="admin-check">
        <input type="checkbox" checked={material.isPublished} onChange={(event) => patch({ isPublished: event.target.checked })} />
        Published — visible to visitors
      </label>

      <div className="admin-form-actions">
        <button type="button" className="material-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="material-btn primary" disabled={busy || uploading}>
          {busy ? 'Saving…' : material.id ? 'Save material' : 'Add material'}
        </button>
      </div>
    </form>
  )
}

/**
 * Shown instead of the form on deployments whose database was created before
 * announcements existed. The organiser gets the exact SQL and a link to the
 * project's SQL editor rather than a raw PostgREST error.
 */
function AnnouncementSetup({ onDone }: { onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  const [checking, setChecking] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(announcementSetupSql)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      // Clipboard can be blocked (insecure origin); the SQL stays selectable.
      setCopied(false)
    }
  }

  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <div>
          <h2>One quick setup step</h2>
          <p>
            Everything is built — the database just needs one small table for announcements. It takes under a
            minute, and nothing else on this page is affected.
          </p>
        </div>
      </div>

      <ol className="admin-setup-steps">
        <li>
          Copy the SQL below
          <span className="admin-setup-actions">
            <button className="material-btn" onClick={() => void copy()}>
              <Icon name={copied ? 'check' : 'document'} /> {copied ? 'Copied' : 'Copy SQL'}
            </button>
            {supabaseSqlEditorUrl && (
              <a className="material-btn" href={supabaseSqlEditorUrl} target="_blank" rel="noreferrer">
                <Icon name="external" /> Open SQL Editor
              </a>
            )}
          </span>
        </li>
        <li>
          Paste it into <b>Supabase → SQL Editor</b> and press <b>Run</b>. It only adds the missing table, so your
          programme and materials stay exactly as they are.
        </li>
        <li>
          Come back here and press <b>Check again</b>.
          <span className="admin-setup-actions">
            <button
              className="material-btn primary"
              disabled={checking}
              onClick={async () => {
                setChecking(true)
                await onDone()
                setChecking(false)
              }}
            >
              {checking ? 'Checking…' : 'Check again'}
            </button>
          </span>
        </li>
      </ol>

      <pre className="admin-setup-sql" aria-label="SQL to create the announcements table">
        <code>{announcementSetupSql}</code>
      </pre>
    </div>
  )
}

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

type AnnouncementFormProps = {
  announcement: AdminAnnouncement
  timeZone: string
  busy: boolean
  onChange: (announcement: AdminAnnouncement) => void
  onCancel: () => void
  onSave: () => void
}

function AnnouncementForm({ announcement, timeZone, busy, onChange, onCancel, onSave }: AnnouncementFormProps) {
  const patch = (values: Partial<AdminAnnouncement>) => onChange({ ...announcement, ...values })
  const remaining = announcement.message.trim().length

  return (
    <form
      className="admin-form mb-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <label className="admin-field">
        <span>Message</span>
        <textarea
          value={announcement.message}
          onChange={(event) => patch({ message: event.target.value })}
          placeholder="The 13:00 keynote moved to Congress Hall."
          rows={3}
          maxLength={280}
          required
        />
        <small className="admin-field-hint">{280 - remaining} characters left. Keep it to one or two sentences.</small>
      </label>

      <div className="admin-field-row">
        <label className="admin-field">
          <span>Style</span>
          <select
            className="form-select"
            value={announcement.tone}
            onChange={(event) => patch({ tone: event.target.value as AdminAnnouncement['tone'] })}
          >
            {announcementToneOrder.map((tone) => (
              <option key={tone} value={tone}>
                {announcementTones[tone].label}
              </option>
            ))}
          </select>
          <small className="admin-field-hint">{announcementTones[announcement.tone].hint}</small>
        </label>
        <label className="admin-field">
          <span>Hide after (optional)</span>
          <input
            className="form-control"
            type="datetime-local"
            value={announcement.expiresAt}
            onChange={(event) => patch({ expiresAt: event.target.value })}
          />
          <small className="admin-field-hint">
            In {timeZone} time. Empty means it stays until you unpublish it.
          </small>
        </label>
      </div>

      <label className="admin-check">
        <input type="checkbox" checked={announcement.isPublished} onChange={(event) => patch({ isPublished: event.target.checked })} />
        Published — visitors see it right away
      </label>

      <div className="admin-form-actions">
        <button type="button" className="material-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="material-btn primary" disabled={busy}>
          {busy ? 'Saving…' : announcement.id ? 'Save announcement' : 'Publish announcement'}
        </button>
      </div>
    </form>
  )
}

type EventFormProps = {
  data: AdminData
  busy: boolean
  onChange: (data: AdminData) => void
  onSave: () => void
}

function EventForm({ data, busy, onChange, onSave }: EventFormProps) {
  const { event } = data
  const patch = (values: Partial<AdminData['event']>) => onChange({ ...data, event: { ...event, ...values } })

  return (
    <form
      className="admin-form"
      onSubmit={(formEvent) => {
        formEvent.preventDefault()
        onSave()
      }}
    >
      <div className="admin-field-row">
        <label className="admin-field">
          <span>Name</span>
          <input className="form-control" value={event.name} onChange={(value) => patch({ name: value.target.value })} required />
        </label>
        <label className="admin-field">
          <span>City</span>
          <input className="form-control" value={event.city} onChange={(value) => patch({ city: value.target.value })} required />
        </label>
        <label className="admin-field">
          <span>Timezone</span>
          <input
            className="form-control"
            value={event.timezone}
            onChange={(value) => patch({ timezone: value.target.value })}
            required
          />
          <small className="admin-field-hint">IANA name, e.g. Europe/Bratislava or Asia/Tokyo.</small>
        </label>
      </div>

      <label className="admin-field">
        <span>Tagline</span>
        <input className="form-control" value={event.tagline} onChange={(value) => patch({ tagline: value.target.value })} />
      </label>

      <div className="admin-field-row">
        <label className="admin-field">
          <span>Starts on</span>
          <input className="form-control" type="date" value={event.startsOn} onChange={(value) => patch({ startsOn: value.target.value })} />
        </label>
        <label className="admin-field">
          <span>Ends on</span>
          <input className="form-control" type="date" value={event.endsOn} onChange={(value) => patch({ endsOn: value.target.value })} />
        </label>
      </div>

      <label className="admin-check">
        <input type="checkbox" checked={event.isPublished} onChange={(value) => patch({ isPublished: value.target.checked })} />
        Published — the event is live
      </label>

      <div className="admin-form-actions">
        <button type="submit" className="material-btn primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save event'}
        </button>
      </div>
    </form>
  )
}

type RoomAndTypeEditorProps = {
  data: AdminData
  busy: boolean
  run: (action: () => Promise<{ error: string | null }>, success: string) => Promise<boolean>
}

function RoomAndTypeEditor({ data, busy, run }: RoomAndTypeEditorProps) {
  const [roomName, setRoomName] = useState('')
  const [roomColorValue, setRoomColorValue] = useState('#6c63ff')
  const [typeName, setTypeName] = useState('')

  return (
    <div className="row g-4">
      <div className="col-lg-6">
        <div className="admin-subsection">
          <div className="admin-subsection-head">
            <h3>Rooms</h3>
            <p>Each room carries the colour used across the programme.</p>
          </div>
          <div className="admin-list">
            {data.rooms.map((room) => (
              <div className="admin-item" key={room.id}>
                <span className="admin-item-accent" style={{ background: room.color }} />
                <div className="admin-item-body">
                  <strong>{room.name}</strong>
                  <small>{room.color}</small>
                </div>
                <div className="admin-item-actions">
                  <button
                    className="admin-icon-btn danger"
                    aria-label={`Delete ${room.name}`}
                    disabled={busy}
                    onClick={() => void run(() => deleteRoom(room.id), 'Room deleted.')}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            className="admin-form mt-3"
            onSubmit={async (event) => {
              event.preventDefault()
              const saved = await run(() => saveRoom(data.event.id, roomName, roomColorValue), 'Room added.')
              if (saved) setRoomName('')
            }}
          >
            <div className="admin-field-row room-row">
              <label className="admin-field">
                <span>New room</span>
                <input className="form-control" value={roomName} onChange={(event) => setRoomName(event.target.value)} required />
              </label>
              <label className="admin-field">
                <span>Colour</span>
                <input
                  className="form-control form-control-color"
                  type="color"
                  value={roomColorValue}
                  onChange={(event) => setRoomColorValue(event.target.value)}
                />
              </label>
            </div>
            <div className="admin-form-actions">
              <button className="material-btn" type="submit" disabled={busy}>
                <Icon name="plus" /> Add room
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="col-lg-6">
        <div className="admin-subsection">
          <div className="admin-subsection-head">
            <h3>Session types</h3>
            <p>Group sessions by format, e.g. keynote, workshop or panel.</p>
          </div>
          <div className="admin-list">
            {data.sessionTypes.map((type) => (
              <div className="admin-item admin-item-type" key={type.id}>
                <div className="admin-item-body">
                  <strong>{type.name}</strong>
                </div>
                <div className="admin-item-actions">
                  <button
                    className="admin-icon-btn danger"
                    aria-label={`Delete ${type.name}`}
                    disabled={busy}
                    onClick={() => void run(() => deleteSessionType(type.id), 'Session type deleted.')}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            className="admin-form mt-3"
            onSubmit={async (event) => {
              event.preventDefault()
              const saved = await run(() => saveSessionType(data.event.id, typeName), 'Session type added.')
              if (saved) setTypeName('')
            }}
          >
            <div className="admin-field-row">
              <label className="admin-field">
                <span>New session type</span>
                <input className="form-control" value={typeName} onChange={(event) => setTypeName(event.target.value)} required />
              </label>
            </div>
            <div className="admin-form-actions">
              <button className="material-btn" type="submit" disabled={busy}>
                <Icon name="plus" /> Add type
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
