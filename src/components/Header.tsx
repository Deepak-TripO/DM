import { useNavigate, useLocation } from 'react-router-dom';
import { ShieldCheck, User, LogOut, Upload, CheckSquare } from 'lucide-react';
import { useAdmin } from '@/hooks/useAdmin';
import { useAuth } from '@/features/auth/AuthProvider';
import { cn } from '@/lib/utils';

interface HeaderProps {
  title?: string;
  onUploadClick?: () => void;
  onSearch?: (query: string) => void;
  onLogoClick?: () => void;
  sidebarOpen?: boolean;
}

export function Header({ title, onUploadClick, onLogoClick, sidebarOpen }: HeaderProps) {
  const { isAdmin } = useAdmin();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <header
        className={cn(
          'fixed top-0 right-0 z-30 flex h-[var(--header-height)] items-center justify-between gap-2 bg-[#0D0D0D] px-3 md:px-5 border-b border-[#252525] transition-[left] duration-200 left-0',
          sidebarOpen && 'md:left-56'
        )}
      >
      <div className="flex items-center gap-2.5 min-w-0">
        {/* Mobile logo */}
        <button
          onClick={onLogoClick || (() => navigate('/home'))}
          className="md:hidden cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-[#00E5F0] rounded flex items-center shrink-0"
          aria-label="DM logo"
        >
          <img src="/dm-logo.png" alt="DM Logo" className="h-6 w-auto object-contain" />
        </button>

        {/* Desktop logo when sidebar is collapsed */}
        {!sidebarOpen && (
          <button
            onClick={onLogoClick}
            className="hidden md:flex cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-[#00E5F0] rounded items-center shrink-0"
            aria-label="DM logo"
            title={onLogoClick ? 'Toggle navigation sidebar' : 'DM'}
          >
            <img src="/dm-logo.png" alt="DM Logo" className="h-6 w-auto object-contain" />
          </button>
        )}

        {title && (
          <h1 className="truncate text-sm font-semibold text-white">{title}</h1>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <button
          onClick={() => navigate('/tasks')}
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
            location.pathname.startsWith('/tasks')
              ? 'bg-[#00E5F0]/15 text-[#00E5F0] border border-[#00E5F0]'
              : 'bg-[#0D0D0D] text-[#00E5F0] border border-[#00E5F0] hover:bg-[#00E5F0]/10'
          )}
          aria-label="Task"
        >
          <CheckSquare className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Task</span>
        </button>

        {isAdmin && (
          <button
            onClick={() => navigate('/admin')}
            className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#00E5F0] px-2.5 py-1.5 text-xs font-medium text-[#00E5F0] hover:bg-[#00E5F0]/10 transition-colors cursor-pointer"
            aria-label="Admin Dashboard"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Admin</span>
          </button>
        )}

        {onUploadClick && (
          <button
            onClick={onUploadClick}
            className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] hover:bg-[#33ECF5] px-3 py-1.5 text-xs font-semibold text-black transition-colors cursor-pointer"
            aria-label="Upload file"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Upload</span>
          </button>
        )}

        <button
          onClick={() => navigate('/profile')}
          className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] px-2.5 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-[#00E5F0] transition-colors cursor-pointer"
          aria-label="Profile"
        >
          <User className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Profile</span>
        </button>

        <button
          onClick={handleSignOut}
          className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-red-500/60 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          aria-label="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
    <div className="h-[var(--header-height)] w-full shrink-0" aria-hidden="true" />
    </>
  );
}
