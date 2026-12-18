import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getActiveTasks } from '@/services/taskService';
import { isProjectLeadTaskName } from '@/services/projectLeadService';
import { useAppLayout } from '@/layouts/AppLayout';
import { Header } from '@/components/Header';
import { ProjectLeadView } from './ProjectLeadView';
import { Loader2, CheckSquare } from 'lucide-react';

/**
 * Direct route wrapper for /project-lead and /project-lead/home.
 * Resolves the user's Project Lead task without ever redirecting to Finance.
 */
export default function ProjectLeadRoutePage() {
  const navigate = useNavigate();
  const { setHideSidebarOverride } = useAppLayout();

  useEffect(() => {
    setHideSidebarOverride?.(true);
    return () => {
      setHideSidebarOverride?.(false);
    };
  }, [setHideSidebarOverride]);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['activeTasks'],
    queryFn: getActiveTasks,
  });

  const projectLeadTask = tasks.find((t) => isProjectLeadTaskName(t.name));

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
      </div>
    );
  }

  if (!projectLeadTask) {
    return (
      <div className="flex flex-col min-h-screen">
        <Header onLogoClick={() => navigate('/tasks')} />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="rounded-xl neu-card p-6 text-center flex flex-col items-center justify-center max-w-md w-full space-y-3">
            <CheckSquare className="h-7 w-7 text-[var(--color-danger)]" />
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Project Lead Task Not Found
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)]">
              This task does not exist or you do not have permission to access it.
            </p>
            <button
              type="button"
              onClick={() => navigate('/tasks')}
              className="neu-btn-primary rounded-lg px-4 py-2 text-xs font-semibold text-black cursor-pointer"
            >
              Back to Tasks
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <ProjectLeadView task={projectLeadTask} />;
}
