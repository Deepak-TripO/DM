import { useAuth } from '@/features/auth/AuthProvider';
import { useNavigate } from 'react-router-dom';
import { LogOut, ArrowLeft } from 'lucide-react';

interface AdminHeaderProps {
  title: string;
}

export function AdminHeader({ title }: AdminHeaderProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-20 flex h-[var(--header-height)] items-center justify-between bg-[#0D0D0D] border-b border-[#252525] px-3 md:px-5">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="hidden sm:inline-block text-[11px] font-semibold uppercase tracking-wider text-[#00E5F0]">
          Admin
        </span>
        <span className="hidden sm:inline-block text-[#252525]">/</span>
        <h1 className="truncate text-sm font-semibold text-white">{title}</h1>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => navigate('/')}
          className="hidden items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#00E5F0] px-2.5 py-1.5 text-xs font-medium text-[#00E5F0] hover:bg-[#00E5F0]/10 transition-colors sm:flex cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to App</span>
        </button>

        <div className="hidden md:flex items-center gap-2 rounded-lg bg-black border border-[#252525] px-2.5 py-1">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#00E5F0] text-black text-[10px] font-bold">
            {user?.email?.[0]?.toUpperCase() || 'A'}
          </span>
          <span className="text-xs font-medium text-[#BDBDBD]">{user?.email || 'Admin'}</span>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-red-500/60 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          title="Logout"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
