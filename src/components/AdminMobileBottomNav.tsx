import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FolderTree,
  CheckSquare,
  MoreHorizontal,
  HardDrive,
  FileText,
  Link2,
  Activity,
  Settings,
  Mail,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const adminPrimaryItems = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/admin/users', label: 'Users', icon: Users, exact: false },
  { to: '/admin/categories', label: 'Category', icon: FolderTree, exact: false },
  { to: '/admin/tasks', label: 'Task', icon: CheckSquare, exact: false },
];

const moreMenuItems = [
  { to: '/admin/storage', label: 'Storage', icon: HardDrive },
  { to: '/admin/files', label: 'Files', icon: FileText },
  { to: '/admin/shared-links', label: 'Shared Links', icon: Link2 },
  { to: '/admin/activity', label: 'Activity', icon: Activity },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
  { to: '/admin/email-template', label: 'Email Template', icon: Mail },
];

export function AdminMobileBottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isPathActive = (item: { to: string; exact?: boolean }) => {
    if (item.exact) {
      return location.pathname === '/admin' || location.pathname === '/admin/';
    }
    return location.pathname.startsWith(item.to);
  };

  const isMoreActive =
    moreOpen || moreMenuItems.some((m) => location.pathname.startsWith(m.to));

  const handleNavigate = (path: string) => {
    setMoreOpen(false);
    navigate(path);
  };

  return (
    <>
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around bg-[#0D0D0D] border-t border-[#252525] px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] md:hidden"
        aria-label="Mobile Admin bottom navigation"
      >
        {adminPrimaryItems.map((item) => {
          const active = isPathActive(item);
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              onClick={() => setMoreOpen(false)}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors flex-1 min-w-0',
                active
                  ? 'bg-[#00E5F0]/10 text-[#00E5F0] font-semibold'
                  : 'text-[#BDBDBD] hover:text-white'
              )}
            >
              <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-[#00E5F0]' : 'text-[#BDBDBD]')} />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </NavLink>
          );
        })}

        <button
          onClick={() => setMoreOpen((prev) => !prev)}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors flex-1 min-w-0 cursor-pointer',
            isMoreActive
              ? 'bg-[#00E5F0]/10 text-[#00E5F0] font-semibold'
              : 'text-[#BDBDBD] hover:text-white'
          )}
          aria-label="More admin options"
        >
          <MoreHorizontal className="h-4 w-4 shrink-0" />
          <span className="truncate max-w-[64px]">More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/75 md:hidden">
          <div className="flex-1" onClick={() => setMoreOpen(false)} />
          <div className="relative w-full rounded-t-2xl bg-[#0D0D0D] border-t border-[#252525] p-4 max-h-[80vh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-[#252525]">
              <h2 className="text-sm font-semibold text-white">Admin Menu</h2>
              <button
                onClick={() => setMoreOpen(false)}
                className="rounded-lg bg-black border border-[#252525] p-1.5 text-[#BDBDBD] hover:text-[#00E5F0] cursor-pointer"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              {moreMenuItems.map((m) => {
                const Icon = m.icon;
                const active = location.pathname.startsWith(m.to);
                return (
                  <button
                    key={m.to}
                    onClick={() => handleNavigate(m.to)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                      active ? 'nav-link-clean-active font-semibold' : 'nav-link-clean'
                    )}
                  >
                    <Icon className={cn('h-4 w-4', active ? 'text-[#00E5F0]' : 'text-[#BDBDBD]')} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
