import { useEffect, useState } from 'react'

/** Live wall clock: re-renders on every tick so phases and countdowns stay exact. */
export function useNow(intervalMs = 1_000) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])

  return now
}
