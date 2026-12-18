import { Home, FolderOpen, Star, Clock, Trash2 } from 'lucide-react';
import type { FreelanceLeadTab } from './FreelanceLeadSidebar';

interface FreelanceLeadMobileBottomNavProps {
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

export function FreelanceLeadMobileBottomNav({ activeTab, onTabChange }: FreelanceLeadMobileBottomNavProps) {
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around bg-[#000000] border-t border-[#252525] px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))]"
      aria-label="Freelance Lead Mobile Bottom Navigation"
    >
      {navItems.map((item) => {
        const active = activeTab === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            onClick={() => onTabChange(item.id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors duration-150 flex-1 min-w-0 cursor-pointer ${
              active
                ? 'bg-[#00E5F0]/12 text-[#00E5F0] font-semibold'
                : 'text-[#BDBDBD] hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate max-w-[64px]">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
