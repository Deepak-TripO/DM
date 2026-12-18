import { Receipt, FolderKanban, FolderOpen, Clock, Trash2 } from 'lucide-react';
import type { MidFinanceSection } from './MidFinanceSidebar';

interface MidFinanceMobileBottomNavProps {
  activeSection: MidFinanceSection;
  onSectionChange: (section: MidFinanceSection) => void;
}

const navItems: {
  id: MidFinanceSection;
  label: string;
  icon: any;
}[] = [
  { id: 'finance', label: 'Finance', icon: Receipt },
  { id: 'project', label: 'Project', icon: FolderKanban },
  { id: 'files', label: 'My Files', icon: FolderOpen },
  { id: 'recent', label: 'Recent', icon: Clock },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export function MidFinanceMobileBottomNav({
  activeSection,
  onSectionChange,
}: MidFinanceMobileBottomNavProps) {
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around bg-[#000000] border-t border-[#252525] px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))]"
      aria-label="MID Finance Mobile Bottom Navigation"
    >
      {navItems.map((item) => {
        const active = activeSection === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSectionChange(item.id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors duration-150 flex-1 min-w-0 cursor-pointer ${
              active
                ? 'bg-[#00E5F0]/12 text-[#00E5F0] font-semibold'
                : 'text-[#BDBDBD] hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate max-w-[64px] text-[10px] tracking-tight">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
