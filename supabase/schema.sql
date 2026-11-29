-- =====================================================================
--  TECH FORWARD · event guide — Supabase schema
--  Paste this whole file into Supabase → SQL Editor → Run.
--  Safe to re-run: every statement is idempotent.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- 1. Shared helper: keep updated_at honest
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. events — one row per conference. Everything else hangs off this,
--    so the same database can host any number of events.
-- ---------------------------------------------------------------------
create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  name         text not null,
  tagline      text,
  city         text not null,
  -- The programme is authored and displayed in this zone. This is the
  -- single source of truth the app uses instead of the visitor's clock.
  timezone     text not null default 'Europe/Bratislava',
  starts_on    date,
  ends_on      date,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. rooms — replaces the hardcoded `roomColors` map.
-- ---------------------------------------------------------------------
create table if not exists public.rooms (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  name       text not null,
  color      text not null default '#6c63ff',
  sort_order int  not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, name)
);

-- ---------------------------------------------------------------------
-- 4. session_types — replaces the free-text `type` ("Main stage", …)
--    so the admin can manage the vocabulary.
-- ---------------------------------------------------------------------
create table if not exists public.session_types (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  name       text not null,
  sort_order int  not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, name)
);

-- ---------------------------------------------------------------------
-- 5. sessions — the agenda. Replaces `events[]` from src/data/events.ts.
--    Timestamps are real instants, so parallel slots, gaps and
--    multi-day programmes all work without special cases.
-- ---------------------------------------------------------------------
create table if not exists public.sessions (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  title        text not null,
  description  text not null default '',
  speaker      text,
  room_id      uuid references public.rooms (id) on delete set null,
  type_id      uuid references public.session_types (id) on delete set null,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  -- null = unlimited seats: the session is open to everyone and needs no
  -- enrolment. A number means seats must be reserved (see section 10).
  capacity     integer,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint sessions_time_order check (ends_at > starts_at)
);

/*
  Upgrades a database created by an earlier version of this file. The column
  and its rule are added separately from `create table if not exists` so both a
  fresh install and an existing project end up identical.
*/
alter table public.sessions add column if not exists capacity integer;

alter table public.sessions drop constraint if exists sessions_capacity_positive;

alter table public.sessions add constraint sessions_capacity_positive
  check (capacity is null or capacity > 0);

-- ---------------------------------------------------------------------
-- 6. materials — attached to one session. `kind` drives which buttons
--    the user sees, exactly like `materialKinds` does today.
-- ---------------------------------------------------------------------
create table if not exists public.materials (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  session_id   uuid references public.sessions (id) on delete cascade,
  title        text not null,
  description  text not null default '',
  kind         text not null check (kind in ('slides', 'recording', 'document', 'link')),
  -- Object in the `materials` storage bucket, e.g. "uuid/opening-keynote.pdf".
  storage_path text,
  -- Counterpart the browser can render inline (PDF next to a .pptx, …).
  preview_path text,
  -- External or same-origin destination for kind = 'link'.
  external_url text,
  size_label   text,
  sort_order   int  not null default 0,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- A material must point somewhere.
  constraint materials_has_target check (
    storage_path is not null or external_url is not null or preview_path is not null
  )
);

-- ---------------------------------------------------------------------
-- 7. Indexes for the queries the app actually runs
-- ---------------------------------------------------------------------
create index if not exists events_slug_idx          on public.events (slug);
create index if not exists rooms_event_idx          on public.rooms (event_id, sort_order);
create index if not exists session_types_event_idx  on public.session_types (event_id, sort_order);
create index if not exists sessions_event_start_idx on public.sessions (event_id, starts_at);
create index if not exists sessions_room_idx        on public.sessions (room_id);
create index if not exists sessions_type_idx        on public.sessions (type_id);
create index if not exists materials_session_idx    on public.materials (session_id, sort_order);
create index if not exists materials_event_idx      on public.materials (event_id);

-- ---------------------------------------------------------------------
-- 8. updated_at triggers
-- ---------------------------------------------------------------------
drop trigger if exists events_touch        on public.events;
drop trigger if exists rooms_touch         on public.rooms;
drop trigger if exists session_types_touch on public.session_types;
drop trigger if exists sessions_touch      on public.sessions;
drop trigger if exists materials_touch     on public.materials;

