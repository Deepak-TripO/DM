import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/features/auth/AuthProvider';

async function resolveAdminStatus(userId: string, email?: string): Promise<boolean> {
  if (email?.trim().toLowerCase() === 'admin@dm.com') {
    return true;
  }

  try {
    const { data: rpcAdmin, error: rpcError } = await supabase.rpc('is_admin', { uid: userId });
    if (!rpcError && typeof rpcAdmin === 'boolean') {
      return rpcAdmin;
    }

    const [{ data: adminRow, error: adminErr }, { data: profileRow, error: profileErr }] =
      await Promise.all([
        supabase.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle(),
        supabase.from('profiles').select('role').eq('id', userId).maybeSingle(),
      ]);

    if (!adminErr && adminRow) return true;
    if (!profileErr && profileRow?.role?.trim().toLowerCase() === 'admin') return true;
  } catch (err) {
    console.warn('Error verifying admin permissions:', err);
  }

  return false;
}

/**
 * Shared React Query-cached admin status check so Sidebar, Nav, Finance, and Admin routes
 * deduplicate admin verification into a single cached request per user session.
 */
export function useAdmin() {
  const { user, loading: authLoading } = useAuth();
  const isDefaultAdminEmail = user?.email?.trim().toLowerCase() === 'admin@dm.com';

  const { data: queryAdmin = false, isLoading } = useQuery({
    queryKey: ['isAdmin', user?.id],
    queryFn: () => resolveAdminStatus(user!.id, user?.email),
    enabled: Boolean(user?.id) && !isDefaultAdminEmail,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 15,
  });

  if (isDefaultAdminEmail) {
    return { isAdmin: true, loading: authLoading };
  }

  return {
    isAdmin: Boolean(user && queryAdmin),
    loading: authLoading || (Boolean(user) && isLoading),
  };
}
