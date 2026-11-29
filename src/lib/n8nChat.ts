/**
 * The bridge between the app and the n8n planning assistant.
 *
 * One endpoint does both jobs:
 *  - a message in gives `{ reply, proposals }` back,
 *  - `{ proposal_id, decision }` in applies or rejects one proposal.
 *
 * The browser never writes anything itself: the workflow reads the programme,
 * the occupancy and the visitor's schedule from Supabase under the visitor's own
 * token (RLS applies), and performs every write — with capacity and clash checks
 * — on the server.
 *
 * Identity is only ever the bearer token. Nothing here throws: a missing URL, a
 * dead network, an expired token or an unexpected payload all come back as a
 * normal result the chat can render.
 */

import { supabase } from './supabase'

/* --------------------------------------------------------------- endpoints */

/*
 * Both values live in .env and may be relative ("/n8n/webhook-test/…"), which
 * the Vite dev server proxies to n8n and therefore avoids a CORS preflight.
 * Neither URL is ever hard-coded here.
 */
export const chatWebhookUrl = import.meta.env.VITE_N8N_CHAT_WEBHOOK_URL?.trim() ?? ''
export const confirmWebhookUrl = import.meta.env.VITE_N8N_CONFIRM_WEBHOOK_URL?.trim() ?? ''

/** Both URLs are required; with either missing nothing is ever sent. */
export const n8nChatConfigured = Boolean(chatWebhookUrl && confirmWebhookUrl)

export const assistantNotConnectedMessage = 'Assistant is not connected yet'

/* -------------------------------------------------------------------- types */

export type ProposalActionType = 'enroll' | 'add' | 'unenroll' | 'remove'

export type ProposalAction = {
  type: ProposalActionType
  session_id: string
  allow_overlap?: boolean
}

/** One session inside a proposal. `items` is already sorted by time. */
export type ProposalItem = {
  type: ProposalActionType
  session_id: string
  title: string
  /** "Name · Company". */
  speaker: string
  room: string
  /** Talk, Workshop, Keynote… */
  session_type: string
  /** "11:00" on the venue's clock, ready to display. */
  local_start: string
  /** "12:00" on the venue's clock, ready to display. */
  local_end: string
  /** ISO UTC instant; used only to measure the gaps between items. */
  starts_at: string
  /** ISO UTC instant; used only to measure the gaps between items. */
  ends_at: string
  /** True when the session has limited capacity and needs a reserved seat. */
  needs_seat: boolean
}

/** One suggestion the assistant made. Nothing is written until it is approved. */
export type Proposal = {
  id: string
  /** `""` = standalone; the same non-empty key marks alternatives for one slot. */
  group_key: string
  label: string
  summary: string
  /** Reference only — `items` is what the card displays. */
  actions: ProposalAction[]
  items: ProposalItem[]
}

export type ChatReply =
  | { ok: true; reply: string; proposals: Proposal[] }
  | { ok: false; message: string; signInRequired?: boolean; notConfigured?: boolean }

export type ConfirmResultItem = {
  ok: boolean
  type: string
  title: string
  session_id: string
}

export type ConfirmStatus = 'applied' | 'rejected' | 'failed' | 'expired' | 'superseded' | 'not_found'

export type ConfirmResult =
  | { ok: true; status: 'applied'; results: ConfirmResultItem[] }
  | { ok: true; status: 'rejected' }
  | {
      ok: false
      status: Exclude<ConfirmStatus, 'applied' | 'rejected'> | 'unauthorized' | 'network'
      message: string
    }

export type ConfirmDecision = 'approve' | 'reject'

/* --------------------------------------------------------------------- auth */

const signInAgainMessage = 'Not signed in or session expired. Sign in again.'

const assistantNoAnswerMessage = 'The assistant did not answer, try again.'

/**
 * Always reads the session again: a token cached across a long conversation is
 * exactly the token that expires mid-chat.
 */
const readAccessToken = async (): Promise<string | null> => {
  if (!supabase) return null
  try {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? null
  } catch {
    return null
  }
}

/* ---------------------------------------------------------- conversation id */

const randomId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const chatSessionKey = 'eventGuide.n8nChatSession.v1'

/**
 * One conversation id per browser, so a reload continues the same n8n chat
 * memory instead of starting a new thread. `startNewChatSession()` resets it.
 */
