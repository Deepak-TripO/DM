import { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getCommercialProjectLeadEntries,
  addCommercialProjectLeadEntry,
  updateCommercialProjectLeadEntry,
  deleteCommercialProjectLeadEntry,
  canDeleteCommercialProjectLead,
  COMMERCIAL_PROJECT_LEAD_STATUS_OPTIONS,
  PROJECT_LEAD_TAMIL_NADU_DISTRICTS,
  type CommercialProjectLeadEntry,
  type CommercialProjectLeadStatus,
} from '@/services/projectLeadService';
import { useAuth } from '@/features/auth/AuthProvider';
import { EmptyState } from '@/components/EmptyState';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  CommercialEntryModal,
  type CommercialProjectLeadFormValues,
} from './CommercialEntryModal';
import { CommercialStatusModal } from './CommercialStatusModal';
import { CommercialDetailModal } from './CommercialDetailModal';
import {
  Search,
  Plus,
  Upload,
  X,
  RotateCcw,
  Building2,
  Phone,
  Pencil,
  Edit2,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { lazyRetry } from '@/lib/lazyRetry';
import { toast } from 'sonner';

const CommercialUploadModal = lazyRetry(() =>
  import('./CommercialUploadModal').then((m) => ({ default: m.CommercialUploadModal }))
);

interface ProjectLeadCommercialSectionProps {
  taskId: string;
  onCountChange?: (counts: { shown: number; total: number }) => void;
}

const COMMERCIAL_STATUS_BADGE_STYLES: Record<
  CommercialProjectLeadStatus,
  { badge: string; dot: string }
> = {
  Complete: {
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
 * Commercial section of Project Lead featuring a compact Search bar, inline single-row
 * District / Service / Status filters, Entry form, Commercial records list, Status updates,
 * and clickable row details modal.
 */
export function ProjectLeadCommercialSection({
  taskId,
  onCountChange,
}: ProjectLeadCommercialSectionProps) {
  const { user, session } = useAuth();
  const queryClient = useQueryClient();
  const isAuthenticated = Boolean(session?.user?.id ?? user?.id);
  const canDeleteCommercial = canDeleteCommercialProjectLead(isAuthenticated);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('All');
  const [selectedService, setSelectedService] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CommercialProjectLeadEntry | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [updatingEntry, setUpdatingEntry] = useState<CommercialProjectLeadEntry | null>(null);
  const [viewingEntry, setViewingEntry] = useState<CommercialProjectLeadEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<CommercialProjectLeadEntry | null>(null);

  const saveLockRef = useRef(false);

  const {
    data: entries = [],
    isLoading: loadingEntries,
    isError: isLoadError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: ['commercialProjectLeadEntries', taskId],
    queryFn: () => getCommercialProjectLeadEntries(taskId),
    retry: (failureCount, err) =>
      !(err instanceof Error && err.message.startsWith('Access Denied:')) && failureCount < 2,
  });

  const districtFilterOptions = useMemo(() => {
    const districts = new Set<string>(PROJECT_LEAD_TAMIL_NADU_DISTRICTS);
    entries.forEach((e) => {
      if (e.district && e.district.trim()) {
        districts.add(e.district.trim());
      }
    });
    return Array.from(districts).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const serviceFilterOptions = useMemo(() => {
    const services = new Set<string>();
    entries.forEach((e) => {
      if (e.service && e.service.trim()) {
        services.add(e.service.trim());
      }
    });
    return Array.from(services).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return entries.filter((entry) => {
      if (q) {
        const searchableFields = [
          entry.company_name,
          entry.district,
          entry.mobile_number,
          entry.service,
        ];
        const matchesSearch = searchableFields.some(
          (val) => val && val.toLowerCase().includes(q)
        );
        if (!matchesSearch) return false;
      }

      if (
        selectedDistrict !== 'All' &&
        entry.district.trim().toLowerCase() !== selectedDistrict.toLowerCase()
      ) {
        return false;
      }

      if (
        selectedService !== 'All' &&
        entry.service.trim().toLowerCase() !== selectedService.toLowerCase()
      ) {
        return false;
      }

      if (selectedStatus !== 'All' && (entry.status || '') !== selectedStatus) {
        return false;
      }

      return true;
    });
  }, [entries, searchQuery, selectedDistrict, selectedService, selectedStatus]);

  useEffect(() => {
    onCountChange?.({ shown: filteredEntries.length, total: entries.length });
  }, [filteredEntries.length, entries.length, onCountChange]);

  const activeFilterCount =
    (selectedDistrict !== 'All' ? 1 : 0) +
    (selectedService !== 'All' ? 1 : 0) +
    (selectedStatus !== 'All' ? 1 : 0);

  const hasAnyActiveFilter = Boolean(searchQuery.trim()) || activeFilterCount > 0;

  const clearFilters = () => {
    setSelectedDistrict('All');
    setSelectedService('All');
    setSelectedStatus('All');
  };

  const clearAllSearchAndFilters = () => {
    setSearchQuery('');
    clearFilters();
  };

  const saveEntryMutation = useMutation({
    mutationFn: async (values: CommercialProjectLeadFormValues) => {
      if (editingEntry) {
        await updateCommercialProjectLeadEntry(taskId, editingEntry.id, values);
        return 'updated';
      }
      await addCommercialProjectLeadEntry(taskId, values, user?.id);
      return 'created';
    },
    onSuccess: (action) => {
      queryClient.invalidateQueries({ queryKey: ['commercialProjectLeadEntries', taskId] });
      setEntryModalOpen(false);
      setEditingEntry(null);
      toast.success(
        action === 'updated'
          ? 'Commercial entry updated'
          : 'Commercial entry created'
      );
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to save commercial entry';
      toast.error(message);
    },
  });

  const handleSaveEntry = async (values: CommercialProjectLeadFormValues) => {
    if (saveLockRef.current || saveEntryMutation.isPending) return;
    saveLockRef.current = true;
    try {
      await saveEntryMutation.mutateAsync(values);
    } finally {
      saveLockRef.current = false;
    }
  };

  const updateStatusMutation = useMutation({
    mutationFn: (status: CommercialProjectLeadStatus) => {
      if (!updatingEntry) {
        throw new Error('No Commercial entry selected for status update.');
      }
      return updateCommercialProjectLeadEntry(taskId, updatingEntry.id, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commercialProjectLeadEntries', taskId] });
      setStatusModalOpen(false);
      setUpdatingEntry(null);
      toast.success('Commercial status updated');
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to update status';
      toast.error(message);
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (entryId: string) => deleteCommercialProjectLeadEntry(taskId, entryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commercialProjectLeadEntries', taskId] });
      setDeletingEntry(null);
      toast.success('Commercial entry deleted');
    },
    onError: (err: unknown) => {
      setDeletingEntry(null);
      const message = err instanceof Error ? err.message : 'Failed to delete commercial entry';
      toast.error(message);
    },
  });

  const openDeleteConfirm = (entry: CommercialProjectLeadEntry) => {
    if (!canDeleteCommercial) {
      toast.error('Access Denied: Please sign in to delete Commercial entries.');
      return;
    }
    setDeletingEntry(entry);
  };

  const openCreateModal = () => {
    setEditingEntry(null);
    setEntryModalOpen(true);
  };

  const openEditModal = (entry: CommercialProjectLeadEntry) => {
    setEditingEntry(entry);
    setEntryModalOpen(true);
  };

  const openStatusModal = (entry: CommercialProjectLeadEntry) => {
    setUpdatingEntry(entry);
    setStatusModalOpen(true);
  };

  return (
    <>
      {/* Commercial Toolbar: Clean 2-Row Layout on Mobile (< sm); Inline Row on Tablet/Desktop (>= sm) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-2">
        {/* ROW 1 on Mobile: Search & Inline Filters (District, Service, Status) */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
          {/* Compact Search Bar */}
          <div className="relative flex-[1.4_1_140px] min-w-[130px] sm:flex-none sm:w-[210px] md:w-[220px] xl:w-[250px] shrink-0">
            <Search className="pointer-events-none absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company, mobile..."
              aria-label="Search Commercial entries"
              className="w-full rounded-lg neu-input pl-8 sm:pl-9 pr-7 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 sm:right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                aria-label="Clear search"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* District Filter */}
          <select
            id="commercial-filter-district"
            value={selectedDistrict}
            onChange={(e) => setSelectedDistrict(e.target.value)}
            aria-label="Filter by District"
            className="flex-1 min-w-[105px] max-w-full sm:flex-none sm:w-auto sm:min-w-[130px] sm:max-w-[165px] truncate rounded-lg neu-input px-2.5 sm:px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer shrink-0"
          >
            <option value="All">District: All</option>
            {districtFilterOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          {/* Service Filter */}
          <select
            id="commercial-filter-service"
            value={selectedService}
            onChange={(e) => setSelectedService(e.target.value)}
            aria-label="Filter by Service"
            className="flex-1 min-w-[105px] max-w-full sm:flex-none sm:w-auto sm:min-w-[130px] sm:max-w-[165px] truncate rounded-lg neu-input px-2.5 sm:px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer shrink-0"
          >
            <option value="All">Service: All</option>
            {serviceFilterOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            id="commercial-filter-status"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            aria-label="Filter by Status"
            className="flex-1 min-w-[100px] max-w-full sm:flex-none sm:w-auto sm:min-w-[120px] sm:max-w-[150px] truncate rounded-lg neu-input px-2.5 sm:px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer shrink-0"
          >
            <option value="All">Status: All</option>
            {COMMERCIAL_PROJECT_LEAD_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          {/* Clear / Reset */}
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={clearAllSearchAndFilters}
              className="px-2.5 py-2 rounded-lg text-xs font-medium text-red-400 hover:bg-red-500/10 flex items-center justify-center gap-1 shrink-0 cursor-pointer"
              title="Clear search and filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* ROW 2 on Mobile: Upload & Entry Buttons */}
        <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center sm:gap-2 sm:shrink-0 sm:ml-auto">
          <button
            type="button"
            onClick={() => setUploadModalOpen(true)}
            aria-label="Upload"
            title="Upload Excel or CSV"
            className="w-full sm:w-auto neu-btn px-3.5 py-2.5 sm:py-2 rounded-lg text-xs font-medium text-[var(--color-primary)] flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            aria-label="Entry"
            title="Entry"
            className="w-full sm:w-auto neu-btn-primary px-4 py-2.5 sm:py-2 rounded-lg text-xs font-semibold text-black flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Entry</span>
          </button>
        </div>
      </div>

      {/* Commercial Records List */}
      {loadingEntries ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-12 rounded-xl neu-card animate-pulse" />
          ))}
        </div>
      ) : isLoadError ? (
        <div className="rounded-xl neu-card p-6 text-center space-y-3 border border-red-500/30">
          <AlertTriangle className="h-6 w-6 text-red-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-white">Failed to load Commercial entries</p>
            <p className="text-xs text-[#BDBDBD]">
              {loadError instanceof Error ? loadError.message : 'An unexpected error occurred.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="neu-btn px-4 py-2 rounded-lg text-xs font-medium text-[var(--color-primary)] cursor-pointer inline-flex items-center gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : filteredEntries.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={
            hasAnyActiveFilter
              ? 'No matching Commercial entries'
              : 'No Commercial entries yet'
          }
          description={
            hasAnyActiveFilter
              ? 'No Commercial records match your current search or filters.'
              : 'Click the Entry button above to create your first Commercial record.'
          }
          action={
            hasAnyActiveFilter ? (
              <button
                type="button"
                onClick={clearAllSearchAndFilters}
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
                  <th className="px-4 py-2.5 whitespace-nowrap">Company Name</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">District</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Mobile Number</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Service</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-light)]">
                {filteredEntries.map((entry) => {
                  const statusStyle = entry.status
                    ? COMMERCIAL_STATUS_BADGE_STYLES[entry.status]
                    : null;

                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setViewingEntry(entry)}
                      className="transition-colors cursor-pointer"
                      title="Click to view full details"
                    >
                      {/* 1. Company Name */}
                      <td className="px-4 py-2.5 font-medium text-[var(--color-text-primary)] whitespace-nowrap">
                        {entry.company_name}
                      </td>

                      {/* 2. District */}
                      <td className="px-4 py-2.5 text-[var(--color-text-secondary)] whitespace-nowrap">
                        {entry.district || '-'}
                      </td>

                      {/* 3. Mobile Number */}
                      <td
                        className="px-4 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                          <span className="text-[var(--color-text-tertiary)]">
                            -
                          </span>
                        )}
                      </td>

                      {/* 4. Service */}
                      <td className="px-4 py-2.5 text-[var(--color-text-primary)] whitespace-nowrap">
                        {entry.service || '-'}
                      </td>

                      {/* 5. Status */}
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {statusStyle && entry.status ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-medium border ${statusStyle.badge}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                            {entry.status}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-tertiary)]">
                            -
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td
                        className="px-4 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            className="neu-btn px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--color-primary)] flex items-center gap-1 cursor-pointer"
                            title="Edit Commercial Entry"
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

                          {canDeleteCommercial && (
                            <button
                              type="button"
                              onClick={() => openDeleteConfirm(entry)}
                              className="h-7 w-7 neu-circle text-red-400 hover:text-red-300 cursor-pointer flex items-center justify-center"
                              title="Delete Commercial Entry"
                              aria-label="Delete Commercial Entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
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

      {/* Add / Edit Commercial Entry Modal */}
      <CommercialEntryModal
        open={entryModalOpen}
        onClose={() => {
          setEntryModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEntry}
        initialData={editingEntry}
        existingEntries={entries}
        isSubmitting={saveEntryMutation.isPending}
      />

      {/* Commercial Status Modal */}
      <CommercialStatusModal
        open={statusModalOpen}
        onClose={() => {
          setStatusModalOpen(false);
          setUpdatingEntry(null);
        }}
        onSave={(status) => updateStatusMutation.mutateAsync(status).then(() => undefined)}
        entry={updatingEntry}
        isSubmitting={updateStatusMutation.isPending}
      />

      {/* Commercial Detail Modal */}
      <CommercialDetailModal
        open={!!viewingEntry}
        onClose={() => setViewingEntry(null)}
        entry={viewingEntry}
        onEdit={openEditModal}
        onStatusClick={openStatusModal}
        onDeleteClick={openDeleteConfirm}
        canDelete={canDeleteCommercial}
      />

      {/* Commercial Excel / CSV Upload Modal */}
      {uploadModalOpen && (
        <Suspense fallback={null}>
          <CommercialUploadModal
            open={uploadModalOpen}
            onClose={() => setUploadModalOpen(false)}
            taskId={taskId}
            userId={user?.id}
            existingEntries={entries}
            onImportComplete={async () => {
              await queryClient.invalidateQueries({
                queryKey: ['commercialProjectLeadEntries', taskId],
              });
            }}
          />
        </Suspense>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={canDeleteCommercial && !!deletingEntry}
        onClose={() => {
          if (!deleteEntryMutation.isPending) {
            setDeletingEntry(null);
          }
        }}
        onConfirm={() => {
          if (deletingEntry && canDeleteCommercial && !deleteEntryMutation.isPending) {
            deleteEntryMutation.mutate(deletingEntry.id);
          }
        }}
        title="Delete Commercial Entry?"
        description={
          deletingEntry
            ? `Are you sure you want to delete "${deletingEntry.company_name}"? This action cannot be undone.`
            : ''
        }
        confirmLabel={deleteEntryMutation.isPending ? 'Deleting...' : 'Delete'}
        loading={deleteEntryMutation.isPending}
      />
    </>
  );
}