create trigger events_touch        before update on public.events        for each row execute function public.touch_updated_at();
create trigger rooms_touch         before update on public.rooms         for each row execute function public.touch_updated_at();
create trigger session_types_touch before update on public.session_types for each row execute function public.touch_updated_at();
create trigger sessions_touch      before update on public.sessions      for each row execute function public.touch_updated_at();
create trigger materials_touch     before update on public.materials     for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 9. admin_users — who may edit the programme.
--    Signing in with Supabase Auth is no longer enough on its own: a row
--    here is what turns an account into an organiser, so a visitor account
--    (created by public sign-up) can never touch the agenda.
--    RLS is on with no write policy, so only the dashboard / service role
--    can add rows. See the SQL steps at the end of this file.
-- ---------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

drop policy if exists "admin_users_self_read" on public.admin_users;

-- A signed-in user may only ask "am I an admin?" — never list the others.
create policy "admin_users_self_read" on public.admin_users
  for select to authenticated
  using (user_id = auth.uid());

/*
  Wrapped so the policies can call it from inside RLS without recursion, and so
  `auth.uid()` is evaluated once per statement instead of once per row.
*/
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 10. Row Level Security for the programme tables
--     Read: anyone (the guide is public).
--     Write: only rows in public.admin_users.
-- ---------------------------------------------------------------------
alter table public.events        enable row level security;
alter table public.rooms         enable row level security;
alter table public.session_types enable row level security;
alter table public.sessions      enable row level security;
alter table public.materials     enable row level security;

drop policy if exists "events_public_read"        on public.events;
drop policy if exists "events_admin_write"        on public.events;
drop policy if exists "rooms_public_read"         on public.rooms;
drop policy if exists "rooms_admin_write"         on public.rooms;
drop policy if exists "session_types_public_read" on public.session_types;
drop policy if exists "session_types_admin_write" on public.session_types;
drop policy if exists "sessions_public_read"      on public.sessions;
drop policy if exists "sessions_admin_write"      on public.sessions;
drop policy if exists "materials_public_read"     on public.materials;
drop policy if exists "materials_admin_write"     on public.materials;

create policy "events_public_read"        on public.events        for select using (is_published);
create policy "rooms_public_read"         on public.rooms         for select using (true);
create policy "session_types_public_read" on public.session_types for select using (true);
create policy "sessions_public_read"      on public.sessions      for select using (is_published);
create policy "materials_public_read"     on public.materials     for select using (is_published);

create policy "events_admin_write"        on public.events        for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "rooms_admin_write"         on public.rooms         for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "session_types_admin_write" on public.session_types for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "sessions_admin_write"      on public.sessions      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "materials_admin_write"     on public.materials     for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 11. Storage bucket for uploaded files
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('materials', 'materials', true)
on conflict (id) do update set public = true;

drop policy if exists "materials_files_public_read" on storage.objects;
drop policy if exists "materials_files_admin_write" on storage.objects;

create policy "materials_files_public_read" on storage.objects
  for select using (bucket_id = 'materials');

create policy "materials_files_admin_write" on storage.objects
  for all to authenticated
  using (bucket_id = 'materials' and public.is_admin())
  with check (bucket_id = 'materials' and public.is_admin());

-- =====================================================================
-- 12. DEMO SEED — the same programme the app already ships with.
--     Sessions land on TODAY at the venue, so the guide shows a live
--     day right after running this file.
--     Remove with: delete from public.events where slug = 'tech-forward';
-- =====================================================================
do $$
declare
  v_event uuid;
  v_city  text := 'Europe/Bratislava';
  v_today date := (now() at time zone v_city)::date;
  v_room  jsonb;
  v_type  jsonb;
  v_id    uuid;
  v_map_r jsonb := '{}'::jsonb;
  v_map_t jsonb := '{}'::jsonb;
  v_time  time;