export const readOrCreateChatSessionId = (): string => {
  const created = randomId('chat')
  if (typeof window === 'undefined') return created
  try {
    const stored = window.localStorage.getItem(chatSessionKey)?.trim()
    if (stored) return stored
    window.localStorage.setItem(chatSessionKey, created)
    return created
  } catch {
    // Private mode with storage disabled: the caller keeps the id in memory.
    return created
  }
}

export const startNewChatSession = (): string => {
  const created = randomId('chat')
  try {
    window.localStorage.setItem(chatSessionKey, created)
  } catch {
    // Storage is optional; the returned id still works for this page view.
  }
  return created
}

/* -------------------------------------------------------------- reply parsing */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const readText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const proposalActionTypes: ProposalActionType[] = ['enroll', 'add', 'unenroll', 'remove']

const readActionType = (value: unknown): ProposalActionType | null => {
  const type = readText(value).toLowerCase()
  return proposalActionTypes.includes(type as ProposalActionType) ? (type as ProposalActionType) : null
}

const normalizeAction = (value: unknown): ProposalAction | null => {
  if (!isRecord(value)) return null
  const type = readActionType(value.type)
  const sessionId = readText(value.session_id)
  if (!type || !sessionId) return null
  return {
    type,
    session_id: sessionId,
    ...(value.allow_overlap === true ? { allow_overlap: true } : {}),
  }
}

const normalizeItem = (value: unknown): ProposalItem | null => {
  if (!isRecord(value)) return null
  const type = readActionType(value.type)
  const sessionId = readText(value.session_id)
  if (!type || !sessionId) return null
  return {
    type,
    session_id: sessionId,
    title: readText(value.title),
    speaker: readText(value.speaker),
    room: readText(value.room),
    session_type: readText(value.session_type),
    local_start: readText(value.local_start),
    local_end: readText(value.local_end),
    starts_at: readText(value.starts_at),
    ends_at: readText(value.ends_at),
    needs_seat: value.needs_seat === true,
  }
}

const normalizeProposal = (value: unknown): Proposal | null => {
  if (!isRecord(value)) return null
  const id = readText(value.id)
  const label = readText(value.label)
  if (!id || !label) return null

  return {
    id,
    group_key: readText(value.group_key),
    label,
    summary: readText(value.summary),
    actions: Array.isArray(value.actions)
      ? value.actions.map(normalizeAction).filter((action): action is ProposalAction => action !== null)
      : [],
    items: Array.isArray(value.items)
      ? value.items.map(normalizeItem).filter((item): item is ProposalItem => item !== null)
      : [],
  }
}

/** n8n may wrap the last node's item once, depending on the output node. */
const wrappers = ['json', 'data', 'body', 'result']

