import { Icon } from './Icon'
import { useNow } from '../hooks/useNow'
import { clockLabel, dayOffset, sameWallClock, visitorTimeZone, zoneLabel } from '../data/schedule'

type VenueClockProps = {
  city: string
  timeZone: string
}

/** "1 day ahead" / "2 days behind", or nothing when the days match. */
const dayHint = (now: Date, timeZone: string) => {
  const offset = dayOffset(now, visitorTimeZone, timeZone)
  if (offset === 0) return ''
  const days = Math.abs(offset) === 1 ? 'day' : 'days'
  return `${Math.abs(offset)} ${days} ${offset > 0 ? 'ahead' : 'behind'}`
}

/**
 * A visitor in another zone needs two numbers, not one: the venue's clock, so
 * "starts at 09:00" means what the programme says, and their own, so they can
 * reconcile it with their day.
 */
export function VenueClock({ city, timeZone }: VenueClockProps) {
  const now = useNow()
  const sameTime = sameWallClock(now, visitorTimeZone, timeZone)
  const hint = dayHint(now, timeZone)

  return (
    <aside className="venue-clock" aria-label={`Clocks: ${city} and your device`}>
      <span className="venue-clock-icon">
        <Icon name="clock" />
      </span>
      <div className="venue-clock-rows">
        <div className="venue-clock-row">
          <b>{clockLabel(now, timeZone)}</b>
          <small>
            <span className="venue-clock-city">{city}</span> {zoneLabel(now, timeZone)}
          </small>
        </div>
        {!sameTime && (
          <div className="venue-clock-row is-visitor">
            <b>{clockLabel(now, visitorTimeZone)}</b>
            <small>
              you · {zoneLabel(now, visitorTimeZone)}
              {hint && ` · ${hint}`}
            </small>
          </div>
        )}
      </div>
    </aside>
  )
}
