import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { Loader2, Clock, LogOut } from 'lucide-react';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, isPendingApproval, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-black">
        <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isPendingApproval) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-4 bg-black">
        <div className="w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center space-y-4">
          <Clock className="mx-auto h-7 w-7 text-[#00E5F0]" />

          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">
              Account Pending Approval
            </h2>
            <p className="text-xs text-[#BDBDBD] leading-relaxed">
              Your account is pending admin approval. Please wait for an administrator to approve access.
            </p>
          </div>

          <div className="px-3 py-2 rounded-lg bg-black border border-[#252525] text-xs font-medium text-[#00E5F0]">
            Status: Pending Admin Approval
          </div>

          <button
            onClick={() => signOut()}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-[#0D0D0D] border border-[#00E5F0] text-xs font-medium text-[#00E5F0] hover:bg-[#00E5F0]/10 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
