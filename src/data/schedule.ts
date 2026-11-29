/**
 * Every time in the guide is shown on the venue's clock, never the visitor's.
 * The zone comes from `events.timezone` in the database (or the demo event), so
 * nothing here may fall back to `Date#getHours()` — that reads the device zone.
 */

export type WallClock = { year: number; month: number; day: number; hour: number; minute: number; second: number }

const wallClockFormatters = new Map<string, Intl.DateTimeFormat>()

const wallClockFormatter = (timeZone: string) => {
  let formatter = wallClockFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    wallClockFormatters.set(timeZone, formatter)
  }
  return formatter
}

const isKnownZone = (timeZone: string) => {
  try {
    wallClockFormatter(timeZone)
    return true
  } catch {
    return false
  }
}

/** Falls back to UTC so a typo in `events.timezone` degrades instead of crashing. */
export const safeZone = (timeZone: string) => (isKnownZone(timeZone) ? timeZone : 'UTC')

export const venueWallClock = (instant: Date, timeZone: string): WallClock => {
  const parts = wallClockFormatter(safeZone(timeZone)).formatToParts(instant)
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour'), minute: read('minute'), second: read('second') }
}

const offsetMs = (instant: Date, timeZone: string) => {
  const wall = venueWallClock(instant, timeZone)
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000
}

/** Turns venue wall-clock fields into the real instant, compensated for DST at that moment. */
export const wallClockInstant = (wall: WallClock, timeZone: string): Date => {
  const zone = safeZone(timeZone)
  const asIfUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)
  const guess = asIfUtc - offsetMs(new Date(asIfUtc), zone)
  return new Date(asIfUtc - offsetMs(new Date(guess), zone))
}

/** Minutes since midnight on the venue's clock. */
export const minutesOfDay = (instant: Date, timeZone: string) => {
  const { hour, minute } = venueWallClock(instant, timeZone)
  return hour * 60 + minute
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>()

/** "09:00" on the venue's clock. */
export const timeLabel = (instant: Date, timeZone: string) => {
  const zone = safeZone(timeZone)
  let formatter = timeFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    timeFormatters.set(zone, formatter)
  }
  return formatter.format(instant)
}

const clockFormatters = new Map<string, Intl.DateTimeFormat>()

/** Live 24-hour clock for the corner chip — unambiguous next to a zone label. */
export const clockLabel = (instant: Date, timeZone: string) => {
  const zone = safeZone(timeZone)
  let formatter = clockFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    clockFormatters.set(zone, formatter)
  }
  return formatter.format(instant)
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>()

const dateFormatter = (timeZone: string) => {
  const zone = safeZone(timeZone)
  let formatter = dateFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short', year: 'numeric' })
    dateFormatters.set(zone, formatter)
  }
  return formatter
}

export const eventDateLong = (instant: Date, timeZone: string) => dateFormatter(timeZone).format(instant)

export const eventDateLabel = (instant: Date, timeZone: string) => eventDateLong(instant, timeZone).toUpperCase()

const dayFormatters = new Map<string, Intl.DateTimeFormat>()

export const dayMonthLabel = (instant: Date, timeZone: string) => {
  const zone = safeZone(timeZone)
  let formatter = dayFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' })
    dayFormatters.set(zone, formatter)
  }
  return formatter.format(instant)
}

const zoneFormatters = new Map<string, Intl.DateTimeFormat>()

/** Short zone name, e.g. "CET" for the venue or "GMT+9" for a visitor in Tokyo. */
export const zoneLabel = (instant: Date, timeZone: string) => {
  const zone = safeZone(timeZone)
  let formatter = zoneFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short', hour: '2-digit' })
    zoneFormatters.set(zone, formatter)
  }
  return formatter.formatToParts(instant).find((part) => part.type === 'timeZoneName')?.value ?? ''
}

/** Identifies the calendar day an instant falls on *at the venue*. */
export const dayKey = (instant: Date, timeZone: string) => {
  const { year, month, day } = venueWallClock(instant, timeZone)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * True only when two zones show the same clock *and* the same day. Equal hours
 * alone are not enough: UTC+14 and UTC-10 can both read 00:00 on different days.
 */
export const sameWallClock = (instant: Date, timeZoneA: string, timeZoneB: string) =>
  clockLabel(instant, timeZoneA) === clockLabel(instant, timeZoneB) && dayKey(instant, timeZoneA) === dayKey(instant, timeZoneB)

/** How many calendar days `timeZone` is ahead of `referenceZone` at that instant. */
export const dayOffset = (instant: Date, timeZone: string, referenceZone: string) => {
  const asUtcDay = (zone: string) => {
    const { year, month, day } = venueWallClock(instant, zone)
    return Date.UTC(year, month - 1, day)
  }
  return Math.round((asUtcDay(timeZone) - asUtcDay(referenceZone)) / 86_400_000)
}

/** The zone the visitor's device is set to, used only for the comparison chip. */
export const visitorTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

export type EventPhase = 'before' | 'live' | 'ended'

/** The real instants that bound the whole programme. */
export type ScheduleBounds = { start: Date | null; end: Date | null }

export const eventPhase = (now: Date, bounds: ScheduleBounds): EventPhase => {
  if (!bounds.start || !bounds.end) return 'before'
  if (now < bounds.start) return 'before'
  if (now < bounds.end) return 'live'
  return 'ended'
}

export type Countdown = { days: number; hours: number; minutes: number; seconds: number }

export const countdownTo = (target: Date, now: Date): Countdown => {
  const remaining = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000))
  return {
    days: Math.floor(remaining / 86_400),
    hours: Math.floor((remaining % 86_400) / 3_600),
    minutes: Math.floor((remaining % 3_600) / 60),
    seconds: remaining % 60,
  }
}

export const isRunning = (now: Date, startsAt: Date, endsAt: Date) => startsAt <= now && now < endsAt
