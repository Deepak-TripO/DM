import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';

let inflightUserFetch: Promise<User | null> | null = null;

/**
 * Reads the authenticated user from Supabase's local session cache (0ms network cost),
 * falling back to a single coalesced network getUser() call only when needed.
 */
export async function getSessionUser(): Promise<User | null> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.user) {
      return session.user;
    }
  } catch {
    // Fall back to getUser below
  }

  if (!inflightUserFetch) {
    inflightUserFetch = supabase.auth
      .getUser()
      .then(({ data }) => data?.user ?? null)
      .catch(() => null)
      .finally(() => {
        inflightUserFetch = null;
      });
  }

  return inflightUserFetch;
}
