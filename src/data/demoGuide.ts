import type { EventGuide, SessionItem } from './eventGuide'
import type { Material } from './materialData'
import { demoSeatBase, readDemoPersonal } from './demoPersonal'
import { venueWallClock, wallClockInstant } from './schedule'

/**
 * The built-in programme. It mirrors `supabase/schema.sql` section 11 exactly,
 * so the guide looks and behaves the same whether or not Supabase is set up.
 *
 * Sessions are anchored to *today* at the venue, which keeps the live/upcoming
 * states testable without waiting for a real conference date.
 */

const demoZone = 'Europe/Bratislava'
const demoCity = 'Bratislava'

type DemoSession = {
  id: string
  title: string
  description: string
  speaker?: string
  type: string
  room: string
  from: string
  to: string
  /** Mirrors `sessions.capacity`: omitted = unlimited, no enrolment needed. */
  capacity?: number
}

const demoRooms: Record<string, string> = {
  'BCT1 Aurel': '#6c63ff',
  'Congress Hall': '#e20074',
  'G.0.31': '#18a37b',
  'BCT2 Canteen Platz': '#f0a000',
  'Innovation Lab': '#1476ff',
}

const demoSessions: DemoSession[] = [
  {
    id: 'demo-s1',
    title: 'Opening keynote: The next digital decade',
    description: 'A bold look at how human creativity and emerging technology will shape the next ten years.',
    speaker: 'Mira Murati · Technology leader',
    type: 'Main stage',
    room: 'BCT1 Aurel',
    from: '09:00',
    to: '11:00',
  },
  {
    id: 'demo-s2',
    title: 'AI that works for everyone',
    description: 'From ambitious ideas to useful tools: designing AI people can understand, trust and enjoy.',
    speaker: 'Lena Hoffmann · VP Digital Products',
    type: 'Breakout',
    room: 'Congress Hall',
    from: '11:00',
    to: '12:00',
    capacity: 40,
  },
  {
    id: 'demo-s3',
    title: 'The sustainable network',
    description: 'An honest conversation about building faster, smarter and more sustainable infrastructure.',
    speaker: 'David Okafor · Network Innovation',
    type: 'Breakout',
    room: 'G.0.31',
    from: '11:00',
    to: '12:00',
  },
  {
    id: 'demo-s4',
    title: 'Lunch & meaningful connections',
    description: 'Refuel, meet someone new and exchange the idea you cannot stop thinking about.',
    type: 'Community',
    room: 'BCT2 Canteen Platz',
    from: '12:00',
    to: '13:00',
  },
  {
    id: 'demo-s5',
    title: 'Designing trust in a digital world',
    description: 'Practical principles for creating digital products that feel transparent, safe and human.',
    speaker: 'Sofia Weber · Experience Design',
    type: 'Breakout',
    room: 'Congress Hall',
    from: '12:00',
    to: '13:00',
  },
  {
    id: 'demo-s6',
    title: 'Open network lab',
    description: "Drop in, meet our network experts and explore hands-on demos of tomorrow's connectivity.",
    type: 'Workshop',
    room: 'G.0.31',
    from: '12:00',
    to: '13:00',
    capacity: 24,
  },
  {
    id: 'demo-s7',
    title: 'Signals from the future',
    description: 'Five signals that reveal where customer expectations, culture and connectivity are heading.',
    speaker: 'Nora Klein · Futurist',
    type: 'Main stage',
    room: 'BCT1 Aurel',
    from: '13:00',
    to: '13:45',
  },
  {
    id: 'demo-s8',
    title: 'From idea to impact',
    description: 'Three founders share what it really takes to turn a promising idea into lasting change.',
    speaker: 'Hosted by Daniel Kim',
    type: 'Panel',
    room: 'Congress Hall',
    from: '13:00',
    to: '13:45',
  },
  {
    id: 'demo-s9',
    title: 'Co-create tomorrow',
    description: "A hands-on sprint turning the day's biggest questions into tangible concepts.",
    type: 'Workshop',
    room: 'Innovation Lab',
    from: '14:00',
    to: '15:00',
    capacity: 20,
  },
]

