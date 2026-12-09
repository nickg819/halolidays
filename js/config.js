// Public client config. The publishable key is public by design; RLS is the guard.
// Placeholders are replaced by the orchestrator once the Supabase project exists.

/** @type {string} Supabase project URL. */
export const SUPABASE_URL = '[SUPABASE URL]';

/** @type {string} Supabase publishable (anon) key. */
export const SUPABASE_KEY = '[SUPABASE KEY]';

/** @type {string | null} RSVP deadline as an ISO date (YYYY-MM-DD), or null until set. */
export const RSVP_BY = null;