begin
  select id into v_event from public.events where slug = 'tech-forward';

  if v_event is not null then
    raise notice 'Seed skipped: tech-forward already exists.';
    return;
  end if;

  insert into public.events (slug, name, tagline, city, timezone, starts_on, ends_on)
  values ('tech-forward', 'Tech Forward', 'One day. New perspectives.', 'Bratislava', v_city, v_today, v_today)
  returning id into v_event;

  for v_room in
    select * from jsonb_array_elements('[
      {"name":"BCT1 Aurel","color":"#6c63ff"},
      {"name":"Congress Hall","color":"#e20074"},
      {"name":"G.0.31","color":"#18a37b"},
      {"name":"BCT2 Canteen Platz","color":"#f0a000"},
      {"name":"Innovation Lab","color":"#1476ff"}
    ]'::jsonb)
  loop
    insert into public.rooms (event_id, name, color, sort_order)
    values (v_event, v_room->>'name', v_room->>'color', (select count(*) from public.rooms r where r.event_id = v_event))
    returning id into v_id;
    v_map_r := v_map_r || jsonb_build_object(v_room->>'name', v_id);
  end loop;

  for v_type in
    select * from jsonb_array_elements('[
      {"name":"Main stage"},
      {"name":"Breakout"},
      {"name":"Community"},
      {"name":"Workshop"},
      {"name":"Panel"}
    ]'::jsonb)
  loop
    insert into public.session_types (event_id, name, sort_order)
    values (v_event, v_type->>'name', (select count(*) from public.session_types s where s.event_id = v_event))
    returning id into v_id;
    v_map_t := v_map_t || jsonb_build_object(v_type->>'name', v_id);
  end loop;

  insert into public.sessions (event_id, title, description, speaker, room_id, type_id, starts_at, ends_at, capacity)
  values
    (v_event, 'Opening keynote: The next digital decade',
     'A bold look at how human creativity and emerging technology will shape the next ten years.',
     'Mira Murati · Technology leader',
     (v_map_r->>'BCT1 Aurel')::uuid, (v_map_t->>'Main stage')::uuid,
     (v_today + time '09:00') at time zone v_city, (v_today + time '11:00') at time zone v_city, null),
    (v_event, 'AI that works for everyone',
     'From ambitious ideas to useful tools: designing AI people can understand, trust and enjoy.',
     'Lena Hoffmann · VP Digital Products',
     (v_map_r->>'Congress Hall')::uuid, (v_map_t->>'Breakout')::uuid,
     (v_today + time '11:00') at time zone v_city, (v_today + time '12:00') at time zone v_city, 40),
    (v_event, 'The sustainable network',
     'An honest conversation about building faster, smarter and more sustainable infrastructure.',
     'David Okafor · Network Innovation',
     (v_map_r->>'G.0.31')::uuid, (v_map_t->>'Breakout')::uuid,
     (v_today + time '11:00') at time zone v_city, (v_today + time '12:00') at time zone v_city, null),
    (v_event, 'Lunch & meaningful connections',
     'Refuel, meet someone new and exchange the idea you cannot stop thinking about.',
     null,
     (v_map_r->>'BCT2 Canteen Platz')::uuid, (v_map_t->>'Community')::uuid,
     (v_today + time '12:00') at time zone v_city, (v_today + time '13:00') at time zone v_city, null),
    (v_event, 'Designing trust in a digital world',
     'Practical principles for creating digital products that feel transparent, safe and human.',
     'Sofia Weber · Experience Design',
     (v_map_r->>'Congress Hall')::uuid, (v_map_t->>'Breakout')::uuid,
     (v_today + time '12:00') at time zone v_city, (v_today + time '13:00') at time zone v_city, 24),
    (v_event, 'Open network lab',
     'Drop in, meet our network experts and explore hands-on demos of tomorrow''s connectivity.',
     null,
     (v_map_r->>'G.0.31')::uuid, (v_map_t->>'Workshop')::uuid,
     (v_today + time '12:00') at time zone v_city, (v_today + time '13:00') at time zone v_city, null),
    (v_event, 'Signals from the future',
     'Five signals that reveal where customer expectations, culture and connectivity are heading.',
     'Nora Klein · Futurist',
     (v_map_r->>'BCT1 Aurel')::uuid, (v_map_t->>'Main stage')::uuid,
     (v_today + time '13:00') at time zone v_city, (v_today + time '13:45') at time zone v_city, null),
    (v_event, 'From idea to impact',
     'Three founders share what it really takes to turn a promising idea into lasting change.',
     'Hosted by Daniel Kim',
     (v_map_r->>'Congress Hall')::uuid, (v_map_t->>'Panel')::uuid,
     (v_today + time '13:00') at time zone v_city, (v_today + time '13:45') at time zone v_city, null),
    (v_event, 'Co-create tomorrow',
     'A hands-on sprint turning the day''s biggest questions into tangible concepts.',
     null,
     (v_map_r->>'Innovation Lab')::uuid, (v_map_t->>'Workshop')::uuid,
     (v_today + time '14:00') at time zone v_city, (v_today + time '15:00') at time zone v_city, 20);

  -- Material files below already exist in /public/materials, so the demo
  -- programme has working downloads without uploading anything.
  insert into public.materials (event_id, session_id, title, description, kind, storage_path, preview_path, external_url, size_label, sort_order)
  select v_event, s.id, m.title, m.description, m.kind, m.storage_path, m.preview_path, m.external_url, m.size_label, m.sort_order
  from (values
    ('Opening keynote: The next digital decade',
      'Opening keynote slides', 'The full deck from the main stage.', 'slides', '/materials/previews/opening-keynote.pdf', null, null, '12.4 MB', 0),
    ('Opening keynote: The next digital decade',
      'Keynote recording', 'Watch the opening keynote from start to finish.', 'recording', '/materials/opening-keynote.webm', null, null, '75 KB', 1),
    ('Opening keynote: The next digital decade',
      'Reading list', 'Reports and articles referenced during the keynote.', 'link', null, null, '/materials/links/reading-list.html', null, 2),
    ('AI that works for everyone',
      'AI that works for everyone', 'Slides from the breakout, with the design principles we discussed.', 'slides', '/materials/previews/ai-that-works-for-everyone.pdf', null, null, '8.1 MB', 0),
    ('AI that works for everyone',
      'Designing AI people can trust', 'A short take-home guide with the examples from the session.', 'document', '/materials/designing-ai-people-can-trust.pdf', null, null, '1.9 MB', 1),
    ('The sustainable network',
      'The sustainable network', 'The infrastructure deck, including the energy numbers we shared.', 'slides', '/materials/previews/the-sustainable-network.pdf', null, null, '6.7 MB', 0),
    ('The sustainable network',
      'Sustainable networks report', 'The long-form report behind today''s conversation.', 'link', null, null, '/materials/links/sustainable-networks-report.html', null, 1),
    ('Designing trust in a digital world',
      'Designing trust in a digital world', 'Practical principles and patterns from the walkthrough.', 'slides', '/materials/previews/designing-trust.pdf', null, null, '9.3 MB', 0),
    ('Designing trust in a digital world',
      'Trust checklist', 'A one-page checklist you can apply to your own product.', 'document', '/materials/trust-checklist.pdf', null, null, '640 KB', 1),
    ('Open network lab',
      'Open network lab guide', 'Setup steps and exercises for the hands-on demos.', 'document', '/materials/open-network-lab-guide.pdf', null, null, '2.4 MB', 0),
    ('Open network lab',
      'Connectivity demos', 'Try the demos again from your own device.', 'link', null, null, '/materials/links/connectivity-demos.html', null, 1),
    ('Signals from the future',
      'Signals from the future', 'The five signals, with sources for further reading.', 'slides', '/materials/previews/signals-from-the-future.pdf', null, null, '7.5 MB', 0),
    ('Signals from the future',
      'Session recording', 'The full main-stage session, including the Q&A.', 'recording', '/materials/signals-from-the-future.webm', null, null, '76 KB', 1),
    ('From idea to impact',
      'Panel recording', 'Three founders on turning a promising idea into change.', 'recording', '/materials/from-idea-to-impact.webm', null, null, '71 KB', 0),
    ('From idea to impact',
      'Founder playbook', 'The framework the panel walked through, step by step.', 'document', '/materials/founder-playbook.pdf', null, null, '3.2 MB', 1),
    ('Co-create tomorrow',
      'Co-create tomorrow workbook', 'The sprint template, ready to reuse with your own team.', 'slides', '/materials/previews/co-create-tomorrow.png', null, null, '5.6 MB', 0),
    ('Co-create tomorrow',
      'Workshop toolkit', 'Facilitation tips and extra canvases from the lab.', 'link', null, null, '/materials/links/workshop-toolkit.html', null, 1)
  ) as m(session_title, title, description, kind, storage_path, preview_path, external_url, size_label, sort_order)
  join public.sessions s on s.event_id = v_event and s.title = m.session_title;

  raise notice 'Seed complete: tech-forward with % sessions.',
    (select count(*) from public.sessions where event_id = v_event);
