import { useState, useEffect, Suspense } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getActiveTasks, getTaskById, getTaskFiles } from '@/services/taskService';
import type { TaskItem } from '@/services/taskService';
import type { FileItem } from '@/types';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { FileCardSkeleton } from '@/components/LoadingSkeleton';
import { FileIcon } from '@/components/FileIcon';
import { isProjectLeadTaskName } from '@/services/projectLeadService';
import { formatBytes, formatRelativeTime } from '@/utils';
import { CheckSquare, Grid3X3, List, Eye, Download, MoreVertical, HardDrive, Loader2 } from 'lucide-react';
import { getSignedUrl } from '@/services/fileService';
import { lazyRetry } from '@/lib/lazyRetry';
import { toast } from 'sonner';
import { useAppLayout } from '@/layouts/AppLayout';

// Lazy-load each task workspace on demand so opening one task never downloads other workspaces
const FilePreviewModal = lazyRetry(() =>
  import('@/features/files/preview/FilePreviewModal').then((m) => ({ default: m.FilePreviewModal }))
);
const FinanceView = lazyRetry(() =>
  import('@/pages/finance/FinanceView').then((m) => ({ default: m.FinanceView }))
);
const MidFinanceView = lazyRetry(() =>
  import('@/pages/midfinance/MidFinanceView').then((m) => ({ default: m.MidFinanceView }))
);
const MidDataView = lazyRetry(() =>
  import('@/pages/middata/MidDataView').then((m) => ({ default: m.MidDataView }))
);
const TripoLeadView = lazyRetry(() =>
  import('@/pages/tripolead/TripoLeadView').then((m) => ({ default: m.TripoLeadView }))
);
const FreelanceLeadView = lazyRetry(() =>
  import('@/pages/freelancelead/FreelanceLeadView').then((m) => ({ default: m.FreelanceLeadView }))
);
const ProofView = lazyRetry(() =>
  import('@/pages/proof/ProofView').then((m) => ({ default: m.ProofView }))
);
const ProjectLeadView = lazyRetry(() =>
  import('@/pages/projectlead/ProjectLeadView').then((m) => ({ default: m.ProjectLeadView }))
);

function TaskWorkspaceFallback() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center bg-black">
      <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
    </div>
  );
}