const unwrap = (payload: unknown, key: 'reply' | 'proposals', depth = 0): unknown => {
  if (depth > 4) return undefined
  if (Array.isArray(payload)) {
    /* n8n happily answers with a one-element item list. */
    for (const entry of payload) {
      const found = unwrap(entry, key, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!isRecord(payload)) return undefined
  if (payload[key] !== undefined) return payload[key]
  for (const wrapper of wrappers) {
    if (payload[wrapper] !== undefined) {
      const found = unwrap(payload[wrapper], key, depth + 1)
      if (found !== undefined) return found
    }
  }
  return undefined
}

/** Last resort for a node that answers with a bare string or a list of strings. */
const readPlainText = (payload: unknown, depth = 0): string => {
  if (depth > 4 || payload === null || payload === undefined) return ''
  if (typeof payload === 'string') return payload.trim()
  if (Array.isArray(payload)) {
    for (const entry of payload) {
      const found = readPlainText(entry, depth + 1)
      if (found) return found
    }
    return ''
  }
  if (isRecord(payload)) {
    for (const wrapper of wrappers) {
      if (payload[wrapper] !== undefined) {
        const found = readPlainText(payload[wrapper], depth + 1)
        if (found) return found
      }
    }
  }
  return ''
}

const parseChatReply = (payload: unknown): { reply: string; proposals: Proposal[] } => {
  const reply = readText(unwrap(payload, 'reply')) || readPlainText(payload)

  const rawProposals = unwrap(payload, 'proposals')
  const proposals = Array.isArray(rawProposals)
    ? rawProposals.map(normalizeProposal).filter((proposal): proposal is Proposal => proposal !== null)
    : []

  return { reply, proposals }
}

const normalizeResults = (value: unknown): ConfirmResultItem[] =>
  Array.isArray(value)
    ? value.filter(isRecord).map((item) => ({
        ok: item.ok === true,
        type: readText(item.type),
        title: readText(item.title),
        session_id: readText(item.session_id),
      }))
    : []

const readError = (payload: unknown) => (isRecord(payload) ? readText(payload.error) : '')

/* -------------------------------------------------------------------- posting */

const post = async (
  url: string,
  body: unknown,
  accessToken: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Response> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort)
  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}

const readJson = async (response: Response): Promise<unknown> => {
  const raw = await response.text()
  if (!raw.trim()) return raw
  try {
    return JSON.parse(raw) as unknown
  } catch {
    // A plain-text answer is still a valid payload.
    return raw
  }
}

/* -------------------------------------------------------------------- sending */

const chatTimeoutMs = 60_000
const confirmTimeoutMs = 30_000

/**
 * Sends one message. `conversationId` keeps the thread's memory on the n8n side
 * and `eventId` tells the workflow which programme to plan.
 */
export const sendChatMessage = async (
  message: string,
  conversationId: string,
  eventId: string,
  signal?: AbortSignal,
): Promise<ChatReply> => {
  if (!n8nChatConfigured) {
    return { ok: false, notConfigured: true, message: assistantNotConnectedMessage }
  }

  const text = message.trim()
  if (!text) return { ok: false, message: 'Type a message first.' }

  const token = await readAccessToken()
  if (!token) return { ok: false, signInRequired: true, message: signInAgainMessage }

  try {
    const response = await post(
      chatWebhookUrl,
      { message: text, conversation_id: conversationId, event_id: eventId },
      token,
      chatTimeoutMs,
      signal,
    )
    const payload = await readJson(response)

    if (response.status === 401) {
      return { ok: false, signInRequired: true, message: readError(payload) || signInAgainMessage }
    }
    if (!response.ok) return { ok: false, message: assistantNoAnswerMessage }

    const parsed = parseChatReply(payload)
    if (!parsed.reply && parsed.proposals.length === 0) {
      return { ok: false, message: assistantNoAnswerMessage }
    }

    return { ok: true, reply: parsed.reply, proposals: parsed.proposals }
  } catch {
    return { ok: false, message: assistantNoAnswerMessage }
  }
}

/* ------------------------------------------------------- confirming a proposal */

/**
 * Records the visitor's decision on one proposal. Approval only ever happens
 * here, from a button — never from text typed into the chat. The server owns the
 * transaction: either every action of the proposal lands, or none of them does.
 */
export const confirmProposal = async (
  proposalId: string,
  decision: ConfirmDecision,
  signal?: AbortSignal,
): Promise<ConfirmResult> => {
  if (!n8nChatConfigured) {
    return { ok: false, status: 'failed', message: assistantNotConnectedMessage }
  }
  if (!proposalId) {
    return { ok: false, status: 'failed', message: 'This suggestion is no longer available.' }
  }

  const token = await readAccessToken()
  if (!token) return { ok: false, status: 'unauthorized', message: signInAgainMessage }

  try {
    const response = await post(
      confirmWebhookUrl,
      { proposal_id: proposalId, decision },
      token,
      confirmTimeoutMs,
      signal,
    )
    const payload = await readJson(response)

    if (response.status === 401) {
      return { ok: false, status: 'unauthorized', message: readError(payload) || signInAgainMessage }
    }
    if (!isRecord(payload)) {
      return { ok: false, status: 'failed', message: assistantNoAnswerMessage }
    }

    const status = readText(payload.status)
    if (status === 'applied') return { ok: true, status: 'applied', results: normalizeResults(payload.results) }
    if (status === 'rejected') return { ok: true, status: 'rejected' }

    if (status === 'expired' || status === 'superseded' || status === 'not_found' || status === 'failed') {
      return { ok: false, status, message: readText(payload.message) || assistantNoAnswerMessage }
    }

    return { ok: false, status: 'failed', message: readText(payload.message) || assistantNoAnswerMessage }
  } catch {
    return { ok: false, status: 'network', message: assistantNoAnswerMessage }
  }
}
