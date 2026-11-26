import { useState } from 'react';
import { Outlet, useOutletContext, useLocation, Navigate } from 'react-router-dom';
import { Sidebar } from '@/components/Sidebar';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { useAuth } from '@/features/auth/AuthProvider';
import { cn } from '@/lib/utils';

export interface AppLayoutContext {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  hasSidebar: boolean;
  setHideSidebarOverride?: (hide: boolean) => void;
}

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [hideSidebarOverride, setHideSidebarOverride] = useState(false);
  const location = useLocation();
  const { user } = useAuth();

  // Enforce Project Lead-only access for Dibhakarsales@gmail.com across manual/direct routes
  const isProjectLeadOnlyUser =
    user?.email?.trim().toLowerCase() === 'dibhakarsales@gmail.com';
  const isAllowedProjectLeadPath =
    location.pathname === '/tasks' ||
    location.pathname.startsWith('/tasks/') ||
    location.pathname === '/project-lead' ||
    location.pathname.startsWith('/project-lead/');

  if (isProjectLeadOnlyUser && !isAllowedProjectLeadPath) {
    return <Navigate to="/project-lead" replace />;
  }

  // The Select Task page ("/tasks") and dedicated Project Lead routes must NOT display the global sidebar
  const isSelectTaskPage = location.pathname === '/tasks' || location.pathname === '/tasks/';
  const isProjectLeadRoute =
    location.pathname === '/project-lead' || location.pathname.startsWith('/project-lead/');
  const hasSidebar = !isSelectTaskPage && !isProjectLeadRoute && !hideSidebarOverride;

  const toggleSidebar = () => {
    setSidebarOpen((prev) => !prev);
  };

  return (
    <div className="flex min-h-screen bg-[var(--color-surface-secondary)] relative">
      {hasSidebar && <Sidebar open={sidebarOpen} onToggle={toggleSidebar} />}

      <div
        className={cn(
          'flex flex-1 flex-col min-w-0 transition-[margin] duration-200',
          hasSidebar && sidebarOpen ? 'md:ml-64' : 'ml-0'
        )}
      >
        <main className={cn('flex-1 min-w-0', !hasSidebar ? 'pb-0' : 'pb-20 md:pb-0')}>
          <Outlet context={{ sidebarOpen: hasSidebar && sidebarOpen, toggleSidebar, hasSidebar, setHideSidebarOverride }} />
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
}

export function useAppLayout() {
  const context = useOutletContext<AppLayoutContext>();
  return context || { sidebarOpen: true, toggleSidebar: () => {}, hasSidebar: true };
}