/** Every demo file already exists in `public/materials`, so all buttons work offline. */
const demoMaterials: Material[] = [
  {
    id: 'demo-m1',
    lectureId: 'demo-s1',
    title: 'Opening keynote slides',
    kind: 'slides',
    description: 'The full deck from the main stage, including the speaker notes.',
    fileUrl: '/materials/previews/opening-keynote.pdf',
    file: 'opening-keynote.pdf',
    size: '12.4 MB',
  },
  {
    id: 'demo-m2',
    lectureId: 'demo-s1',
    title: 'Keynote recording',
    kind: 'recording',
    description: 'Watch the opening keynote from start to finish.',
    fileUrl: '/materials/opening-keynote.webm',
    file: 'opening-keynote.webm',
    size: '75 KB',
  },
  {
    id: 'demo-m3',
    lectureId: 'demo-s1',
    title: 'Reading list',
    kind: 'link',
    description: 'Reports and articles referenced during the keynote.',
    url: '/materials/links/reading-list.html',
  },
  {
    id: 'demo-m4',
    lectureId: 'demo-s2',
    title: 'AI that works for everyone',
    kind: 'slides',
    description: 'Slides from the breakout, with the design principles we discussed.',
    fileUrl: '/materials/previews/ai-that-works-for-everyone.pdf',
    file: 'ai-that-works-for-everyone.pdf',
    size: '8.1 MB',
  },
  {
    id: 'demo-m5',
    lectureId: 'demo-s2',
    title: 'Designing AI people can trust',
    kind: 'document',
    description: 'A short take-home guide with the examples from the session.',
    fileUrl: '/materials/designing-ai-people-can-trust.pdf',
    file: 'designing-ai-people-can-trust.pdf',
    size: '1.9 MB',
  },
  {
    id: 'demo-m6',
    lectureId: 'demo-s3',
    title: 'The sustainable network',
    kind: 'slides',
    description: 'The infrastructure deck, including the energy numbers we shared.',
    fileUrl: '/materials/previews/the-sustainable-network.pdf',
    file: 'the-sustainable-network.pdf',
    size: '6.7 MB',
  },
  {
    id: 'demo-m7',
    lectureId: 'demo-s3',
    title: 'Sustainable networks report',
    kind: 'link',
    description: "The long-form report behind today's conversation.",
    url: '/materials/links/sustainable-networks-report.html',
  },
  {
    id: 'demo-m8',
    lectureId: 'demo-s5',
    title: 'Designing trust in a digital world',
    kind: 'slides',
    description: 'Practical principles and patterns from the walkthrough.',
    fileUrl: '/materials/previews/designing-trust.pdf',
    file: 'designing-trust.pdf',
    size: '9.3 MB',
  },
  {
    id: 'demo-m9',
    lectureId: 'demo-s5',
    title: 'Trust checklist',
    kind: 'document',
    description: 'A one-page checklist you can apply to your own product.',
    fileUrl: '/materials/trust-checklist.pdf',
    file: 'trust-checklist.pdf',
    size: '640 KB',
  },
  {
    id: 'demo-m10',
    lectureId: 'demo-s6',
    title: 'Open network lab guide',
    kind: 'document',
    description: 'Setup steps and exercises for the hands-on demos.',
    fileUrl: '/materials/open-network-lab-guide.pdf',
    file: 'open-network-lab-guide.pdf',
    size: '2.4 MB',
  },
  {
    id: 'demo-m11',
    lectureId: 'demo-s6',
    title: 'Connectivity demos',
    kind: 'link',
    description: 'Try the demos again from your own device.',
    url: '/materials/links/connectivity-demos.html',
  },
  {
    id: 'demo-m12',
    lectureId: 'demo-s7',
    title: 'Signals from the future',
    kind: 'slides',
    description: 'The five signals, with sources for further reading.',
    fileUrl: '/materials/previews/signals-from-the-future.pdf',
    file: 'signals-from-the-future.pdf',
    size: '7.5 MB',
  },
  {
    id: 'demo-m13',
    lectureId: 'demo-s7',
    title: 'Session recording',
    kind: 'recording',
    description: 'The full main-stage session, including the Q&A.',
    fileUrl: '/materials/signals-from-the-future.webm',
    file: 'signals-from-the-future.webm',
    size: '76 KB',
  },
  {
    id: 'demo-m14',
    lectureId: 'demo-s8',
    title: 'Panel recording',
    kind: 'recording',
    description: 'Three founders on turning a promising idea into change.',
    fileUrl: '/materials/from-idea-to-impact.webm',
    file: 'from-idea-to-impact.webm',
    size: '71 KB',
  },
  {
    id: 'demo-m15',
    lectureId: 'demo-s8',
    title: 'Founder playbook',
    kind: 'document',
    description: 'The framework the panel walked through, step by step.',
    fileUrl: '/materials/founder-playbook.pdf',
    file: 'founder-playbook.pdf',
    size: '3.2 MB',
  },
  {
    id: 'demo-m16',
    lectureId: 'demo-s9',
    title: 'Co-create tomorrow workbook',
    kind: 'slides',
    description: 'The sprint template, ready to reuse with your own team.',
    fileUrl: '/materials/previews/co-create-tomorrow.png',
    file: 'co-create-tomorrow.png',
    size: '5.6 MB',
  },
  {
    id: 'demo-m17',
    lectureId: 'demo-s9',
    title: 'Workshop toolkit',
    kind: 'link',
    description: 'Facilitation tips and extra canvases from the lab.',
    url: '/materials/links/workshop-toolkit.html',
  },
]

