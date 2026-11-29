/** Registers the offline shell. Dev is skipped so the service worker cannot cache stale HMR modules. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

  const base = new URL(import.meta.env.BASE_URL, window.location.origin)
  const swUrl = new URL('sw.js', base).href

  window.addEventListener('load', () => {
    navigator.serviceWorker.register(swUrl).catch((error: unknown) => {
      console.warn('Service worker registration failed', error)
    })
  })
}
