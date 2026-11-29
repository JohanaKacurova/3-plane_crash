/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://xxxx.supabase.co */
  readonly VITE_SUPABASE_URL?: string
  /** Public (anon / publishable) key. Safe to ship: RLS protects the data. */
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Which row of `events` this deployment shows. Defaults to "tech-forward". */
  readonly VITE_EVENT_SLUG?: string
  /** n8n Chat/Webhook trigger URL for the AI planning assistant. */
  readonly VITE_N8N_CHAT_WEBHOOK_URL?: string
  /** n8n webhook that applies or rejects one assistant proposal. */
  readonly VITE_N8N_CONFIRM_WEBHOOK_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
