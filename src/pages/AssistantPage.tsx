import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { useAuth } from '../hooks/useAuth'
import { useEventGuide } from '../hooks/useEventGuide'
import { goTo, showSchedule } from '../hooks/useHashRoute'
import { usePersonalActions } from '../hooks/usePersonalActions'
import {
  assistantNotConnectedMessage,
  confirmProposal,
  n8nChatConfigured,
  readOrCreateChatSessionId,
  sendChatMessage,
  startNewChatSession,
  type ConfirmDecision,
  type ConfirmResultItem,
  type Proposal,
  type ProposalItem,
} from '../lib/n8nChat'

/**
 * The planning assistant.
 *
 * The page only presents the conversation. Reading the programme and writing to
 * the schedule both happen server-side inside the n8n workflow, under the
 * visitor's own Supabase token — so the chat never mutates anything on its own:
 * a suggestion is written only after the visitor presses Approve.
 */

const starterPrompts = [
  'Build me a full schedule, I like AI and design',
  'Which workshops still have free seats?',
  'Plan my afternoon without clashes',
]

const askAgainText = 'Give me another option'

/** Local card state; `not_selected` is set here when a sibling option wins. */
type CardStatus =
  | 'pending'
  | 'applying'
  | 'applied'
  | 'rejected'
  | 'failed'
  | 'expired'
  | 'superseded'
  | 'not_found'
  | 'not_selected'

type ProposalView = {
  proposal: Proposal
  status: CardStatus
  /** Per-session outcome, only after a successful approval. */
  results?: ConfirmResultItem[]
  /** Server message or a local explanation, shown under the timeline. */
  message?: string
}

type ChatEntry = {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: string
  proposals?: ProposalView[]
  isError?: boolean
}

let entryCounter = 0

const createEntry = (
  role: ChatEntry['role'],
  text: string,
  extra: Pick<ChatEntry, 'proposals' | 'isError'> = {},
): ChatEntry => {
  entryCounter += 1
  return {
    id: `entry-${entryCounter}`,
    role,
    text,
    timestamp: new Date().toISOString(),
    ...(extra.proposals?.length ? { proposals: extra.proposals } : {}),
    ...(extra.isError ? { isError: true } : {}),
  }
}