end;
$$;

-- =====================================================================
-- 12b. Capacity backfill — an event seeded before `capacity` existed gets
--      the same three limited sessions. It runs only while the demo event
--      has no capacity anywhere, so re-running this file never overwrites
--      a number the organiser set (not even "all unlimited").
-- =====================================================================
update public.sessions s
set capacity = c.capacity
from public.events e,
  (values
    ('AI that works for everyone', 40),
    ('Designing trust in a digital world', 24),
    ('Co-create tomorrow', 20)
  ) as c(title, capacity)
where e.slug = 'tech-forward'
  and s.event_id = e.id
  and s.title = c.title
  and s.capacity is null
  and not exists (select 1 from public.sessions x where x.event_id = e.id and x.capacity is not null);

-- =====================================================================
-- 13. Agenda view — one flat, readable row per session
-- =====================================================================
create or replace view public.session_agenda as
select
  s.id,
  s.event_id,
  e.slug     as event_slug,
  e.timezone as event_timezone,
  s.title,
  s.description,
  s.speaker,
  s.starts_at,
  s.ends_at,
  (s.starts_at at time zone e.timezone)::time as local_start,
  (s.ends_at   at time zone e.timezone)::time as local_end,
  r.name     as room,
  r.color    as room_color,
  t.name     as session_type,
  s.is_published,
  s.capacity
