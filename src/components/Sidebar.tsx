import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAdmin } from '@/hooks/useAdmin';
import {
  Home,
  FolderOpen,
  Clock,
  Share2,
  Trash2,
  ShieldCheck,
} from 'lucide-react';

interface SidebarProps {
  open: boolean;
  onToggle: () => void;
}

const navItems = [
  { to: '/home', icon: Home, label: 'Home' },
  { to: '/recent', icon: Clock, label: 'Recent' },
  { to: '/shared', icon: Share2, label: 'Shared' },
  { to: '/trash', icon: Trash2, label: 'Trash' },
  { to: '/files', icon: FolderOpen, label: 'My Files' },
];

export function Sidebar({ open, onToggle }: SidebarProps) {
  const { isAdmin } = useAdmin();
  const location = useLocation();

  const isItemActive = (itemTo: string) => {
    const path = location.pathname;
    if (itemTo === '/home') {
      return path === '/home' || path === '/' || path.startsWith('/tasks');
    }
    if (itemTo === '/files') {
      return path.startsWith('/files') || path.startsWith('/folders');
    }
    return path.startsWith(itemTo);
  };

  if (!open) return null;

  return (
    <aside className="fixed left-0 top-0 bottom-0 z-30 hidden md:flex h-screen w-56 flex-col bg-[#0D0D0D] border-r border-[#252525] transition-all duration-200">
      <div className="flex h-[var(--header-height)] items-center px-4 border-b border-[#252525]">
        <button
          onClick={onToggle}
          className="cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-[#00E5F0] rounded flex items-center"
          aria-label="Toggle navigation"
          title="Toggle sidebar"
        >
          <img src="/dm-logo.png" alt="DM Logo" className="h-6 w-auto object-contain" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3 scrollbar-none">
        {navItems.map((item) => {
          const active = isItemActive(item.to);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                active ? 'nav-link-clean-active font-semibold' : 'nav-link-clean'
              )}
            >
              <item.icon
                className={cn('h-4 w-4 shrink-0', active ? 'text-[#00E5F0]' : 'text-[#BDBDBD]')}
              />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {isAdmin && (
          <>
            <div className="mx-2 my-3 h-px bg-[#252525]" />
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                  isActive ? 'nav-link-clean-active font-semibold' : 'nav-link-clean'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <ShieldCheck
                    className={cn('h-4 w-4 shrink-0', isActive ? 'text-[#00E5F0]' : 'text-[#BDBDBD]')}
                  />
                  <span>Admin</span>
                </>
              )}
            </NavLink>
          </>
        )}
      </nav>
    </aside>
  );
}
