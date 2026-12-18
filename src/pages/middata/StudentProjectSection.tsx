import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getStudentProjectEntries,
  createStudentProjectEntry,
  updateStudentProjectEntry,
  deleteStudentProjectEntry,
  type StudentProjectEntry,
  type StudentProjectInput,
} from '@/services/studentProjectService';
import { useAuth } from '@/features/auth/AuthProvider';
import { formatDate } from '@/utils';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StudentProjectModal } from './StudentProjectModal';
import { StudentProjectDetailView } from './StudentProjectDetailView';
import {
  FolderPlus,
  Plus,
  Search,
  Trash2,
  GraduationCap,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { toast } from 'sonner';

interface StudentProjectSectionProps {
  taskId: string;
  resetSignal?: number;
}

function formatBudget(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Student Project Tracker in MID DATA following the exact folder grid + detail model of the Project section.
 */
export function StudentProjectSection({ taskId, resetSignal }: StudentProjectSectionProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<StudentProjectEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<StudentProjectEntry | null>(null);
  const [openedEntrySnapshot, setOpenedEntrySnapshot] = useState<StudentProjectEntry | null>(null);

  const openedEntryId = searchParams.get('studentProjectId');
  const prevResetSignalRef = useRef(resetSignal ?? 0);

  const setOpenedEntryId = (id: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) {
        next.set('studentProjectId', id);
      } else {
        next.delete('studentProjectId');
      }
      return next;
    });
  };

  useEffect(() => {
    const currentSignal = resetSignal ?? 0;
    if (currentSignal > 0 && currentSignal !== prevResetSignalRef.current) {
      prevResetSignalRef.current = currentSignal;
      setOpenedEntrySnapshot(null);
      setSearchParams((prev) => {
        if (!prev.has('studentProjectId')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('studentProjectId');
        return next;
      });
    } else {
      prevResetSignalRef.current = currentSignal;
    }
  }, [resetSignal, setSearchParams]);

  const { data: allEntries = [], isLoading: isLoadingAll } = useQuery({
    queryKey: ['midDataStudentProjects', taskId, ''],
    queryFn: () => getStudentProjectEntries(taskId),
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['midDataStudentProjects', taskId, searchQuery],
    queryFn: () => getStudentProjectEntries(taskId, searchQuery),
  });

  const openedEntry = openedEntryId
    ? allEntries.find((item) => item.id === openedEntryId) ||
      entries.find((item) => item.id === openedEntryId) ||
      (openedEntrySnapshot && openedEntrySnapshot.id === openedEntryId ? openedEntrySnapshot : null)
    : null;

  const saveMutation = useMutation({
    mutationFn: async (values: StudentProjectInput) => {
      if (editingEntry) {
        await updateStudentProjectEntry(taskId, editingEntry.id, values);
        return 'updated';
      }
      await createStudentProjectEntry(taskId, values, user?.id);
      return 'created';
    },
    onSuccess: (action) => {
      queryClient.invalidateQueries({ queryKey: ['midDataStudentProjects', taskId] });
      setModalOpen(false);
      setEditingEntry(null);
      toast.success(
        action === 'updated'
          ? 'Student project entry updated successfully'
          : 'Student project folder created successfully'
      );
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to save student project entry';
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (entryId: string) => deleteStudentProjectEntry(taskId, entryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataStudentProjects', taskId] });
      if (deletingEntry && openedEntryId === deletingEntry.id) {
        setOpenedEntryId(null);
      }
      setDeletingEntry(null);
      toast.success('Student project folder deleted successfully');
    },
    onError: () => toast.error('Failed to delete student project folder'),
  });

  const openCreateModal = () => {
    setEditingEntry(null);
    setModalOpen(true);
  };

  if (openedEntryId && !openedEntry && isLoadingAll) {
    return (
      <div className="flex h-48 w-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
      </div>
    );
  }

  if (openedEntry) {
    return (
      <StudentProjectDetailView
        entry={openedEntry}
        taskId={taskId}
        onBack={() => {
          setOpenedEntrySnapshot(null);
          setOpenedEntryId(null);
        }}
        onEntryUpdated={(updated) => {
          setOpenedEntrySnapshot(updated);
          queryClient.invalidateQueries({ queryKey: ['midDataStudentProjects', taskId] });
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Header & Entry Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight text-white">
          Student Projects
        </h1>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>Entry</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search student projects by name, college, domain, or title..."
          aria-label="Search Student Project entries"
          className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
        />
      </div>

      {/* Student Project Folder Grid / Empty State */}
      {isLoading ? (
        <div className="flex h-40 w-full items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[200px]">
          <GraduationCap className="h-8 w-8 text-[#00E5F0] mb-2.5" />
          <h3 className="text-sm font-semibold text-white">
            {searchQuery ? 'No matching student project folders' : 'No student project folders yet'}
          </h3>
          {!searchQuery && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Entry</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {entries.map((entry) => (
            <div
              key={entry.id}
              onClick={() => {
                setOpenedEntrySnapshot(entry);
                setOpenedEntryId(entry.id);
              }}
              className="group relative flex flex-col justify-between rounded-xl bg-[#0D0D0D] p-4 text-left transition-colors cursor-pointer border border-[#252525] hover:border-[#00E5F0]"
            >
              <div className="flex items-start justify-between gap-2.5 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#00E5F0]/15 text-[#00E5F0] border border-[#00E5F0]/30 font-semibold text-xs shrink-0">
                    {(entry.student_name || 'SP').slice(0, 2).toUpperCase()}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#00E5F0] uppercase tracking-wider truncate">
                      {entry.student_name} &middot; {entry.project_domain}
                    </p>
                    <h3 className="truncate text-sm font-semibold text-white">
                      {entry.project_title}
                    </h3>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeletingEntry(entry);
                  }}
                  className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-red-400 hover:border-red-500/40 transition-colors shrink-0 cursor-pointer"
                  title="Delete student project folder"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1.5 py-2 border-t border-[#252525]">
                <div className="flex items-center justify-between gap-2 text-xs text-[#BDBDBD]">
                  <span className="truncate">
                    {entry.college_name} &middot; {entry.studying_year}
                  </span>
                  <span className="shrink-0 text-[11px] text-[#BDBDBD]">
                    {formatDate(entry.created_at)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#BDBDBD]">
                  <span>Budget</span>
                  <span className="text-xs font-semibold text-white">
                    {formatBudget(entry.budget)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-[#252525] text-xs font-medium text-[#00E5F0]">
                <span>Open Student Project Folder</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Two-Step Entry Modal */}
      <StudentProjectModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={(values) => saveMutation.mutateAsync(values).then(() => undefined)}
        initialData={editingEntry}
        isSubmitting={saveMutation.isPending}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deletingEntry}
        onClose={() => setDeletingEntry(null)}
        onConfirm={() => deletingEntry && deleteMutation.mutate(deletingEntry.id)}
        title="Delete student project folder?"
        description={`Are you sure you want to delete "${deletingEntry?.project_title}" (${deletingEntry?.student_name})? All payment schedules, uploaded documents, invoices, and expenses for this student project will be permanently removed.`}
        confirmLabel="Delete Student Project"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
