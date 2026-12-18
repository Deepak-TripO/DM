import { cn } from '@/lib/utils';
import {
  Clock,
  Trash2,
  FolderOpen,
  Receipt,
  FolderKanban,
} from 'lucide-react';

export type MidFinanceSection = 'finance' | 'project' | 'files' | 'recent' | 'trash';

interface MidFinanceSidebarProps {
  isOpen: boolean;
  onClose: () => void;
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

export function MidFinanceSidebar({
  isOpen,
  onClose,
  activeSection,
  onSectionChange,
}: MidFinanceSidebarProps) {
  if (!isOpen) return null;

  const handleSelectSection = (section: MidFinanceSection) => {
    onSectionChange(section);
    onClose();
  };

  const renderNavItems = (isMobile: boolean) => (
    <nav className="flex-1 space-y-1.5 overflow-y-auto pr-1">
      {navItems.map((item) => {
        const isActive = activeSection === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => (isMobile ? handleSelectSection(item.id) : onSectionChange(item.id))}
            className={cn(
              'w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors text-left cursor-pointer border',
              isActive
                ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
                : 'bg-transparent text-[#BDBDBD] border-transparent hover:bg-[#0D0D0D] hover:text-white hover:border-[#252525]'
            )}
          >
            <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-black' : 'text-[#BDBDBD]')} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Mobile Overlay Drawer (screens < lg) */}
      <div className="lg:hidden fixed inset-0 z-50 flex">
        <div
          className="fixed inset-0 bg-black/70 transition-opacity duration-200"
          onClick={onClose}
        />
        <aside className="relative z-50 flex h-full w-56 flex-col bg-black p-4 border-r border-[#252525]">
          {/* Header with Clickable DM Product Logo */}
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

          {renderNavItems(true)}
        </aside>
      </div>

      {/* Desktop Fixed Full-Height Left Navigation Sidebar (screens >= lg) */}
      <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 z-30 h-screen w-56 flex-col bg-black p-4 border-r border-[#252525]">
        {/* Header with Clickable DM Product Logo */}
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

        {renderNavItems(false)}
      </aside>
    </>
  );
}
