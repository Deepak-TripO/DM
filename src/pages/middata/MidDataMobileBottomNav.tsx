import { Receipt, FolderKanban, GraduationCap, FolderOpen, Trash2, ShieldCheck } from 'lucide-react';
import type { MidDataSection } from './MidDataSidebar';

interface MidDataMobileBottomNavProps {
  activeSection: MidDataSection;
  onSectionChange: (section: MidDataSection) => void;
}

const navItems: {
  id: MidDataSection;
  label: string;
  icon: typeof Receipt;
}[] = [
  { id: 'finance', label: 'Finance', icon: Receipt },
  { id: 'project', label: 'Project', icon: FolderKanban },
  { id: 'student-project', label: 'Student', icon: GraduationCap },
  { id: 'files', label: 'My Files', icon: FolderOpen },
  { id: 'trash', label: 'Trash', icon: Trash2 },
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
];

/**
 * Dedicated MID DATA mobile bottom navigation including Student Project and excluding Recent.
 */
export function MidDataMobileBottomNav({
  activeSection,
  onSectionChange,
}: MidDataMobileBottomNavProps) {
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around bg-black border-t border-[#252525] px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))]"
      aria-label="MID DATA Mobile Bottom Navigation"
    >
      {navItems.map((item) => {
        const active = activeSection === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSectionChange(item.id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium transition-colors flex-1 min-w-0 cursor-pointer ${
              active
                ? 'bg-[#00E5F0] text-black font-semibold'
                : 'text-[#BDBDBD] hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate max-w-[64px] tracking-tight">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
