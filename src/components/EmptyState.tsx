import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center rounded-xl bg-[#0D0D0D] border border-[#252525]">
      <Icon className="mb-2.5 h-7 w-7 text-[#00E5F0]" />
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-[#BDBDBD]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
