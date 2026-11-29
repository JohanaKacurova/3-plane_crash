import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/** The guide runs on demo data whenever the two env vars are missing. */
export const supabaseConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null

/** Which event this deployment shows. Matches `events.slug` in the database. */
export const eventSlug = import.meta.env.VITE_EVENT_SLUG?.trim() || 'tech-forward'

export const materialsBucket = 'materials'

/** `https://abcdefghij.supabase.co` → `abcdefghij`, used for dashboard links. */
export const supabaseProjectRef = url?.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i)?.[1] ?? null

/** Where the organiser can paste SQL in one click, when the project ref is known. */
export const supabaseSqlEditorUrl = supabaseProjectRef
  ? `https://supabase.com/dashboard/project/${supabaseProjectRef}/sql/new`
  : null

/**
 * Turns a `storage_path` into something a browser can open.
 * Demo rows store a plain `/materials/...` path instead, which is served from
 * `public/` and needs no translation.
 */
export const storageUrl = (path?: string | null): string | null => {
  if (!path) return null
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('/')) return path
  if (!supabase) return null
  return supabase.storage.from(materialsBucket).getPublicUrl(path).data.publicUrl
}