const messageTime = (timestamp: string) => {
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/* ------------------------------------------------------------ timeline rows */

const freeTimeThresholdMs = 30 * 60_000

type TimelineRow =
  | { kind: 'item'; key: string; item: ProposalItem }
  | { kind: 'gap'; key: string; minutes: number; from: string; to: string }

/** Inserts a display-only "Free time" row for every gap of 30 min or more. */
const buildTimeline = (items: ProposalItem[]): TimelineRow[] => {
  const rows: TimelineRow[] = []
  items.forEach((item, index) => {
    const previous = items[index - 1]
    const previousEnd = previous ? Date.parse(previous.ends_at) : Number.NaN
    const nextStart = Date.parse(item.starts_at)
    if (previous && Number.isFinite(previousEnd) && Number.isFinite(nextStart) && nextStart - previousEnd >= freeTimeThresholdMs) {
      rows.push({
        kind: 'gap',
        key: `gap-${index}`,
        minutes: Math.round((nextStart - previousEnd) / 60_000),
        from: previous.local_end,
        to: item.local_start,
      })
    }
    rows.push({ kind: 'item', key: `${item.session_id}-${index}`, item })
  })
  return rows
}

const itemBadge = (item: ProposalItem) => {
  if (item.type === 'remove' || item.type === 'unenroll') return { text: 'Remove', tone: 'remove' }
  if (item.needs_seat) return { text: 'Seat reserved', tone: 'seat' }
  return { text: 'Open – no seat needed', tone: 'open' }
}

const itemMeta = (item: ProposalItem) => [item.room, item.speaker, item.session_type].filter(Boolean).join(' · ')

const itemTime = (item: ProposalItem) =>
  item.local_end ? `${item.local_start}–${item.local_end}` : item.local_start

/* ------------------------------------------------------------ card statuses */

const statusBadge = (status: CardStatus) => {
  switch (status) {
    case 'applying':
      return 'Saving…'
    case 'applied':
      return 'Applied'
    case 'rejected':
      return 'Rejected'
    case 'not_selected':
      return 'Not selected'
    case 'superseded':
      return 'Superseded'
    case 'expired':
      return 'Expired'
    case 'not_found':
      return 'Not found'
    case 'failed':
      return 'Not applied'
    default:
      return ''
  }
}

const isFailure = (status: CardStatus) =>
  status === 'failed' || status === 'expired' || status === 'superseded' || status === 'not_found'

/* ------------------------------------------------------------- option groups */

type ProposalGroup = { key: string; options: ProposalView[] }

/** Same non-empty `group_key` = alternatives for one slot. */
const groupProposals = (proposals: ProposalView[]): ProposalGroup[] => {
  const groups: ProposalGroup[] = []
  const byKey = new Map<string, ProposalGroup>()
  for (const view of proposals) {
    const key = view.proposal.group_key
    if (!key) {
      groups.push({ key: `solo-${view.proposal.id}`, options: [view] })
      continue
    }
    const existing = byKey.get(key)
    if (existing) existing.options.push(view)
    else {
      const group: ProposalGroup = { key, options: [view] }
      byKey.set(key, group)
      groups.push(group)
    }
  }
  return groups
}

/* --------------------------------------------------------------- proposal card */

type ProposalCardProps = {
  view: ProposalView
  /** 1-based position inside a group of alternatives; 0 = standalone. */
  optionNumber: number
  optionCount: number
  disabled: boolean
  busy: boolean
  onDecide: (decision: ConfirmDecision) => void
  onAskAgain: () => void
}

export function AssistantProposalCard({
  view,
  optionNumber,
  optionCount,
  disabled,
  busy,
  onDecide,
  onAskAgain,
}: ProposalCardProps) {
  const { proposal, status } = view
  const pending = status === 'pending'
  const applying = status === 'applying'
  const locked = disabled || busy || !pending
  const badge = statusBadge(status)
  const timeline = buildTimeline(proposal.items)
  const showOptionLabel = optionCount > 1 && optionNumber > 0

  return (
    <article className={`assistant-proposal is-${status}`} aria-busy={applying}>
      <header className="assistant-proposal-head">
        <div className="assistant-proposal-heading">
          {showOptionLabel && <span className="assistant-option">Option {optionNumber}</span>}
          <h4>{proposal.label}</h4>
        </div>
        {badge && <span className="assistant-badge">{badge}</span>}
      </header>

      {proposal.summary && <p className="assistant-proposal-summary">{proposal.summary}</p>}

      {timeline.length > 0 && (
        <ol className="assistant-timeline" aria-label={`Sessions in ${proposal.label}`}>
          {timeline.map((row) =>
            row.kind === 'gap' ? (
              <li className="assistant-timeline-gap" key={row.key}>
                <span className="assistant-timeline-gap-label">Free time</span>
                <span className="assistant-timeline-gap-length">
                  {row.from && row.to ? `${row.from}–${row.to} · ` : ''}
                  {row.minutes} min
                </span>
              </li>
            ) : (
              <li className="assistant-timeline-row" key={row.key}>
                <span className="assistant-timeline-time">{itemTime(row.item)}</span>
                <span className="assistant-timeline-line" aria-hidden="true" />
                <div className="assistant-timeline-body">
                  <b>{row.item.title || 'Session'}</b>
                  {itemMeta(row.item) && <small>{itemMeta(row.item)}</small>}
                </div>
                <span className={`assistant-item-badge is-${itemBadge(row.item).tone}`}>
                  {itemBadge(row.item).text}
                </span>
              </li>
            ),
          )}
        </ol>
      )}

      {status === 'applied' && (
        <div className="assistant-outcome is-applied">
          <p className="assistant-outcome-title">
            <Icon name="check" /> Added to your schedule ✓
          </p>
          {view.results && view.results.length > 0 && (
            <ul className="assistant-results">
              {view.results.map((result, index) => (
                <li className={result.ok ? 'is-ok' : 'is-bad'} key={`${result.session_id}-${index}`}>
                  <span aria-hidden="true">{result.ok ? '✓' : '✗'}</span>
                  <span>{result.title || result.session_id}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {status === 'rejected' && (
        <div className="assistant-outcome">
          <p className="assistant-outcome-title">Rejected</p>
          <p className="assistant-outcome-hint">Nothing was changed in your schedule.</p>
        </div>
      )}

      {status === 'not_selected' && (
        <div className="assistant-outcome">
          <p className="assistant-outcome-title">Not selected</p>
          <p className="assistant-outcome-hint">{view.message || 'Another option from this suggestion was approved.'}</p>
        </div>
      )}

      {isFailure(status) && (
        <div className="assistant-outcome is-failed">
          <p className="assistant-outcome-title">{status === 'expired' ? 'This suggestion expired' : 'Not applied'}</p>
          {view.message && <p className="assistant-outcome-message">{view.message}</p>}
          <p className="assistant-outcome-hint">Ask the assistant again for a fresh suggestion.</p>
        </div>
      )}

      {pending || applying ? (
        <div className="assistant-proposal-foot">
          <button
            type="button"
            className="assistant-proposal-btn is-approve"
            onClick={() => onDecide('approve')}
            disabled={locked}
            aria-busy={applying}
          >
            {applying ? <span className="assistant-spinner" aria-hidden="true" /> : <Icon name="check" />}
            {applying ? 'Saving…' : 'Approve'}
          </button>
          <button
            type="button"
            className="assistant-proposal-btn is-reject"
            onClick={() => onDecide('reject')}
            disabled={locked}
          >
            <Icon name="close" /> Reject
          </button>
        </div>
      ) : isFailure(status) ? (
        <div className="assistant-proposal-foot">
          <button type="button" className="assistant-proposal-btn is-approve" onClick={onAskAgain}>
            <Icon name="sparkle" /> Ask again
          </button>
        </div>
      ) : null}
    </article>
  )
}

/* ------------------------------------------------------------------------- page */

export function AssistantPage() {
  const { guide, refresh } = useEventGuide()
  const { user } = useAuth()
  const { openAuth, needsAccount } = usePersonalActions()

  const [messages, setMessages] = useState<ChatEntry[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState<{ messageId: string; proposalId: string } | null>(null)
  const [sessionId, setSessionId] = useState(() => readOrCreateChatSessionId())
  const logRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  /* Bumped by "New chat" so a reply to the abandoned thread is never rendered. */
  const generation = useRef(0)

  const connected = n8nChatConfigured

  // Keep the newest message (and the typing indicator) in view.
  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [messages, sending])

  useEffect(() => () => abortRef.current?.abort(), [])

  const pushMessage = (entry: ChatEntry) => setMessages((current) => [...current, entry])

  const requestSignIn = () => {
    if (needsAccount) openAuth('signIn')
  }

  const patchProposals = useCallback(
    (messageId: string, update: (proposals: ProposalView[]) => ProposalView[]) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId && message.proposals ? { ...message, proposals: update(message.proposals) } : message,
        ),
      )
    },
    [],
  )

  const decide = async (messageId: string, view: ProposalView, decision: ConfirmDecision) => {
    if (view.status !== 'pending' || busy) return

    const proposalId = view.proposal.id
    const groupKey = view.proposal.group_key
    setBusy({ messageId, proposalId })
    patchProposals(messageId, (list) =>
      list.map((item) => (item.proposal.id === proposalId ? { ...item, status: 'applying', message: undefined } : item)),
    )

    const result = await confirmProposal(proposalId, decision)
    setBusy(null)

    if (result.status === 'unauthorized') {
      // The token expired between reading it and the request landing.
      patchProposals(messageId, (list) =>
        list.map((item) => (item.proposal.id === proposalId ? { ...item, status: 'pending' } : item)),
      )
      pushMessage(createEntry('assistant', result.message, { isError: true }))
      requestSignIn()
      return
    }

    if (result.status === 'applied') {
      patchProposals(messageId, (list) =>
        list.map((item) => {
          if (item.proposal.id === proposalId) return { ...item, status: 'applied', results: result.results }
          // Only one alternative in a group can win.
          if (groupKey && item.proposal.group_key === groupKey && item.status === 'pending') {
            return { ...item, status: 'not_selected' }
          }
          return item
        }),
      )
      // Seats and schedule rows live in the guide, so re-read it for My Schedule.
      await refresh()
      return
    }

    if (result.status === 'rejected') {
      patchProposals(messageId, (list) =>
        list.map((item) => (item.proposal.id === proposalId ? { ...item, status: 'rejected' } : item)),
      )
      return
    }

    const status: CardStatus = result.status === 'network' ? 'failed' : result.status
    patchProposals(messageId, (list) =>
      list.map((item) => (item.proposal.id === proposalId ? { ...item, status, message: result.message } : item)),
    )
  }

  const askAgain = () => {
    setDraft(askAgainText)
    inputRef.current?.focus()
  }

  const send = async (raw?: string) => {
    const text = (raw ?? draft).trim()
    if (!text || sending || !connected) return

    const eventId = guide.event.id
    if (!eventId) {
      pushMessage(createEntry('assistant', assistantNotConnectedMessage, { isError: true }))
      return
    }

    pushMessage(createEntry('user', text))
    setDraft('')
    setSending(true)

    const controller = new AbortController()
    abortRef.current = controller
    const thread = generation.current

    // The token is read per request: it can be refreshed or expire mid-conversation.
    const result = await sendChatMessage(text, sessionId, eventId, controller.signal)

    // A new conversation started while this request was in flight.
    if (thread !== generation.current) return

    abortRef.current = null
    setSending(false)

    if (!result.ok) {
      pushMessage(createEntry('assistant', result.message, result.signInRequired ? { isError: true } : {}))
      if (result.signInRequired) requestSignIn()
      return
    }

    pushMessage(
      createEntry('assistant', result.reply, {
        proposals: result.proposals.map((proposal) => ({ proposal, status: 'pending' as const })),
      }),
    )
  }

  const newChat = () => {
    generation.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    setSessionId(startNewChatSession())
    setMessages([])
    setDraft('')
    setSending(false)
    setBusy(null)
  }

  return (
    <>
      <section className="hero assistant-hero">
        <div className="hero-glow" />
        <div className="container-xl position-relative pt-5 pb-5">
          <div className="event-kicker">
            <span className="magenta">AI PLANNING</span>
            <i />
            <span>{guide.venue.city.toUpperCase()}</span>
            <i />
            <span>{guide.sessions.length} SESSIONS</span>
          </div>

          <div className="row g-5 align-items-end mt-4">
            <div className="col-lg-8">
              <h1 className="hero-title">
                Plan your day with <span>AI</span>
              </h1>
              <p className="hero-copy mt-4">
                Tell the assistant what you care about and it builds a programme around the real rooms, times and live
                seat counts — no clashes, no guesswork.
              </p>
              <div className="hero-actions">
                <button className="hero-cta" onClick={showSchedule}>
                  Back to the programme <Icon name="arrow" />
                </button>
                <button className="hero-cta hero-cta-secondary" onClick={() => goTo('home', { view: 'mine' })}>
                  <Icon name="calendar" /> My schedule
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="assistant-section">
        <div className="container-xl">
          <div className="assistant-shell">
            <div className="assistant-chat">
              <div className="assistant-chat-head">
                <span className="assistant-avatar">
                  <Icon name="sparkle" />
                </span>
                <div className="assistant-chat-title">
                  <h2>Schedule assistant</h2>
                  <p>Knows the programme, the rooms and how many seats are left.</p>
                </div>
                <div className="assistant-chat-tools">
                  <span className={`assistant-status${connected ? '' : ' is-demo'}`}>
                    {connected ? 'n8n connected' : 'Not connected'}
                  </span>
                  {user && <span className="assistant-me">{user.email}</span>}
                  {messages.length > 0 && (
                    <button type="button" className="assistant-new" onClick={newChat}>
                      New chat
                    </button>
                  )}
                </div>
              </div>

              <div className="assistant-log" ref={logRef} role="log" aria-live="polite" aria-label="Conversation">
                {messages.length === 0 && !sending && (
                  <div className="assistant-intro">
                    <span className="assistant-intro-icon">
                      <Icon name="sparkle" />
                    </span>
                    <h3>What should your day look like?</h3>
                    <p>
                      Ask for sessions by topic, a clash-free timetable, or what still has seats. The assistant
                      suggests a plan, and nothing is booked until you approve it.
                    </p>
                    {!connected && <p className="assistant-intro-note">{assistantNotConnectedMessage}</p>}
                  </div>
                )}

                {messages.map((message) => {
                  const time = messageTime(message.timestamp)
                  const groups = groupProposals(message.proposals ?? [])
                  return (
                    <div
                      className={`assistant-msg ${message.role}${groups.length > 0 ? ' has-proposals' : ''}`}
                      key={message.id}
                    >
                      {message.role === 'assistant' && (
                        <span className="assistant-msg-avatar">
                          <Icon name="sparkle" />
                        </span>
                      )}
                      <div className="assistant-msg-body">
                        {message.text && (
                          <div className={`assistant-bubble${message.isError ? ' is-error' : ''}`}>{message.text}</div>
                        )}
                        {groups.length > 0 && (
                          <div className="assistant-proposal-list">
                            {groups.map((group) => {
                              const cards = group.options.map((view, index) => (
                                <AssistantProposalCard
                                  key={view.proposal.id}
                                  view={view}
                                  optionNumber={group.options.length > 1 ? index + 1 : 0}
                                  optionCount={group.options.length}
                                  disabled={sending || busy !== null}
                                  busy={busy?.messageId === message.id && busy.proposalId === view.proposal.id}
                                  onDecide={(decision) => void decide(message.id, view, decision)}
                                  onAskAgain={askAgain}
                                />
                              ))

                              return group.options.length > 1 ? (
                                <section className="assistant-proposal-group" key={group.key}>
                                  <p className="assistant-proposal-group-head">Choose one option</p>
                                  <div className="assistant-proposal-options">{cards}</div>
                                </section>
                              ) : (
                                <div className="assistant-proposal-single" key={group.key}>
                                  {cards}
                                </div>
                              )
                            })}
                          </div>
                        )}
                        {time && <span className="assistant-msg-time">{time}</span>}
                      </div>
                    </div>
                  )
                })}

                {sending && (
                  <div className="assistant-msg assistant">
                    <span className="assistant-msg-avatar">
                      <Icon name="sparkle" />
                    </span>
                    <div className="assistant-bubble assistant-typing" aria-label="The assistant is thinking">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                )}
              </div>

              <div className="assistant-composer-wrap">
                {connected && (
                  <div className="assistant-prompts" role="group" aria-label="Suggested prompts">
                    {starterPrompts.map((prompt) => (
                      <button
                        type="button"
                        className="assistant-prompt"
                        key={prompt}
                        onClick={() => void send(prompt)}
                        disabled={sending}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  className="assistant-composer"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void send()
                  }}
                >
                  <label className="visually-hidden" htmlFor="assistant-input">
                    Message the schedule assistant
                  </label>
                  <input
                    id="assistant-input"
                    ref={inputRef}
                    className="assistant-input"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={
                      connected ? 'Ask for a plan, or a session that still has seats…' : assistantNotConnectedMessage
                    }
                    autoComplete="off"
                    disabled={sending || !connected}
                  />
                  <button className="assistant-send" type="submit" disabled={sending || !connected || !draft.trim()}>
                    <Icon name="send" /> Send
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