from public.sessions s
join public.events e on e.id = s.event_id
left join public.rooms r on r.id = s.room_id
left join public.session_types t on t.id = s.type_id;

-- ---------------------------------------------------------------------
-- 14. announcements — a short message the organiser wants every visitor
--     to notice at once ("the 13:00 keynote moved to Congress Hall").
--     The site shows it on top of the page for a few seconds; visitors
--     can close it earlier. `expires_at` hides it automatically, so an
--     old notice cannot linger when nobody remembers to unpublish it.
-- ---------------------------------------------------------------------
create table if not exists public.announcements (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  message      text not null,
  tone         text not null default 'info' check (tone in ('info', 'alert')),
  -- null = the message stays until the organiser unpublishes it
  expires_at   timestamptz,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint announcements_message_not_blank check (length(btrim(message)) > 0)
);

create index if not exists announcements_event_idx on public.announcements (event_id, created_at desc);

drop trigger if exists announcements_touch on public.announcements;

create trigger announcements_touch before update on public.announcements for each row execute function public.touch_updated_at();

alter table public.announcements enable row level security;

drop policy if exists "announcements_public_read" on public.announcements;
drop policy if exists "announcements_admin_write" on public.announcements;

create policy "announcements_public_read" on public.announcements for select using (is_published);
create policy "announcements_admin_write" on public.announcements for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =====================================================================
-- 15. PERSONAL DATA — one row per visitor, never visible to anyone else
-- =====================================================================

-- ---------------------------------------------------------------------
-- 15a. session_enrollments — a reserved seat in a session with capacity.
--      `unique (session_id, user_id)` makes a double tap idempotent.
-- ---------------------------------------------------------------------
create table if not exists public.session_enrollments (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create index if not exists session_enrollments_session_idx on public.session_enrollments (session_id);
create index if not exists session_enrollments_user_idx    on public.session_enrollments (user_id);

-- ---------------------------------------------------------------------
-- 15b. user_schedule_items — the visitor's personal programme.
--      Sessions without capacity are added here and nowhere else, so the
--      schedule works without any enrolment.
-- ---------------------------------------------------------------------
create table if not exists public.user_schedule_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  event_id   uuid not null references public.events (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, session_id)
);

create index if not exists user_schedule_items_user_idx    on public.user_schedule_items (user_id, created_at);
create index if not exists user_schedule_items_event_idx   on public.user_schedule_items (event_id);
create index if not exists user_schedule_items_session_idx on public.user_schedule_items (session_id);

