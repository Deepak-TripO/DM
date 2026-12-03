import { useEffect, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getActiveTasks } from '@/services/taskService';
import { Loader2 } from 'lucide-react';

const FinanceView = lazy(() =>
  import('@/pages/finance/FinanceView').then((m) => ({ default: m.FinanceView }))
);

function HomeLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
    </div>
  );
}

export default function HomePage() {
  const navigate = useNavigate();

  const { data: tasks = [], isLoading, isError } = useQuery({
    queryKey: ['activeTasks'],
    queryFn: getActiveTasks,
  });

  const financeTask = tasks.find((t) => t.name.trim().toLowerCase() === 'finance');

  useEffect(() => {
    if (!isLoading && (isError || !financeTask)) {
      navigate('/tasks', { replace: true });
    }
  }, [isLoading, isError, financeTask, navigate]);

  if (isLoading) {
    return <HomeLoader />;
  }

  if (!financeTask) {
    return null;
  }

  return (
    <div className="flex flex-col min-h-screen">
      <Suspense fallback={<HomeLoader />}>
        <FinanceView task={financeTask} />
      </Suspense>
    </div>
  );
}
