import { useEffect, useMemo, useState } from 'react'

export type Route = 'home' | 'materials' | 'admin' | 'assistant'

/** Hash routing only: it works on any static host without rewrite rules. */
const routeFromHash = (hash: string): Route => {
  const path = hash.replace(/^#\/?/, '').split(/[?/]/)[0].toLowerCase()
  if (path === 'materials') return 'materials'
  if (path === 'admin') return 'admin'
  if (path === 'assistant') return 'assistant'
  return 'home'
}

/** `#/materials?session=abc` → `session=abc`; the query is already decoded here. */
const queryFromHash = (hash: string): string => {
  const start = hash.indexOf('?')
  return start === -1 ? '' : new URLSearchParams(hash.slice(start + 1)).toString()
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash))

  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return route
}

/**
 * The whole hash, query included. Pages that are linkable with a state inside
 * them (e.g. the materials page opened for one session) read it from here, so a
 * copied or shared URL always lands on the same view.
 */
export function useHashQuery(): URLSearchParams {
  const [query, setQuery] = useState(() => queryFromHash(window.location.hash))

  useEffect(() => {
    const onHashChange = () => setQuery(queryFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return useMemo(() => new URLSearchParams(query), [query])
}

export const goTo = (route: Route, query?: Record<string, string | undefined>) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) if (value) params.set(key, value)
  const search = params.toString()
  const hash = `${route === 'home' ? '#/' : `#/${route}`}${search ? `?${search}` : ''}`
  if (window.location.hash !== hash) window.location.hash = hash
  else window.scrollTo({ top: 0, behavior: 'smooth' })
}

/**
 * Jumps to the programme, from any page. Waiting two frames lets React commit
 * the home page before the element is measured, so the scroll always lands.
 */
export const showSchedule = () => {
  goTo('home')
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  })
}
