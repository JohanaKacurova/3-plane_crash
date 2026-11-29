export type AnnouncementTone = 'info' | 'alert'

/** One organiser message shown on top of the visitor pages for a few seconds. */
export type Announcement = {
  id: string
  message: string
  tone: AnnouncementTone
  /** ISO instant after which the message is no longer shown; null = no expiry. */
  expiresAt: string | null
}

export const announcementTones: Record<AnnouncementTone, { label: string; hint: string }> = {
  info: { label: 'Info', hint: 'Calm note — a room change, a small programme update.' },
  alert: { label: 'Urgent', hint: 'Highlighted in magenta — last-minute moves.' },
}

export const announcementToneOrder: AnnouncementTone[] = ['info', 'alert']

/**
 * The notification needs one extra table. Deployments created before the
 * feature existed do not have it, so the organizer view offers this snippet
 * instead of a raw database error. Must stay in sync with schema.sql § 13.
 */
export const announcementSetupSql = `create table if not exists public.announcements (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  message      text not null,
  tone         text not null default 'info' check (tone in ('info', 'alert')),
  expires_at   timestamptz,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint announcements_message_not_blank check (length(btrim(message)) > 0)
);

create index if not exists announcements_event_idx
  on public.announcements (event_id, created_at desc);

drop trigger if exists announcements_touch on public.announcements;

create trigger announcements_touch before update on public.announcements
  for each row execute function public.touch_updated_at();

alter table public.announcements enable row level security;

drop policy if exists "announcements_public_read" on public.announcements;
drop policy if exists "announcements_admin_write" on public.announcements;

create policy "announcements_public_read" on public.announcements
  for select using (is_published);
create policy "announcements_admin_write" on public.announcements
  for all to authenticated using (true) with check (true);`

/** How long one notification stays on screen before closing itself. */
export const announcementShowMs = 10_000

/** Re-reading every few seconds is enough; the page also re-reads right after an edit. */
export const announcementPollMs = 20_000

export const isAnnouncementLive = (announcement: Announcement, now = new Date()) =>
  !announcement.expiresAt || new Date(announcement.expiresAt).getTime() > now.getTime()

const listeners = new Set<() => void>()

/**
 * The organiser writes through a separate store, so the notification needs a
 * nudge to appear for whoever is already reading the site.
 */
export const notifyAnnouncementsChanged = () => {
  for (const listener of listeners) listener()
}

export const onAnnouncementsChanged = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
