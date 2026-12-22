import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { getActiveTasks, type TaskItem } from '@/services/taskService';
import { MidFinanceView } from '@/pages/midfinance/MidFinanceView';
import { MidDataSidebar, type MidDataSection } from './MidDataSidebar';
import { MidDataMobileBottomNav } from './MidDataMobileBottomNav';
import { lazyRetry } from '@/lib/lazyRetry';
import { Loader2, ArrowRightLeft } from 'lucide-react';
import { toast } from 'sonner';

const StudentProjectSection = lazyRetry(() =>
  import('./StudentProjectSection').then((m) => ({ default: m.StudentProjectSection }))
);
const MidDataAdminSection = lazyRetry(() =>
  import('./MidDataAdminSection').then((m) => ({ default: m.MidDataAdminSection }))
);
const MidDataProjectsSection = lazyRetry(() =>
  import('./MidDataProjectsSection').then((m) => ({ default: m.MidDataProjectsSection }))
);
const MidDataMetaAdsSection = lazyRetry(() =>
  import('./MidDataMetaAdsSection').then((m) => ({ default: m.MidDataMetaAdsSection }))
);

function SectionSpinner() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
    </div>
  );
}

interface MidDataViewProps {
  task: TaskItem;
}

const MID_DATA_SECTIONS: MidDataSection[] = [
  'finance',
  'project',
  'student-project',
  'meta',
  'admin',
];

/**
 * MID DATA task workspace with Student Project Tracker, Meta Ads Management, and Admin Invoice management.
 */
export function MidDataView({ task }: MidDataViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [projectResetKey, setProjectResetKey] = useState(0);
  const [studentProjectResetKey, setStudentProjectResetKey] = useState(0);
  const [metaResetKey, setMetaResetKey] = useState(0);
  const [adminResetKey, setAdminResetKey] = useState(0);
  const [navigatingToFinance, setNavigatingToFinance] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const handleNavigateMidToFinance = async () => {
    if (navigatingToFinance) return;
    setNavigatingToFinance(true);
    try {
      const tasks = await queryClient.fetchQuery({
        queryKey: ['activeTasks'],
        queryFn: getActiveTasks,
        staleTime: 1000 * 60,
      });
      const financeTask = tasks.find(
        (t) => t.name.trim().toLowerCase() === 'finance'
      );
      if (!financeTask) {
        toast.error('Finance task is not available for your account.');
        return;
      }
      navigate(`/tasks/${financeTask.id}`);
    } catch {
      toast.error('Unable to open the Finance task.');
    } finally {
      setNavigatingToFinance(false);
    }
  };

  useEffect(() => {
    const section = searchParams.get('section');
    if (section === 'trash') {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('section', 'meta');
          return next;
        },
        { replace: true }
      );
      return;
    }
    if (section === 'maintenance') {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('section', 'project');
          next.set('projectTab', 'maintenance');
          return next;
        },
        { replace: true }
      );
      return;
    }

    const hasSpId = section !== 'student-project' && searchParams.has('studentProjectId');
    const hasProjectParams =
      section !== 'project' &&
      (searchParams.has('projectId') ||
        searchParams.has('projectTab') ||
        searchParams.has('metaSection') ||
        searchParams.has('metaProjectId'));
    const hasAdminParams =
      section !== 'admin' && (searchParams.has('adminView') || searchParams.has('invoiceTab'));

    if (hasSpId || hasProjectParams || hasAdminParams) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (hasSpId) next.delete('studentProjectId');
          if (hasProjectParams) {
            next.delete('projectId');
            next.delete('projectTab');
            next.delete('metaSection');
            next.delete('metaProjectId');
          }
          if (hasAdminParams) {
            next.delete('adminView');
            next.delete('invoiceTab');
          }
          return next;
        },
        { replace: true }
      );
    }
  }, [searchParams, setSearchParams]);

  return (
    <MidFinanceView
      task={task}
      allowedSections={MID_DATA_SECTIONS}
      enableOutgoingCompanyName
      disableMobileSidebar
      renderFinanceShortcut={() => (
        <button
          type="button"
          onClick={handleNavigateMidToFinance}
          disabled={navigatingToFinance}
          className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-60"
          title="Switch to the separate Finance task"
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          <span>MID to Finance</span>
        </button>
      )}
      renderSidebar={({ isOpen, onClose, activeSection, onSectionChange }) => (
        <MidDataSidebar
          isOpen={isOpen}
          onClose={onClose}
          activeSection={(activeSection as MidDataSection) || 'finance'}
          onSectionChange={(section) => {
            if (section === 'project') {
              setProjectResetKey((k) => k + 1);
            }
            if (section === 'student-project') {
              setStudentProjectResetKey((k) => k + 1);
            }
            if (section === 'meta') {
              setMetaResetKey((k) => k + 1);
            }
            if (section === 'admin') {
              setAdminResetKey((k) => k + 1);
            }
            onSectionChange(section);
          }}
        />
      )}
      renderMobileNav={({ activeSection, onSectionChange }) => (
        <MidDataMobileBottomNav
          activeSection={(activeSection as MidDataSection) || 'finance'}
          onSectionChange={(section) => {
            if (section === 'project') {
              setProjectResetKey((k) => k + 1);
            }
            if (section === 'student-project') {
              setStudentProjectResetKey((k) => k + 1);
            }
            if (section === 'meta') {
              setMetaResetKey((k) => k + 1);
            }
            if (section === 'admin') {
              setAdminResetKey((k) => k + 1);
            }
            onSectionChange(section);
          }}
        />
      )}
      renderExtraSection={(section) => {
        if (section === 'project') {
          return (
            <Suspense fallback={<SectionSpinner />}>
              <MidDataProjectsSection taskId={task.id} resetSignal={projectResetKey} />
            </Suspense>
          );
        }
        if (section === 'student-project') {
          return (
            <Suspense fallback={<SectionSpinner />}>
              <StudentProjectSection taskId={task.id} resetSignal={studentProjectResetKey} />
            </Suspense>
          );
        }
        if (section === 'meta') {
          return (
            <Suspense fallback={<SectionSpinner />}>
              <MidDataMetaAdsSection taskId={task.id} resetSignal={metaResetKey} />
            </Suspense>
          );
        }
        if (section === 'admin') {
          return (
            <Suspense fallback={<SectionSpinner />}>
              <MidDataAdminSection taskId={task.id} resetSignal={adminResetKey} />
            </Suspense>
          );
        }
        return null;
      }}
    />
  );
}