/** "14:30" → `{ hour: 14, minute: 30 }`. */
const parseTime = (value: string) => {
  const [hour, minute] = value.split(':').map(Number)
  return { hour, minute }
}

const buildSessions = (now: Date): SessionItem[] => {
  const today = venueWallClock(now, demoZone)

  const at = (value: string) => {
    const { hour, minute } = parseTime(value)
    return wallClockInstant({ year: today.year, month: today.month, day: today.day, hour, minute, second: 0 }, demoZone)
  }

  // No database behind the demo, so the visitor's own schedule and seats come
  // from `localStorage` while the rest of the venue is filled by `demoSeatBase`.
  const personal = readDemoPersonal()

  return demoSessions
    .map((session) => {
      const isEnrolled = personal.enrollments.includes(session.id)
      const capacity = session.capacity ?? null
      const taken = capacity === null ? 0 : (demoSeatBase[session.id] ?? 0) + (isEnrolled ? 1 : 0)
      return {
        id: session.id,
        title: session.title,
        description: session.description,
        speaker: session.speaker,
        type: session.type,
        room: session.room,
        roomColor: demoRooms[session.room] ?? '#6c63ff',
        startsAt: at(session.from),
        endsAt: at(session.to),
        capacity,
        enrolledCount: taken,
        isEnrolled,
        isInPersonalSchedule: personal.schedule.includes(session.id),
      }
    })
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.title.localeCompare(b.title))
}

export const demoGuide = (now = new Date()): EventGuide => ({
  event: { id: '', slug: 'tech-forward', name: 'Tech Forward', tagline: 'One day. New perspectives.' },
  venue: { city: demoCity, timeZone: demoZone, startsOn: buildSessions(now)[0]?.startsAt ?? null },
  sessions: buildSessions(now),
  materials: demoMaterials,
  roomColors: demoRooms,
  source: 'demo',
  reason: 'not-configured',
})