export default function TasksPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const navigate = useNavigate();
  const { sidebarOpen, toggleSidebar, hasSidebar, setHideSidebarOverride } = useAppLayout();
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);

  // Query active tasks for selection
  const { data: tasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ['activeTasks'],
    queryFn: getActiveTasks,
    enabled: !taskId,
  });

  // Query selected task details & files
  const { data: selectedTask, isLoading: loadingTask } = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => getTaskById(taskId!),
    enabled: !!taskId,
  });

  const isFinanceTask = !!selectedTask && selectedTask.name.trim().toLowerCase() === 'finance';
  const isMidFinanceTask = !!selectedTask && (
    selectedTask.name.trim().toLowerCase().replace(/\s+/g, '') === 'midfinance' ||
    selectedTask.name.trim().toLowerCase() === 'mid finance' ||
    selectedTask.name.trim().toLowerCase() === 'mid'
  );
  const isMidDataTask = !!selectedTask && (
    selectedTask.name.trim().toLowerCase().replace(/\s+/g, '') === 'middata' ||
    selectedTask.name.trim().toLowerCase() === 'mid data'
  );
  const isTripoLeadTask = !!selectedTask && (
    selectedTask.name.trim().toLowerCase().replace(/\s+/g, '').includes('tripolead') ||
    selectedTask.name.trim().toLowerCase().includes('tripo')
  );
  const isFreelanceLeadTask = !!selectedTask && (
    selectedTask.name.trim().toLowerCase().replace(/\s+/g, '').includes('freelancelead') ||
    selectedTask.name.trim().toLowerCase().includes('freelance')
  );
  const isProofTask = !!selectedTask && (
    selectedTask.name.trim().toLowerCase().replace(/\s+/g, '').includes('proof') ||
    selectedTask.name.trim().toLowerCase().includes('proof')
  );
  const isProjectLeadTask = !!selectedTask && isProjectLeadTaskName(selectedTask.name);

  useEffect(() => {
    if (
      isTripoLeadTask ||
      isFreelanceLeadTask ||
      isProofTask ||
      isMidFinanceTask ||
      isMidDataTask ||
      isProjectLeadTask
    ) {
      setHideSidebarOverride?.(true);
    } else {
      setHideSidebarOverride?.(false);
    }
    return () => {
      setHideSidebarOverride?.(false);
    };
  }, [
    isTripoLeadTask,
    isFreelanceLeadTask,
    isProofTask,
    isMidFinanceTask,
    isMidDataTask,
    isProjectLeadTask,
    setHideSidebarOverride,
  ]);

  const { data: taskFiles = [], isLoading: loadingFiles } = useQuery({
    queryKey: ['taskFiles', taskId],
    queryFn: () => getTaskFiles(taskId!),
    enabled:
      !!taskId &&
      !!selectedTask &&
      !isFinanceTask &&
      !isMidFinanceTask &&
      !isMidDataTask &&
      !isTripoLeadTask &&
      !isFreelanceLeadTask &&
      !isProofTask &&
      !isProjectLeadTask,
  });

  const handleDownload = async (file: FileItem) => {
    try {
      const url = await getSignedUrl(file.storage_path);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      toast.error('Failed to download file');
    }
  };

  if (selectedTask && isFinanceTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <FinanceView task={selectedTask} />
      </Suspense>
    );
  }

  if (selectedTask && isMidFinanceTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <MidFinanceView task={selectedTask} />
      </Suspense>
    );
  }

  if (selectedTask && isMidDataTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <MidDataView task={selectedTask} />
      </Suspense>
    );
  }

  if (selectedTask && isTripoLeadTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <TripoLeadView task={selectedTask} />
      </Suspense>
    );
  }

  if (selectedTask && isFreelanceLeadTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <FreelanceLeadView task={selectedTask} />
      </Suspense>
    );
  }

  if (selectedTask && isProofTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <ProofView task={selectedTask} />
      </Suspense>
    );
  }

  if (selectedTask && isProjectLeadTask) {
    return (
      <Suspense fallback={<TaskWorkspaceFallback />}>
        <ProjectLeadView task={selectedTask} />
      </Suspense>
    );
  }


  return (
    <div className="flex flex-col min-h-screen bg-black">
      <Header onLogoClick={hasSidebar ? toggleSidebar : undefined} sidebarOpen={sidebarOpen} />

      <div className="flex-1 space-y-4 p-3 md:p-5 max-w-7xl mx-auto w-full">
        {/* Task Detail View */}
        {taskId ? (
          loadingTask ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => <FileCardSkeleton key={i} />)}
            </div>
          ) : !selectedTask ? (
            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[240px]">
              <CheckSquare className="mb-3 h-7 w-7 text-red-400" />
              <h2 className="text-sm font-semibold text-white">Task Not Found or Access Denied</h2>
              <p className="mt-1 text-xs text-[#BDBDBD] max-w-sm">
                This task does not exist or you do not have permission to access it.
              </p>
            </div>
          ) : isFinanceTask ? (
            <Suspense fallback={<TaskWorkspaceFallback />}>
              <FinanceView task={selectedTask} />
            </Suspense>
          ) : isMidFinanceTask ? (
            <Suspense fallback={<TaskWorkspaceFallback />}>
              <MidFinanceView task={selectedTask} />
            </Suspense>
          ) : (
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="flex items-center justify-end gap-3">
                <div className="flex rounded-lg bg-[#0D0D0D] border border-[#252525] p-0.5 gap-0.5">
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`rounded-md p-1.5 transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-[#00E5F0]/15 text-[#00E5F0]' : 'text-[#BDBDBD] hover:text-white'}`}
                    aria-label="Grid view"
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`rounded-md p-1.5 transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-[#00E5F0]/15 text-[#00E5F0]' : 'text-[#BDBDBD] hover:text-white'}`}
                    aria-label="List view"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Task Content Listing */}
              {loadingFiles ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {Array.from({ length: 8 }).map((_, i) => <FileCardSkeleton key={i} />)}
                </div>
              ) : taskFiles.length === 0 ? (
                <EmptyState
                  icon={CheckSquare}
                  title={`No files in ${selectedTask.name}`}
                  description="No files assigned to this task."
                />
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {taskFiles.map((file) => (
                    <div
                      key={file.id}
                      className="group relative rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0]/60 p-3 transition-colors"
                    >
                      <button
                        onClick={() => setPreviewFile(file)}
                        className="w-full text-left cursor-pointer"
                      >
                        <div className="mb-2 flex h-24 items-center justify-center rounded-lg bg-black border border-[#252525]">
                          <FileIcon extension={file.extension} size="lg" />
                        </div>
                        <p className="truncate text-xs font-medium text-white">{file.name}</p>
                        <p className="mt-0.5 text-[11px] text-[#BDBDBD]">
                          {formatBytes(file.size_bytes)} &middot; {formatRelativeTime(file.updated_at)}
                        </p>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-1.5 space-y-0.5">
                  <div className="flex items-center gap-3 px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                    <span className="w-6" />
                    <span className="flex-1">Name</span>
                    <span className="hidden w-20 md:block">Size</span>
                    <span className="hidden w-28 md:block">Modified</span>
                  </div>
                  {taskFiles.map((file) => (
                    <div
                      key={file.id}
                      className="group flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-[#00E5F0]/5"
                    >
                      <button onClick={() => setPreviewFile(file)} className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer">
                        <FileIcon extension={file.extension} size="sm" />
                        <span className="flex-1 truncate text-xs font-medium text-white">
                          {file.name}
                        </span>
                        <span className="hidden w-20 text-[11px] text-[#BDBDBD] md:block">{formatBytes(file.size_bytes)}</span>
                        <span className="hidden w-28 text-[11px] text-[#BDBDBD] md:block">{formatRelativeTime(file.updated_at)}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        ) : (
          /* Task Selection Grid */
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">Select Task</h2>

            {loadingTasks ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-24 rounded-xl bg-[#0D0D0D] border border-[#252525] animate-pulse" />
                ))}
              </div>
            ) : tasks.length === 0 ? (
              <EmptyState
                icon={CheckSquare}
                title="No tasks available"
                description="Assigned tasks will appear here once enabled by the administrator."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {tasks.map((task: TaskItem) => (
                  <button
                    key={task.id}
                    onClick={() => navigate(`/tasks/${task.id}`)}
                    className="group flex flex-col justify-between rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-4 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#00E5F0] transition-colors">
                          {task.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[#BDBDBD]">
                          Updated {formatRelativeTime(task.updated_at)}
                        </p>
                      </div>
                      <CheckSquare className="h-4 w-4 text-[#00E5F0] shrink-0 mt-0.5" />
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-[#252525] text-xs font-medium text-[#00E5F0]">
                      <span>Open Task</span>
                      <span className="transition-transform group-hover:translate-x-0.5">&rarr;</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* File Preview Modal */}
      {previewFile && (
        <Suspense fallback={null}>
          <FilePreviewModal
            file={previewFile}
            onClose={() => setPreviewFile(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
