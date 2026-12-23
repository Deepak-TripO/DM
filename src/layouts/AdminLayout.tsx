import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAdmin } from '@/hooks/useAdmin';
import { useAuth } from '@/features/auth/AuthProvider';
import { AccessDenied } from '@/components/admin/AccessDenied';
import { AdminMobileBottomNav } from '@/components/AdminMobileBottomNav';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Users,
  HardDrive,
  FileText,
  Link2,
  Activity,
  FolderTree,
  CheckSquare,
  Settings,
  Mail,
  ArrowLeft,
  Loader2,
  LogOut,
  User,
} from 'lucide-react';

const adminNavItems = [
  { to: '/admin', icon: LayoutDashboard, label: 'Overview', end: true },
  { to: '/admin/users', icon: Users, label: 'Users' },
  { to: '/admin/storage', icon: HardDrive, label: 'Storage' },
  { to: '/admin/files', icon: FileText, label: 'Files' },
  { to: '/admin/shared-links', icon: Link2, label: 'Shared Links' },
  { to: '/admin/activity', icon: Activity, label: 'Activity' },
  { to: '/admin/categories', icon: FolderTree, label: 'Category' },
  { to: '/admin/tasks', icon: CheckSquare, label: 'Task' },
  { to: '/admin/settings', icon: Settings, label: 'Settings' },
  { to: '/admin/email-template', icon: Mail, label: 'Email Template' },
];

export default function AdminLayout() {
  const { isAdmin, loading } = useAdmin();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-black">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
          <span className="text-xs font-medium text-[#BDBDBD]">Verifying permissions...</span>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return <AccessDenied />;
  }

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-black text-white">
      {/* Desktop & Tablet Admin Sidebar */}
      <aside className="fixed left-0 top-0 z-30 hidden h-screen w-56 flex-col bg-[#0D0D0D] border-r border-[#252525] md:flex">
        <div className="flex h-[var(--header-height)] items-center justify-between px-4 border-b border-[#252525]">
          <div className="flex items-center gap-2">
            <img src="/dm-logo.png" alt="DM Logo" className="h-5 w-auto object-contain" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#00E5F0]">
              Admin
            </span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-2.5 py-3 overflow-y-auto scrollbar-none">
          {adminNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                  isActive ? 'nav-link-clean-active font-semibold' : 'nav-link-clean'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive ? 'text-[#00E5F0]' : 'text-[#BDBDBD]'
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-2.5 space-y-1.5 border-t border-[#252525]">
          <button
            onClick={() => navigate('/')}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white hover:bg-black border border-transparent hover:border-[#252525] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to App</span>
          </button>

          <button
            onClick={() => navigate('/profile')}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white hover:bg-black border border-transparent hover:border-[#252525] transition-colors cursor-pointer"
          >
            <User className="h-3.5 w-3.5" />
            <span className="truncate">Admin Profile</span>
          </button>

          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header Bar */}
      <div className="fixed left-0 right-0 top-0 z-40 flex h-12 items-center justify-between px-3 bg-[#0D0D0D] border-b border-[#252525] md:hidden">
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/')}
            className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-[#00E5F0] cursor-pointer"
            aria-label="Back to DM"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
            DM Admin
          </span>
        </div>
        <button
          onClick={handleLogout}
          className="rounded-lg p-1.5 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
          title="Logout"
          aria-label="Logout"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 bg-black pt-12 pb-16 md:ml-56 md:pt-0 md:pb-0">
        <Outlet />
      </main>

      <AdminMobileBottomNav />
    </div>
  );
}
