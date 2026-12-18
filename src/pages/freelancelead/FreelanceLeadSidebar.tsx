import { cn } from '@/lib/utils';
import { Home, Clock, Trash2, FolderOpen, Star } from 'lucide-react';

export type FreelanceLeadTab = 'home' | 'files' | 'starred' | 'recent' | 'trash';

interface FreelanceLeadSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: FreelanceLeadTab;
  onTabChange: (tab: FreelanceLeadTab) => void;
}

const navItems: { id: FreelanceLeadTab; label: string; icon: any }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'files', label: 'My Files', icon: FolderOpen },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'recent', label: 'Recent', icon: Clock },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export function FreelanceLeadSidebar({ isOpen, onClose, activeTab, onTabChange }: FreelanceLeadSidebarProps) {
  if (!isOpen) return null;

  return (
    <>
      {/* Desktop Fixed Left Sidebar (screens >= lg) */}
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
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={cn(
                  'w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors duration-150 text-left cursor-pointer border',
                  isActive
                    ? 'bg-[#00E5F0]/12 border-[#00E5F0] text-[#00E5F0] font-semibold'
                    : 'bg-transparent border-transparent text-[#BDBDBD] hover:text-white hover:bg-[#0D0D0D]'
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
