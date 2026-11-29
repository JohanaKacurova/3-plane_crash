/* Offline shell for the event guide. Bump VERSION to invalidate every cache. */
const VERSION = 'v6'
const SHELL_CACHE = `event-guide-shell-${VERSION}`
const RUNTIME_CACHE = `event-guide-runtime-${VERSION}`

const scope = self.registration.scope

/*
  The Supabase URL is published as a tiny JSON file by the build, because a
  service worker cannot read `import.meta.env`. It is only used to recognise a
  project mounted under a subpath on this host (a proxy or a self-hosted
  instance); an ordinary cross-origin project never reaches the fetch handler.
*/
let supabasePrefix = ''
void fetch(new URL('supabase-origin.json', scope), { cache: 'no-store' })
  .then((response) => (response.ok ? response.json() : null))
  .then((config) => {
    if (!config?.url) return
    const url = new URL(config.url)
    if (url.origin !== self.location.origin) return
    supabasePrefix = url.pathname.replace(/\/$/, '')
  })
  .catch(() => {
    /* Not configured: the path check falls back to the plain Supabase routes. */
  })

/* Relative to the deploy scope, so the app also works under a base subpath. */
const shellPaths = [
  'manifest.webmanifest',
  'favicon.png',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
]

const shellEntry = new URL('', scope).href
const shellAssets = shellPaths.map((path) => new URL(path, scope).href)

/* The hashed JS/CSS names are only known after a build, so the shell document
   itself tells us what to precache. That keeps the offline copy complete
   without any build-time integration. */
const collectDocumentAssets = (html) => {
  const assets = new Set()
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const value = match[1]
    if (!value || value.startsWith('#')) continue
    const url = new URL(value, scope)
    if (url.origin !== self.location.origin || !url.href.startsWith(scope)) continue
    url.hash = ''
    assets.add(url.href)
  }
  return assets
}

const precacheShell = async () => {
  const cache = await caches.open(SHELL_CACHE)
  const assets = new Set(shellAssets)

  try {
    const response = await fetch(shellEntry, { cache: 'reload' })
    if (response.ok) {
      await cache.put(shellEntry, response.clone())
      for (const asset of collectDocumentAssets(await response.text())) assets.add(asset)
    }
  } catch {
    /* Offline during install: the static shell list is still enough to boot. */
  }

  /* One failing URL must not abort the whole install, which is what
     cache.addAll() would do. */
  await Promise.all(
    [...assets].filter((asset) => asset !== shellEntry).map((asset) => cache.add(asset).catch(() => {})),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

const putInCache = async (cacheName, request, response) => {
  if (!response || !response.ok) return
  /* A 206 is a byte range, not the whole file. Caching it would poison every
     later read of that URL — which is what stops audio and video from playing. */
  if (response.status === 206) return
  const cache = await caches.open(cacheName)
  await cache.put(request, response.clone())
}

const networkFirst = async (request) => {
  try {
    const response = await fetch(request)
    await putInCache(SHELL_CACHE, request, response)
    return response
  } catch {
    const cached = (await caches.match(request)) ?? (await caches.match(shellEntry))
    if (cached) return cached
    throw new Error('offline and no cached shell')
  }
}

const staleWhileRevalidate = async (request) => {
  const cached = await caches.match(request)
  const network = fetch(request)
    .then(async (response) => {
      await putInCache(RUNTIME_CACHE, request, response)
      return response
    })
    .catch(() => cached)
  return cached ?? network
}

/*
  Supabase paths that answer with live, per-visitor data: auth sessions, table
  rows (personal schedules, enrolments, seat counts), storage listings and the
  realtime socket. A cached copy of any of these would show a signed-out visitor
  the previous account's schedule, or freeze seat counts on an old number.
*/
const LIVE_PATH = /^\/(auth|rest|storage|realtime|functions)\/v1\//

/* Matches `/rest/v1/...` plus `/supabase/rest/v1/...` when Supabase is mounted
   under a subpath on this host. */
const isLivePath = (pathname) => {
  if (LIVE_PATH.test(pathname)) return true
  if (!supabasePrefix) return false
  return pathname.startsWith(`${supabasePrefix}/`) && LIVE_PATH.test(pathname.slice(supabasePrefix.length))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  /*
    Programme, auth and personal data come from Supabase. Today that is another
    origin and skipped above, so this is the guard for a same-origin setup (a
    proxy, a custom domain, a self-hosted instance): those paths are always
    answered by the network, never by a cached copy. Caching them would show a
    signed-out visitor the previous account's schedule, or freeze seat counts
    and auth state on an old response.
  */
  if (isLivePath(url.pathname)) {
    event.respondWith(fetch(request, { cache: 'no-store' }))
    return
  }

  /* Byte ranges must reach the network untouched: a cache only stores whole
     responses, so intercepting them breaks video and audio seeking. */
  if (request.headers.has('range')) return

  event.respondWith(request.mode === 'navigate' ? networkFirst(request) : staleWhileRevalidate(request))
})
