import { NavLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getTaskById } from '@/services/taskService';
import { isProjectLeadTaskName } from '@/services/projectLeadService';
import { Home, Folder, Share2, Clock, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const navItemsConfig = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/files', label: 'My Files', icon: Folder },
  { to: '/shared', label: 'Shared', icon: Share2 },
  { to: '/recent', label: 'Recent', icon: Clock },
  { to: '/trash', label: 'Trash', icon: Trash2 },
];

export function MobileBottomNav() {
  const location = useLocation();

  const isSelectTaskPage = location.pathname === '/tasks' || location.pathname === '/tasks/';
  const matchTaskPath = location.pathname.match(/^\/tasks\/([^\/]+)/);
  const taskId = matchTaskPath ? matchTaskPath[1] : null;

  const { data: currentTask } = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => getTaskById(taskId!),
    enabled: !!taskId && !isSelectTaskPage,
  });

  const isTripoLeadTask = !!currentTask && (
    currentTask.name.trim().toLowerCase().replace(/\s+/g, '').includes('tripolead') ||
    currentTask.name.trim().toLowerCase().includes('tripo')
  );
  const isFreelanceLeadTask = !!currentTask && (
    currentTask.name.trim().toLowerCase().replace(/\s+/g, '').includes('freelancelead') ||
    currentTask.name.trim().toLowerCase().includes('freelance')
  );
  const isMidFinanceTask = taskId === 'mid-finance' || (!!currentTask && (
    currentTask.name.trim().toLowerCase().replace(/\s+/g, '') === 'midfinance' ||
    currentTask.name.trim().toLowerCase() === 'mid finance' ||
    currentTask.name.trim().toLowerCase() === 'mid'
  ));
  const isMidDataTask = !!currentTask && (
    currentTask.name.trim().toLowerCase().replace(/\s+/g, '') === 'middata' ||
    currentTask.name.trim().toLowerCase() === 'mid data'
  );
  const isProjectLeadRoute =
    location.pathname === '/project-lead' || location.pathname.startsWith('/project-lead/');
  const isProjectLeadTask = !!currentTask && isProjectLeadTaskName(currentTask.name);

  if (
    isSelectTaskPage ||
    isProjectLeadRoute ||
    isTripoLeadTask ||
    isFreelanceLeadTask ||
    isMidFinanceTask ||
    isMidDataTask ||
    isProjectLeadTask
  ) {
    return null;
  }

  const isPathActive = (path: string) => {
    const p = location.pathname;
    if (path === '/home') {
      return p === '/home' || p === '/' || p.startsWith('/tasks');
    }
    if (path === '/files') {
      return p.startsWith('/files') || p.startsWith('/folders');
    }
    return p.startsWith(path);
  };

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around bg-[#0D0D0D] border-t border-[#252525] px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] md:hidden"
      aria-label="Mobile bottom navigation"
    >
      {navItemsConfig.map((item) => {
        const active = isPathActive(item.to);
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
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
    </nav>
  );
}
