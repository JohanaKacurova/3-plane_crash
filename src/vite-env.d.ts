/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://xxxx.supabase.co */
  readonly VITE_SUPABASE_URL?: string
  /** Public (anon / publishable) key. Safe to ship: RLS protects the data. */
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Which row of `events` this deployment shows. Defaults to "tech-forward". */
  readonly VITE_EVENT_SLUG?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
