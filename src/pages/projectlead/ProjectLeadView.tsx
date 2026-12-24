import { useState, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProjectLeadEntries,
  addProjectLeadEntry,
  updateProjectLeadEntry,
  deleteProjectLeadEntry,
  PROJECT_LEAD_STATUS_OPTIONS,
  PROJECT_LEAD_YEAR_OPTIONS,
  type ProjectLeadEntry,
  type ProjectLeadStatus,
} from '@/services/projectLeadService';
import type { TaskItem } from '@/services/taskService';
import { useAuth } from '@/features/auth/AuthProvider';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ProjectLeadEntryModal, type ProjectLeadFormValues } from './ProjectLeadEntryModal';
import { ProjectLeadUpdateModal } from './ProjectLeadUpdateModal';
import { ProjectLeadCommercialSection } from './ProjectLeadCommercialSection';
import { ProjectLeadMetaSection } from './ProjectLeadMetaSection';
import {
  Search,
  Plus,
  X,
  RotateCcw,
  Building2,
  Phone,
  Pencil,
  Edit2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

interface ProjectLeadViewProps {
  task: TaskItem;
}

const STATUS_BADGE_STYLES: Record<string, { badge: string; dot: string }> = {
  Confirm: {
    badge: 'bg-[#00E676]/10 text-[#00E676] border-[#00E676]/30',
    dot: 'bg-[#00E676]',
  },
  'Follow Up': {
    badge: 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30',
    dot: 'bg-[var(--color-primary)]',
  },
  'N/A': {
    badge: 'bg-[#141414] text-[#BDBDBD] border-[#252525]',
    dot: 'bg-[#737373]',
  },
};

function formatTelUri(phone: string): string {
  const cleaned = phone.trim().replace(/(?!^\+)[^\d]/g, '');
  return `tel:${cleaned}`;
}

/**
 * Main Project Lead workspace view without any sidebar, featuring Search, Filters, Entry,
 * single-line tabular display (Name, Mobile Number, College Name, Year, Status), and Status updates.
 */
export function ProjectLeadView({ task }: ProjectLeadViewProps) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeSection, setActiveSection] = useState<'student' | 'commercial' | 'meta'>('student');
  const [commercialCounts, setCommercialCounts] = useState({ shown: 0, total: 0 });
  const [metaCount, setMetaCount] = useState(0);
  const handleCommercialCountChange = useCallback(
    (counts: { shown: number; total: number }) => {
      setCommercialCounts(counts);
    },
    []
  );
  const handleMetaCountChange = useCallback((count: number) => {
    setMetaCount(count);
  }, []);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [selectedYear, setSelectedYear] = useState<string>('All');

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ProjectLeadEntry | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updatingEntry, setUpdatingEntry] = useState<ProjectLeadEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<ProjectLeadEntry | null>(null);

  // Dedicated Project Lead Home route (never points to /home or Finance)
  const homeRoute = location.pathname.startsWith('/project-lead')
    ? '/project-lead'
    : `/tasks/${task.id}`;

  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ['projectLeadEntries', task.id],
    queryFn: () => getProjectLeadEntries(task.id),
  });

  const yearFilterOptions = useMemo(() => {
    const years = new Set<string>(PROJECT_LEAD_YEAR_OPTIONS);
    entries.forEach((entry) => {
      if (entry.year && entry.year.trim()) {
        years.add(entry.year.trim());
      }
    });
    return Array.from(years);
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return entries.filter((entry) => {
      if (q) {
        const searchableFields = [
          entry.name,
          entry.mobile_number,
          entry.college_name,
          entry.year,
          entry.company_name,
          entry.status,
          entry.short_notes,
        ];
        const matchesSearch = searchableFields.some(
          (val) => val && val.toLowerCase().includes(q)
        );
        if (!matchesSearch) return false;
      }

      if (selectedStatus !== 'All' && (entry.status || '') !== selectedStatus) {
        return false;
      }

      if (
        selectedYear !== 'All' &&
        (entry.year || '').trim().toLowerCase() !== selectedYear.toLowerCase()
      ) {
        return false;
      }

      return true;
    });
  }, [entries, searchQuery, selectedStatus, selectedYear]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || selectedStatus !== 'All' || selectedYear !== 'All';

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedStatus('All');
    setSelectedYear('All');
  };

  const saveEntryMutation = useMutation({
    mutationFn: async (values: ProjectLeadFormValues) => {
      if (editingEntry) {
        await updateProjectLeadEntry(task.id, editingEntry.id, {
          ...values,
          short_notes:
            editingEntry.status === 'Follow Up'
              ? editingEntry.short_notes ?? null
              : null,
        });
        return 'updated';
      }
      await addProjectLeadEntry(task.id, values, user?.id);
      return 'created';
    },
    onSuccess: (action) => {
      queryClient.invalidateQueries({ queryKey: ['projectLeadEntries', task.id] });
      setEntryModalOpen(false);
      setEditingEntry(null);
      toast.success(
        action === 'updated'
          ? 'Project Lead entry updated'
          : 'Project Lead entry created'
      );
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to save entry';
      toast.error(message);
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: (data: {
      status: ProjectLeadStatus;
      short_notes?: string | null;
    }) =>
      updateProjectLeadEntry(task.id, updatingEntry!.id, {
        status: data.status,
        short_notes: data.status === 'Follow Up' ? data.short_notes ?? null : null,
        year: updatingEntry?.year ?? null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectLeadEntries', task.id] });
      setUpdateModalOpen(false);
      setUpdatingEntry(null);
      toast.success('Project Lead status updated');
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to update status';
      toast.error(message);
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (entryId: string) => deleteProjectLeadEntry(task.id, entryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectLeadEntries', task.id] });
      setDeletingEntry(null);
      toast.success('Project Lead entry deleted');
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to delete entry';
      toast.error(message);
    },
  });

  const openCreateModal = () => {
    setEditingEntry(null);
    setEntryModalOpen(true);
  };

  const openEditModal = (entry: ProjectLeadEntry) => {
    setEditingEntry(entry);
    setEntryModalOpen(true);
  };

  const openStatusModal = (entry: ProjectLeadEntry) => {
    setUpdatingEntry(entry);
    setUpdateModalOpen(true);
  };

  return (
    <div className="flex min-h-screen bg-[var(--color-surface-secondary)] relative overflow-x-hidden">
      {/* Full-width Main Container (Project Lead has no sidebar) */}
      <div className="flex flex-1 flex-col min-w-0">
        <Header
          onLogoClick={() => navigate(homeRoute)}
          sidebarOpen={false}
        />

        <main className="flex-1 space-y-4 px-3.5 py-4 sm:px-5 w-full pb-8 min-w-0">
          {/* Page Title, Entry Count & Student/Commercial Section Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)] truncate">
                {task.name}
              </h1>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {activeSection === 'student'
                  ? `${filteredEntries.length} / ${entries.length} ${
                      entries.length === 1 ? 'entry' : 'entries'
                    }`
                  : activeSection === 'commercial'
                    ? `${commercialCounts.shown} / ${commercialCounts.total} ${
                        commercialCounts.total === 1
                          ? 'commercial entry'
                          : 'commercial entries'
                      }`
                    : `${metaCount} ${metaCount === 1 ? 'Meta lead' : 'Meta leads'}`}
              </p>
            </div>

            <div
              className="inline-flex items-center rounded-lg neu-pressed p-1 gap-1 shrink-0"
              role="tablist"
              aria-label="Project Lead sections"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'student'}
                onClick={() => setActiveSection('student')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeSection === 'student'
                    ? 'neu-btn-primary text-black'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                Student
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'commercial'}
                onClick={() => setActiveSection('commercial')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeSection === 'commercial'
                    ? 'neu-btn-primary text-black'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                Commercial
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'meta'}
                onClick={() => setActiveSection('meta')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeSection === 'meta'
                    ? 'neu-btn-primary text-black'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                Meta
              </button>
            </div>
          </div>

          {activeSection === 'commercial' ? (
            <ProjectLeadCommercialSection
              taskId={task.id}
              onCountChange={handleCommercialCountChange}
            />
          ) : activeSection === 'meta' ? (
            <ProjectLeadMetaSection
              taskId={task.id}
              onCountChange={handleMetaCountChange}
            />
          ) : (
            <>
              {/* Search Bar, Filter Options, and Entry Action Toolbar */}
          <div className="flex flex-col gap-2.5">
            {/* Desktop Toolbar */}
            <div className="hidden md:flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                {/* Search Bar */}
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by Name, Mobile Number, College Name, Year..."
                    aria-label="Search Project Lead entries"
                    className="w-full rounded-lg neu-input pl-9 pr-7 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                      aria-label="Clear search"
                      title="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Status Filter */}
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer shrink-0"
                  aria-label="Filter by Status"
                >
                  <option value="All">Status: All</option>
                  {PROJECT_LEAD_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      Status: {opt}
                    </option>
                  ))}
                </select>

                {/* Year Filter */}
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer max-w-[160px] truncate shrink-0"
                  aria-label="Filter by Year"
                >
                  <option value="All">Year: All</option>
                  {yearFilterOptions.map((y) => (
                    <option key={y} value={y}>
                      Year: {y}
                    </option>
                  ))}
                </select>

                {/* Clear Filters */}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-2.5 py-2 rounded-lg text-xs font-medium text-red-400 hover:bg-red-500/10 flex items-center gap-1 shrink-0 cursor-pointer"
                    title="Clear all filters"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {/* Entry Button */}
              <button
                type="button"
                onClick={openCreateModal}
                aria-label="Entry"
                title="Entry"
                className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Entry</span>
              </button>
            </div>

            {/* Mobile Toolbar */}
            <div className="flex md:hidden flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Name, Mobile, College, Year..."
                    aria-label="Search Project Lead entries"
                    className="w-full rounded-lg neu-input pl-8 pr-7 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={openCreateModal}
                  aria-label="Entry"
                  className="neu-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold text-black flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Entry</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg neu-input px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer truncate"
                  aria-label="Filter by Status"
                >
                  <option value="All">Status: All</option>
                  {PROJECT_LEAD_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      Status: {opt}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg neu-input px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer truncate"
                  aria-label="Filter by Year"
                >
                  <option value="All">Year: All</option>
                  {yearFilterOptions.map((y) => (
                    <option key={y} value={y}>
                      Year: {y}
                    </option>
                  ))}
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-2 py-1.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 shrink-0 cursor-pointer"
                    aria-label="Clear filters"
                    title="Clear filters"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Project Lead Entries Single-Line Table Display */}
          {loadingEntries ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-12 rounded-xl neu-card animate-pulse" />
              ))}
            </div>
          ) : filteredEntries.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={
                hasActiveFilters
                  ? 'No matching Project Lead entries'
                  : 'No Project Lead entries yet'
              }
              description={
                hasActiveFilters
                  ? 'No Project Lead records match your current search or filters.'
                  : 'Click the Entry button above to create your first Project Lead record.'
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-primary)] cursor-pointer"
                  >
                    Clear Search & Filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="neu-btn-primary rounded-lg px-4 py-2 text-xs font-semibold text-black cursor-pointer"
                  >
                    + Entry
                  </button>
                )
              }
            />
          ) : (
            <div className="neu-table-container">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs neu-table">
                  <thead className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)] border-b border-[var(--color-border-light)]">
                    <tr>
                      <th className="px-4 py-2.5 whitespace-nowrap">Name</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Mobile Number</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">College Name</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Year</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Status</th>
                      <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-light)]">
                    {filteredEntries.map((entry) => {
                      const statusValue = entry.status?.trim() || '';
                      const statusStyle = STATUS_BADGE_STYLES[statusValue] || {
                        badge: 'bg-[#141414] text-[#BDBDBD] border-[#252525]',
                        dot: 'bg-[#737373]',
                      };
                      const collegeDisplay = entry.college_name || entry.company_name || '-';
                      const yearDisplay = entry.year || '-';
                      const followUpNote =
                        statusValue === 'Follow Up' && entry.short_notes
                          ? entry.short_notes
                          : null;

                      return (
                        <tr
                          key={entry.id}
                          className="transition-colors"
                        >
                          {/* 1. Name */}
                          <td className="px-4 py-2.5 font-medium text-[var(--color-text-primary)] whitespace-nowrap">
                            {entry.name}
                          </td>

                          {/* 2. Mobile Number */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            {entry.mobile_number ? (
                              <a
                                href={formatTelUri(entry.mobile_number)}
                                className="inline-flex items-center gap-1.5 font-medium text-[var(--color-primary)] hover:underline"
                                title="Call Mobile Number"
                              >
                                <Phone className="h-3 w-3 shrink-0" />
                                <span>{entry.mobile_number}</span>
                              </a>
                            ) : (
                              <span className="text-[var(--color-text-tertiary)]">-</span>
                            )}
                          </td>

                          {/* 3. College Name */}
                          <td className="px-4 py-2.5 text-[var(--color-text-primary)] whitespace-nowrap">
                            {collegeDisplay}
                          </td>

                          {/* 4. Year */}
                          <td className="px-4 py-2.5 text-[var(--color-text-secondary)] whitespace-nowrap">
                            {yearDisplay}
                          </td>

                          {/* 5. Status (+ optional Follow Up note) */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {statusValue ? (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-medium border ${statusStyle.badge}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                                  {statusValue}
                                </span>
                              ) : (
                                <span className="text-[var(--color-text-tertiary)]">-</span>
                              )}
                              {followUpNote && (
                                <span
                                  className="text-[11px] text-[var(--color-text-secondary)] max-w-[180px] truncate"
                                  title={followUpNote}
                                >
                                  · {followUpNote}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(entry)}
                                className="neu-btn px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--color-primary)] flex items-center gap-1 cursor-pointer"
                                title="Edit Entry"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openStatusModal(entry)}
                                className="neu-btn-primary px-2.5 py-1 rounded-lg text-xs font-semibold text-black flex items-center gap-1 cursor-pointer"
                                title="Status"
                              >
                                <Edit2 className="h-3 w-3" />
                                <span>Status</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setDeletingEntry(entry)}
                                className="h-7 w-7 neu-circle text-red-400 hover:text-red-300 cursor-pointer flex items-center justify-center"
                                title="Delete Entry"
                                aria-label="Delete Entry"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
            </>
          )}
        </main>
      </div>

      {/* Add / Edit Entry Modal */}
      <ProjectLeadEntryModal
        open={entryModalOpen}
        onClose={() => {
          setEntryModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={(values) => saveEntryMutation.mutateAsync(values).then(() => undefined)}
        initialData={editingEntry}
        isSubmitting={saveEntryMutation.isPending}
      />

      {/* Status Modal */}
      <ProjectLeadUpdateModal
        open={updateModalOpen}
        onClose={() => {
          setUpdateModalOpen(false);
          setUpdatingEntry(null);
        }}
        onSave={(values) => updateStatusMutation.mutateAsync(values).then(() => undefined)}
        entry={updatingEntry}
        isSubmitting={updateStatusMutation.isPending}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingEntry}
        onClose={() => setDeletingEntry(null)}
        onConfirm={() => {
          if (deletingEntry) {
            deleteEntryMutation.mutate(deletingEntry.id);
          }
        }}
        title="Delete Project Lead Entry?"
        description={
          deletingEntry
            ? `Are you sure you want to delete "${deletingEntry.name}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        loading={deleteEntryMutation.isPending}
      />
    </div>
  );
}
