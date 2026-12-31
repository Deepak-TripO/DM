import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Check your .env file.');
}

// Export Supabase client initialized from environment variables
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  realtime: {
    heartbeatIntervalMs: 30000,
    reconnectAfterMs: (tries: number) => Math.min(2000 * Math.pow(2, tries), 30000),
  },
});

// Pause token auto-refresh while offline or tab-hidden/suspended to avoid ERR_NAME_NOT_RESOLVED loops
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const syncSupabaseConnection = () => {
    const isOnline = navigator.onLine;
    const isVisible = document.visibilityState === 'visible';
    if (isOnline && isVisible) {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
    if (!isOnline) {
      void supabase.realtime.disconnect();
    }
  };

  window.addEventListener('online', syncSupabaseConnection);
  window.addEventListener('offline', syncSupabaseConnection);
  document.addEventListener('visibilitychange', syncSupabaseConnection);
}
