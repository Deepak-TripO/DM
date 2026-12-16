import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function AccessDenied() {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-black p-4 text-center">
      <div className="w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 flex flex-col items-center">
        <ShieldAlert className="mb-3 h-7 w-7 text-red-400" />
        <h1 className="mb-1.5 text-base font-semibold text-white">Access Denied</h1>
        <p className="mb-5 text-xs text-[#BDBDBD]">
          You do not have permission to access the administration dashboard.
        </p>
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] hover:bg-[#33ECF5] px-4 py-2 text-xs font-semibold text-black transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}
