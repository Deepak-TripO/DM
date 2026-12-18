import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  Home,
  Clock,
  Share2,
  Trash2,
  FolderOpen,
} from 'lucide-react';

interface FinanceSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const financeNavItems = [
  { to: '/tasks', icon: Home, label: 'Home' },
  { to: '/recent', icon: Clock, label: 'Recent' },
  { to: '/shared', icon: Share2, label: 'Shared' },
  { to: '/trash', icon: Trash2, label: 'Trash' },
  { to: '/files', icon: FolderOpen, label: 'My Files' },
];

export function FinanceSidebar({ isOpen, onClose }: FinanceSidebarProps) {
  if (!isOpen) return null;

  return (
    <>
      {/* Mobile Overlay Drawer (screens < lg) */}
      <div className="lg:hidden fixed inset-0 z-50 flex">
        <div
          className="fixed inset-0 bg-black/75 transition-opacity duration-200"
          onClick={onClose}
        />
        <aside className="relative z-50 flex h-full w-56 flex-col bg-[#000000] p-4 border-r border-[#252525]">
          <div className="flex items-center justify-between border-b border-[#252525] pb-3 mb-3">
            <button
              onClick={onClose}
              className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none"
              aria-label="Toggle navigation"
              title="Close sidebar"
            >
              <img src="/dm-logo.png" alt="DM Logo" className="h-7 w-auto object-contain" />
            </button>
          </div>

          <nav className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {financeNavItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors duration-150 border',
                    isActive
                      ? 'bg-[#00E5F0]/12 border-[#00E5F0] text-[#00E5F0] font-semibold'
                      : 'bg-transparent border-transparent text-[#BDBDBD] hover:text-white hover:bg-[#0D0D0D]'
                  )
                }
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>
      </div>

      {/* Desktop Fixed Full-Height Left Navigation Sidebar (screens >= lg) */}
      <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 z-30 h-screen w-56 flex-col bg-[#000000] p-4 border-r border-[#252525]">
        <div className="flex h-[var(--header-height)] items-center justify-between border-b border-[#252525] pb-3 mb-3">
          <button
            onClick={onClose}
            className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none"
            aria-label="Toggle navigation"
            title="Collapse sidebar"
          >
            <img src="/dm-logo.png" alt="DM Logo" className="h-7 w-auto object-contain" />
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto pr-1">
          {financeNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors duration-150 border',
                  isActive
                    ? 'bg-[#00E5F0]/12 border-[#00E5F0] text-[#00E5F0] font-semibold'
                    : 'bg-transparent border-transparent text-[#BDBDBD] hover:text-white hover:bg-[#0D0D0D]'
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
