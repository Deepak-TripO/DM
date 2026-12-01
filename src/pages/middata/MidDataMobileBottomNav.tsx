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
  color: string;
  activeText: string;
  activeBg: string;
}[] = [
  {
    id: 'finance',
    label: 'Finance',
    icon: Receipt,
    color: '#4D94E8',
    activeText: '#2563EB',
    activeBg: 'rgba(59, 130, 246, 0.14)',
  },
  {
    id: 'project',
    label: 'Project',
    icon: FolderKanban,
    color: '#8B5CF6',
    activeText: '#8B5CF6',
    activeBg: 'rgba(139, 92, 246, 0.14)',
  },
  {
    id: 'student-project',
    label: 'Student',
    icon: GraduationCap,
    color: '#0EA5E9',
    activeText: '#0284C7',
    activeBg: 'rgba(14, 165, 233, 0.14)',
  },
  {
    id: 'files',
    label: 'My Files',
    icon: FolderOpen,
    color: '#10B981',
    activeText: '#059669',
    activeBg: 'rgba(16, 185, 129, 0.14)',
  },
  {
    id: 'trash',
    label: 'Trash',
    icon: Trash2,
    color: '#EF4444',
    activeText: '#DC2626',
    activeBg: 'rgba(239, 68, 68, 0.14)',
  },
  {
    id: 'admin',
    label: 'Admin',
    icon: ShieldCheck,
    color: '#0B438C',
    activeText: '#0B438C',
    activeBg: 'rgba(11, 67, 140, 0.14)',
  },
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
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around bg-[var(--neu-bg)] border-t border-[var(--color-border-light)]/60 shadow-lg px-1.5 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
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
            style={active ? { backgroundColor: item.activeBg, color: item.activeText } : undefined}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[11px] font-bold transition-all duration-150 flex-1 min-w-0 cursor-pointer ${
              active
                ? 'neu-pressed font-black shadow-xs'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            <Icon
              className={`h-5 w-5 shrink-0 transition-opacity ${active ? 'opacity-100' : 'opacity-70'}`}
              style={{ color: item.color }}
            />
            <span className="truncate max-w-[64px] text-[10px] tracking-tight">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