-- ---------------------------------------------------------------------
-- 15c. Capacity guard.
--      A trigger cannot see uncommitted rows from a concurrent insert, so
--      two visitors could both read "one seat left". The session row is
--      locked FOR NO KEY UPDATE first: the second transaction waits, then
--      counts again and sees the first insert, and the check fails cleanly.
--      Row locks also keep the seat count honest for `decrement`.
-- ---------------------------------------------------------------------
create or replace function public.enforce_session_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_capacity integer;
  v_taken    integer;
begin
  select s.capacity into v_capacity
  from public.sessions s
  where s.id = new.session_id
  for no key update;

  if not found then
    raise exception 'Session % does not exist.', new.session_id
      using errcode = 'foreign_key_violation';
  end if;

  -- null = unlimited seats, nothing to reserve.
  if v_capacity is null then
    return new;
  end if;

  select count(*) into v_taken
  from public.session_enrollments e
  where e.session_id = new.session_id;

  if v_taken >= v_capacity then
    raise exception 'This session is full (% of % seats taken).', v_taken, v_capacity
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists session_enrollments_capacity on public.session_enrollments;

create trigger session_enrollments_capacity
  before insert on public.session_enrollments
  for each row execute function public.enforce_session_capacity();

-- ---------------------------------------------------------------------
-- 15d. Seat counts, exposed without exposing the people.
--      A view over the table would inherit the caller's RLS and show 0 for
--      everyone but the owner, so the count comes from a SECURITY DEFINER
--      function that returns a number per session and nothing else.
--      Visitors only see published sessions (drafts stay invisible); an
--      organiser also gets the drafts, so the admin list is never wrong.
-- ---------------------------------------------------------------------
create or replace function public.session_seat_counts()
returns table (session_id uuid, capacity integer, enrolled_count integer, is_full boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id as session_id,
    s.capacity,
    coalesce(count(e.id), 0)::integer as enrolled_count,
    s.capacity is not null and coalesce(count(e.id), 0) >= s.capacity as is_full
  from public.sessions s
  left join public.session_enrollments e on e.session_id = s.id
  where s.is_published or public.is_admin()
  group by s.id, s.capacity;
$$;

revoke all on function public.session_seat_counts() from public;
grant execute on function public.session_seat_counts() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 15e. RLS — every visitor sees and changes only their own rows.
-- ---------------------------------------------------------------------
alter table public.session_enrollments  enable row level security;
alter table public.user_schedule_items  enable row level security;

drop policy if exists "session_enrollments_own_read"    on public.session_enrollments;
drop policy if exists "session_enrollments_own_insert"  on public.session_enrollments;
drop policy if exists "session_enrollments_own_delete"  on public.session_enrollments;
drop policy if exists "user_schedule_items_own_read"    on public.user_schedule_items;
drop policy if exists "user_schedule_items_own_insert"  on public.user_schedule_items;
drop policy if exists "user_schedule_items_own_delete"  on public.user_schedule_items;

create policy "session_enrollments_own_read"   on public.session_enrollments for select to authenticated using (user_id = auth.uid());
create policy "session_enrollments_own_insert" on public.session_enrollments for insert to authenticated with check (user_id = auth.uid());
create policy "session_enrollments_own_delete" on public.session_enrollments for delete to authenticated using (user_id = auth.uid());

create policy "user_schedule_items_own_read"   on public.user_schedule_items for select to authenticated using (user_id = auth.uid());
create policy "user_schedule_items_own_insert" on public.user_schedule_items for insert to authenticated with check (user_id = auth.uid());
create policy "user_schedule_items_own_delete" on public.user_schedule_items for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 16. Admin bootstrap — replace the address, then run this once.
--     Being listed here is what makes an account an organiser.
--     The account must already exist in Authentication -> Users.
-- ---------------------------------------------------------------------
-- insert into public.admin_users (user_id)
-- select id from auth.users where email = 'organizer@techforward.example'
-- on conflict (user_id) do nothing;

-- Verify afterwards (must return exactly one row):
-- select u.email, a.created_at
-- from public.admin_users a
-- join auth.users u on u.id = a.user_id;
