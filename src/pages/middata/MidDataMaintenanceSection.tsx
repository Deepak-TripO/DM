import { useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidFinanceProjects,
  type MidFinanceProject,
} from '@/services/midFinanceProjectService';
import {
  MAINTENANCE_EXPENSE_CATEGORIES,
  MAINTENANCE_PAYMENT_METHODS,
  calculateMaintenanceFinancials,
  getMaintenanceProjects,
  createMaintenanceProject,
  updateMaintenanceProject,
  toggleMaintenanceProjectActive,
  deleteMaintenanceProject,
  getMaintenanceDocuments,
  uploadMaintenanceDocument,
  getMaintenanceDocumentSignedUrl,
  deleteMaintenanceDocument,
  getMaintenanceExpenses,
  addMaintenanceExpense,
  updateMaintenanceExpense,
  deleteMaintenanceExpense,
  getMaintenanceBugs,
  addMaintenanceBug,
  updateMaintenanceBug,
  deleteMaintenanceBug,
  type MaintenanceProjectRecord,
  type MaintenanceDocumentRecord,
  type MaintenanceExpenseRecord,
  type MaintenanceBugRecord,
} from '@/services/midDataMaintenanceService';
import {
  getMidDataInvoices,
  updateMaintenanceInvoicePayment,
  type MidDataInvoiceRecord,
} from '@/services/midDataInvoiceService';
import {
  InvoiceDocument,
  exportInvoiceToPdf,
} from './InvoiceDocument';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useAuth } from '@/features/auth/AuthProvider';
import { formatBytes, formatDate } from '@/utils';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Loader2,
  X,
  ArrowLeft,
  ArrowRight,
  Upload,
  FileText,
  Download,
  Eye,
  Bug,
  Receipt,
  AlertCircle,
  CreditCard,
  Building2,
  MapPin,
  Phone,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataMaintenanceSectionProps {
  taskId: string;
}

function formatInr(amount: number): string {
  const num = Number(amount) || 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Math.abs(num));
  return num < 0 ? `-${formatted}` : formatted;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getInvoiceStatusBadge(status?: string): string {
  switch (status) {
    case 'Paid':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'Partial':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'Unpaid':
    default:
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  }
}

/**
 * MID DATA -> Project -> Maintenance Management page.
 * Contains NO Meta label, NO legacy Maintenance Workspace, and NO Back to Project button.
 */
export function MidDataMaintenanceSection({ taskId }: MidDataMaintenanceSectionProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const openedMaintenanceId = searchParams.get('maintenanceId') || '';

  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingMaintenance, setEditingMaintenance] = useState<MaintenanceProjectRecord | null>(null);
  const [deletingMaintenance, setDeletingMaintenance] = useState<MaintenanceProjectRecord | null>(null);

  // Add / Edit Maintenance Form State
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [maintenanceAmountInput, setMaintenanceAmountInput] = useState('');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [endDate, setEndDate] = useState(getTodayDateString());
  const [maintenanceName, setMaintenanceName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const saveLockRef = useRef(false);

  // Queries for Maintenance List
  const { data: maintenanceProjects = [], isLoading: loadingMaintenance, isError: isMaintenanceError, error: maintenanceError } = useQuery({
    queryKey: ['midDataMaintenanceProjects', taskId],
    queryFn: () => getMaintenanceProjects(taskId),
  });

  const { data: sourceProjects = [], isLoading: loadingSourceProjects } = useQuery({
    queryKey: ['midFinanceProjects', taskId, ''],
    queryFn: () => getMidFinanceProjects(taskId, ''),
  });

  const { data: allInvoices = [] } = useQuery({
    queryKey: ['midDataInvoices', taskId],
    queryFn: () => getMidDataInvoices(taskId),
  });

  const openedMaintenance = useMemo(
    () => maintenanceProjects.find((m) => m.id === openedMaintenanceId) || null,
    [maintenanceProjects, openedMaintenanceId]
  );

  // Deduplicate companies by normalized company name so duplicate company records never show in selector
  const uniqueCompanyProjects = useMemo(() => {
    const seen = new Set<string>();
    const list: MidFinanceProject[] = [];
    for (const p of sourceProjects) {
      const key = (p.company_name || '').trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(p);
    }
    return list;
  }, [sourceProjects]);

  const sourceProjectById = useMemo(() => {
    const map = new Map<string, MidFinanceProject>();
    for (const p of sourceProjects) {
      map.set(p.id, p);
    }
    return map;
  }, [sourceProjects]);

  const selectedCompany = useMemo(
    () => sourceProjects.find((p) => p.id === selectedProjectId) || null,
    [sourceProjects, selectedProjectId]
  );

  const filteredMaintenance = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return maintenanceProjects;
    return maintenanceProjects.filter((m) => {
      const src = sourceProjectById.get(m.original_project_id);
      const addr = (m.address || src?.address || '').toLowerCase();
      const phone = (m.mobile_number || src?.mobile_number || '').toLowerCase();
      return (
        m.company_name.toLowerCase().includes(q) ||
        m.maintenance_code.toLowerCase().includes(q) ||
        addr.includes(q) ||
        phone.includes(q)
      );
    });
  }, [maintenanceProjects, sourceProjectById, searchQuery]);

  const openMaintenanceFolder = (id: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.set('projectTab', 'maintenance');
      next.set('maintenanceId', id);
      return next;
    });
  };

  const closeMaintenanceFolder = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('maintenanceId');
      return next;
    });
  };

  const resetMaintenanceForm = () => {
    setSelectedProjectId('');
    setMaintenanceAmountInput('');
    setStartDate(getTodayDateString());
    setEndDate(getTodayDateString());
    setMaintenanceName('');
    setFormError(null);
    saveLockRef.current = false;
  };

  const openAddModal = () => {
    setEditingMaintenance(null);
    resetMaintenanceForm();
    setAddModalOpen(true);
  };

  const openEditModal = (record: MaintenanceProjectRecord) => {
    setEditingMaintenance(record);
    setSelectedProjectId(record.original_project_id);
    setMaintenanceAmountInput(
      record.maintenance_amount && Number(record.maintenance_amount) > 0
        ? String(record.maintenance_amount)
        : ''
    );
    setStartDate(record.start_date);
    setEndDate(record.end_date);
    setMaintenanceName(record.maintenance_name);
    setFormError(null);
    saveLockRef.current = false;
    setAddModalOpen(true);
  };

  const saveMaintenanceMutation = useMutation({
    mutationFn: async () => {
      const parsedAmount = parseFloat(maintenanceAmountInput);
      if (editingMaintenance) {
        return updateMaintenanceProject(editingMaintenance.id, {
          maintenance_name: maintenanceName.trim() || editingMaintenance.maintenance_name,
          maintenance_amount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : undefined,
          start_date: startDate,
          end_date: endDate,
        });
      }
      const chosenProject: MidFinanceProject | undefined = sourceProjects.find(
        (p) => p.id === selectedProjectId
      );
      if (!chosenProject) {
        throw new Error('Please select a company.');
      }
      return createMaintenanceProject(taskId, {
        project: chosenProject,
        maintenance_amount: parsedAmount,
        start_date: startDate,
        end_date: endDate,
        maintenance_name: maintenanceName.trim() || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceProjects'] });
      setAddModalOpen(false);
      setEditingMaintenance(null);
      resetMaintenanceForm();
      toast.success(
        editingMaintenance
          ? 'Maintenance project updated'
          : 'Maintenance project created'
      );
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : 'Failed to save Maintenance project.');
    },
    onSettled: () => {
      saveLockRef.current = false;
    },
  });

  const deleteMaintenanceMutation = useMutation({
    mutationFn: (id: string) => deleteMaintenanceProject(id),
    onSuccess: (_, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceProjects'] });
      setDeletingMaintenance(null);
      if (openedMaintenanceId === deletedId) {
        closeMaintenanceFolder();
      }
      toast.success('Maintenance project deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete Maintenance project.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, nextActive }: { id: string; nextActive: boolean }) =>
      toggleMaintenanceProjectActive(id, nextActive),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceProjects'] });
      toast.success(
        vars.nextActive ? 'Maintenance set to Active' : 'Maintenance set to Inactive'
      );
    },
    onError: (err: unknown) => {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update Active/Inactive status.'
      );
    },
  });

  const handleMaintenanceFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLockRef.current || saveMaintenanceMutation.isPending) return;
    setFormError(null);

    if (!editingMaintenance && !selectedProjectId) {
      setFormError('Please select a company from Project Creation records.');
      return;
    }
    const parsedAmount = parseFloat(maintenanceAmountInput);
    if (!maintenanceAmountInput.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError('Please enter a valid positive Amount.');
      return;
    }
    if (!startDate || !endDate) {
      setFormError('Start Date and End Date are required.');
      return;
    }
    if (endDate < startDate) {
      setFormError('Maintenance End Date must be equal to or later than Start Date.');
      return;
    }

    saveLockRef.current = true;
    saveMaintenanceMutation.mutate();
  };

  // Individual Maintenance Folder View
  if (openedMaintenanceId && openedMaintenance) {
    const openedSource = sourceProjectById.get(openedMaintenance.original_project_id);
    return (
      <MaintenanceProjectFolderView
        taskId={taskId}
        maintenance={openedMaintenance}
        companyAddress={(openedMaintenance.address || openedSource?.address || '').trim()}
        companyMobile={(openedMaintenance.mobile_number || openedSource?.mobile_number || '').trim()}
        invoices={allInvoices.filter(
          (inv) =>
            inv.project_type === 'maintenance' &&
            (inv.maintenance_id === openedMaintenance.id ||
              inv.project_id === openedMaintenance.id)
        )}
        userId={user?.id}
        onBack={closeMaintenanceFolder}
        onEditMaintenance={() => openEditModal(openedMaintenance)}
        onDeleteMaintenance={() => setDeletingMaintenance(openedMaintenance)}
      />
    );
  }

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Toolbar: Search + Add Maintenance */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by company name, address, mobile, or ID..."
            className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>+ Add Maintenance</span>
        </button>
      </div>

      {/* Maintenance Project List (company info, dates, Active/Inactive toggle — no outside financial values) */}
      {loadingMaintenance ? (
        <div className="flex h-44 items-center justify-center rounded-xl bg-[#0D0D0D] border border-[#252525]">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
        </div>
      ) : isMaintenanceError ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-red-500/30 p-6 text-center space-y-2">
          <AlertCircle className="mx-auto h-6 w-6 text-red-400" />
          <p className="text-xs text-red-300">
            {maintenanceError instanceof Error
              ? maintenanceError.message
              : 'Failed to load Maintenance projects.'}
          </p>
        </div>
      ) : filteredMaintenance.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-white">No Maintenance records yet</p>
          <p className="text-xs text-[#BDBDBD]">
            Click &quot;+ Add Maintenance&quot; to create a maintenance folder for an existing company.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredMaintenance.map((m) => {
            const src = sourceProjectById.get(m.original_project_id);
            const displayLogo = m.company_logo || src?.company_logo || null;
            const displayAddress = (m.address || src?.address || '').trim();
            const displayMobile = (m.mobile_number || src?.mobile_number || '').trim();
            const isActive = m.is_active !== false;
            const isToggling =
              toggleActiveMutation.isPending && toggleActiveMutation.variables?.id === m.id;

            return (
              <div
                key={m.id}
                onClick={() => openMaintenanceFolder(m.id)}
                className="rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-4 space-y-3 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  {/* Company Logo */}
                  <div className="h-12 w-12 rounded-lg bg-black border border-[#252525] flex items-center justify-center overflow-hidden shrink-0">
                    {displayLogo ? (
                      <img
                        src={displayLogo}
                        alt={m.company_name}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Building2 className="h-5 w-5 text-[#00E5F0]" />
                    )}
                  </div>

                  {/* Company Info & Dates */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">
                          {m.company_name}
                        </h3>
                        <span className="rounded bg-[#00E5F0]/15 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-mono font-semibold text-[#00E5F0]">
                          {m.maintenance_code}
                        </span>
                      </div>

                      {/* Independent Active / Inactive Toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        disabled={isToggling}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleActiveMutation.mutate({ id: m.id, nextActive: !isActive });
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-60 shrink-0 ${
                          isActive
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                            : 'bg-black border-[#252525] text-[#BDBDBD]'
                        }`}
                        title={`Set ${m.company_name} ${isActive ? 'Inactive' : 'Active'}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            isActive ? 'bg-emerald-400' : 'bg-[#737373]'
                          }`}
                        />
                        <span>{isActive ? 'Active' : 'Inactive'}</span>
                      </button>
                    </div>

                    {displayAddress && (
                      <p className="flex items-center gap-1.5 text-xs text-[#BDBDBD] truncate">
                        <MapPin className="h-3 w-3 text-[#00E5F0] shrink-0" />
                        <span className="truncate">{displayAddress}</span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#BDBDBD]">
                      {displayMobile && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-[#00E5F0] shrink-0" />
                          <span>{displayMobile}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-[#00E5F0] shrink-0" />
                        <span>
                          {formatDate(m.start_date)} – {formatDate(m.end_date)}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#252525] text-xs">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openMaintenanceFolder(m.id);
                    }}
                    className="inline-flex items-center gap-1 text-[#00E5F0] hover:underline font-medium cursor-pointer"
                  >
                    <span>Open Maintenance</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(m);
                      }}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] text-[11px] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3 text-[#00E5F0]" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletingMaintenance(m);
                      }}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 text-[11px] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Maintenance Modal (Company Name, Address, Mobile Number, Logo + Start/End Date only) */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !saveMaintenanceMutation.isPending && setAddModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <h2 className="text-sm font-semibold text-white">
                {editingMaintenance ? 'Edit Maintenance' : 'Add Maintenance'}
              </h2>
              <button
                type="button"
                onClick={() => !saveMaintenanceMutation.isPending && setAddModalOpen(false)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleMaintenanceFormSubmit} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                  Company Name <span className="text-red-400">*</span>
                </label>
                {loadingSourceProjects ? (
                  <div className="flex items-center gap-2 py-2 text-[#BDBDBD]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#00E5F0]" />
                    <span>Loading companies...</span>
                  </div>
                ) : (
                  <select
                    required
                    disabled={Boolean(editingMaintenance)}
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none disabled:opacity-60"
                  >
                    <option value="">Select a company...</option>
                    {uniqueCompanyProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.company_name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Auto-retrieved Company Details ONLY: Company Name, Address, Mobile Number */}
              {selectedCompany && (
                <div className="rounded-lg bg-black border border-[#252525] p-3 space-y-1.5 text-[11px]">
                  <div>
                    <span className="text-[#BDBDBD]">Company Name: </span>
                    <span className="font-semibold text-white">
                      {selectedCompany.company_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#BDBDBD]">Address: </span>
                    <span className="text-white">
                      {selectedCompany.address || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#BDBDBD]">Mobile Number: </span>
                    <span className="text-white">
                      {selectedCompany.mobile_number || '—'}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                  Amount (₹) <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#BDBDBD]">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={maintenanceAmountInput}
                    onChange={(e) => setMaintenanceAmountInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg bg-black border border-[#252525] pl-7 pr-3 py-2 text-xs text-white placeholder:text-[#737373] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                    Maintenance Start Date <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                    Maintenance End Date <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={startDate || undefined}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => !saveMaintenanceMutation.isPending && setAddModalOpen(false)}
                  className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMaintenanceMutation.isPending}
                  className="rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saveMaintenanceMutation.isPending ? 'Saving...' : 'Save Maintenance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingMaintenance)}
        onClose={() => !deleteMaintenanceMutation.isPending && setDeletingMaintenance(null)}
        onConfirm={() => {
          if (deletingMaintenance) deleteMaintenanceMutation.mutate(deletingMaintenance.id);
        }}
        title="Delete Maintenance Project"
        description={`Are you sure you want to delete "${deletingMaintenance?.company_name || ''} (${deletingMaintenance?.maintenance_code || ''})"? Associated documents, expenses, and bug records for this maintenance folder will also be removed.`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteMaintenanceMutation.isPending}
      />
    </div>
  );
}

// =====================================================================
// INDIVIDUAL MAINTENANCE PROJECT FOLDER VIEW
// =====================================================================
function MaintenanceProjectFolderView({
  taskId,
  maintenance,
  companyAddress,
  companyMobile,
  invoices,
  userId,
  onBack,
  onEditMaintenance,
  onDeleteMaintenance,
}: {
  taskId: string;
  maintenance: MaintenanceProjectRecord;
  companyAddress: string;
  companyMobile: string;
  invoices: MidDataInvoiceRecord[];
  userId?: string;
  onBack: () => void;
  onEditMaintenance: () => void;
  onDeleteMaintenance: () => void;
}) {
  const queryClient = useQueryClient();
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const invoicePdfRef = useRef<HTMLDivElement | null>(null);

  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<MaintenanceDocumentRecord | null>(null);

  // Expense modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<MaintenanceExpenseRecord | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<MaintenanceExpenseRecord | null>(null);
  const [expDesc, setExpDesc] = useState('');
  const [expCat, setExpCat] = useState<string>(MAINTENANCE_EXPENSE_CATEGORIES[0]);
  const [expDate, setExpDate] = useState(getTodayDateString());
  const [expAmount, setExpAmount] = useState('');
  const [expPaymentMethod, setExpPaymentMethod] = useState<string>('Bank Transfer');
  const [expNotes, setExpNotes] = useState('');

  // Bug modal state
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [editingBug, setEditingBug] = useState<MaintenanceBugRecord | null>(null);
  const [deletingBug, setDeletingBug] = useState<MaintenanceBugRecord | null>(null);
  const [bugTitle, setBugTitle] = useState('');
  const [bugDesc, setBugDesc] = useState('');

  // Invoice preview & payment modal state
  const [viewingInvoice, setViewingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [paymentInput, setPaymentInput] = useState('');

  const { data: documents = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['maintenanceDocuments', maintenance.id],
    queryFn: () => getMaintenanceDocuments(maintenance.id),
  });

  const { data: expenses = [], isLoading: loadingExpenses } = useQuery({
    queryKey: ['maintenanceExpenses', maintenance.id],
    queryFn: () => getMaintenanceExpenses(maintenance.id),
  });

  const { data: bugs = [], isLoading: loadingBugs } = useQuery({
    queryKey: ['maintenanceBugs', maintenance.id],
    queryFn: () => getMaintenanceBugs(maintenance.id),
  });

  const financials = useMemo(
    () =>
      calculateMaintenanceFinancials({
        invoices,
        expenses,
        baseAmount: maintenance.maintenance_amount,
      }),
    [invoices, expenses, maintenance.maintenance_amount]
  );

  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      await uploadMaintenanceDocument(maintenance.id, file);
      queryClient.invalidateQueries({ queryKey: ['maintenanceDocuments', maintenance.id] });
      toast.success('Document uploaded successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload document');
    } finally {
      setUploadingDoc(false);
      if (docInputRef.current) docInputRef.current.value = '';
    }
  };

  const handleOpenDoc = async (doc: MaintenanceDocumentRecord, download = false) => {
    try {
      const url = await getMaintenanceDocumentSignedUrl(doc.storage_path);
      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.document_name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to open document');
    }
  };

  const deleteDocMutation = useMutation({
    mutationFn: (doc: MaintenanceDocumentRecord) => deleteMaintenanceDocument(doc),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenanceDocuments', maintenance.id] });
      setDeletingDoc(null);
      toast.success('Document deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete document');
    },
  });

  const openAddExpense = () => {
    setEditingExpense(null);
    setExpDesc('');
    setExpCat(MAINTENANCE_EXPENSE_CATEGORIES[0]);
    setExpDate(getTodayDateString());
    setExpAmount('');
    setExpPaymentMethod('Bank Transfer');
    setExpNotes('');
    setExpenseModalOpen(true);
  };

  const openEditExpense = (row: MaintenanceExpenseRecord) => {
    setEditingExpense(row);
    setExpDesc(row.description);
    setExpCat(row.category || 'General');
    setExpDate(row.expense_date);
    setExpAmount(String(row.amount ?? ''));
    setExpPaymentMethod(row.payment_method || 'Bank Transfer');
    setExpNotes(row.notes || '');
    setExpenseModalOpen(true);
  };

  const saveExpenseMutation = useMutation({
    mutationFn: async () => {
      const amount = parseFloat(expAmount);
      if (!expDesc.trim()) throw new Error('Expense Description is required.');
      if (!expDate) throw new Error('Expense Date is required.');
      if (Number.isNaN(amount) || amount < 0) throw new Error('Enter a valid Expense Amount.');
      const payload = {
        description: expDesc.trim(),
        category: expCat,
        expense_date: expDate,
        amount: Number(amount.toFixed(2)),
        payment_method: expPaymentMethod,
        notes: expNotes.trim(),
      };
      if (editingExpense) {
        return updateMaintenanceExpense(editingExpense.id, payload);
      }
      return addMaintenanceExpense(maintenance.id, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenanceExpenses', maintenance.id] });
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceExpensesAll'] });
      setExpenseModalOpen(false);
      setEditingExpense(null);
      toast.success(editingExpense ? 'Expense updated' : 'Expense added');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save expense');
    },
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: (id: string) => deleteMaintenanceExpense(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenanceExpenses', maintenance.id] });
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceExpensesAll'] });
      setDeletingExpense(null);
      toast.success('Expense deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete expense');
    },
  });

  const openAddBug = () => {
    setEditingBug(null);
    setBugTitle('');
    setBugDesc('');
    setBugModalOpen(true);
  };

  const openEditBug = (bug: MaintenanceBugRecord) => {
    setEditingBug(bug);
    setBugTitle(bug.bug_title);
    setBugDesc(bug.description || '');
    setBugModalOpen(true);
  };

  const saveBugMutation = useMutation({
    mutationFn: async () => {
      if (!bugTitle.trim()) throw new Error('Bug Title is required.');
      if (editingBug) {
        return updateMaintenanceBug(editingBug.id, {
          bug_title: bugTitle.trim(),
          description: bugDesc.trim(),
        });
      }
      return addMaintenanceBug(maintenance.id, {
        bug_title: bugTitle.trim(),
        description: bugDesc.trim(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenanceBugs', maintenance.id] });
      setBugModalOpen(false);
      setEditingBug(null);
      toast.success(editingBug ? 'Bug record updated' : 'Bug record saved');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save bug record');
    },
  });

  const deleteBugMutation = useMutation({
    mutationFn: (id: string) => deleteMaintenanceBug(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenanceBugs', maintenance.id] });
      setDeletingBug(null);
      toast.success('Bug record deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete bug record');
    },
  });

  const updatePaymentMutation = useMutation({
    mutationFn: async () => {
      if (!paymentInvoice) return;
      const val = parseFloat(paymentInput);
      if (Number.isNaN(val) || val < 0) throw new Error('Enter a valid paid amount.');
      return updateMaintenanceInvoicePayment(taskId, paymentInvoice.id, val, userId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataInvoices', taskId] });
      setPaymentInvoice(null);
      toast.success('Invoice payment updated');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to update invoice payment');
    },
  });

  const handleExportInvoicePdf = async () => {
    if (!invoicePdfRef.current || !viewingInvoice || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportInvoiceToPdf(invoicePdfRef.current, viewingInvoice.invoice_number);
      toast.success(`Downloaded ${viewingInvoice.invoice_number}.pdf`);
    } catch {
      toast.error('Failed to export invoice PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Header Bar */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#00E5F0]" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {maintenance.company_name}
              </h2>
              <span className="rounded bg-[#00E5F0]/15 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-mono font-semibold text-[#00E5F0]">
                {maintenance.maintenance_code}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#BDBDBD]">
              {companyAddress && (
                <span className="inline-flex items-center gap-1 truncate">
                  <MapPin className="h-3 w-3 text-[#00E5F0] shrink-0" />
                  <span className="truncate">{companyAddress}</span>
                </span>
              )}
              {companyMobile && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Phone className="h-3 w-3 text-[#00E5F0] shrink-0" />
                  <span>{companyMobile}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Calendar className="h-3 w-3 text-[#00E5F0] shrink-0" />
                <span>
                  {formatDate(maintenance.start_date)} – {formatDate(maintenance.end_date)}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEditMaintenance}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-[#00E5F0]" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={onDeleteMaintenance}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-400 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* 5 Financial Summary Cards (exact requested order) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Total Amount
          </span>
          <p className="mt-1 text-base font-semibold text-white">
            {formatInr(financials.totalAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Profit
          </span>
          <p className="mt-1 text-base font-semibold" style={{ color: '#FF69B4' }}>
            {formatInr(financials.profit)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Total Paid
          </span>
          <p className="mt-1 text-base font-semibold text-emerald-400">
            {formatInr(financials.totalPaid)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Remaining Amount
          </span>
          <p className="mt-1 text-base font-semibold text-amber-300">
            {formatInr(financials.remainingAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5 col-span-2 sm:col-span-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Total Expenses
          </span>
          <p className="mt-1 text-base font-semibold text-rose-400">
            {formatInr(financials.totalExpenses)}
          </p>
        </div>
      </div>

      {/* SECTION 1: Maintenance Documents */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#252525]">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#00E5F0]" />
            <h3 className="text-sm font-semibold text-white">
              Maintenance Documents ({documents.length})
            </h3>
          </div>
          <div>
            <input
              ref={docInputRef}
              type="file"
              onChange={handleUploadDocument}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingDoc}
              onClick={() => docInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {uploadingDoc ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>Upload Document</span>
            </button>
          </div>
        </div>

        {loadingDocs ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">Loading documents...</div>
        ) : documents.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">
            No documents uploaded for this maintenance project yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                  <th className="py-2.5 px-3">Document Name</th>
                  <th className="py-2.5 px-3">File Type</th>
                  <th className="py-2.5 px-3">Upload Date</th>
                  <th className="py-2.5 px-3">File Size</th>
                  <th className="py-2.5 px-3 text-center w-32">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252525] text-white">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-black/50">
                    <td className="py-2.5 px-3 font-medium truncate max-w-[260px]">
                      {doc.document_name}
                    </td>
                    <td className="py-2.5 px-3 text-[#BDBDBD]">{doc.file_type || '--'}</td>
                    <td className="py-2.5 px-3 text-[#BDBDBD] whitespace-nowrap">
                      {formatDate(doc.uploaded_at)}
                    </td>
                    <td className="py-2.5 px-3 text-[#BDBDBD] whitespace-nowrap">
                      {formatBytes(doc.file_size)}
                    </td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenDoc(doc, false)}
                          className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                          title="View document"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDoc(doc, true)}
                          className="rounded p-1 bg-black border border-[#252525] text-emerald-400 hover:border-emerald-500/40 cursor-pointer"
                          title="Download document"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingDoc(doc)}
                          className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                          title="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 2: Maintenance Invoices */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#252525]">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#00E5F0]" />
            <h3 className="text-sm font-semibold text-white">
              Maintenance Invoices ({invoices.length})
            </h3>
          </div>
          <span className="text-[11px] text-[#BDBDBD]">
            Generated via MID DATA → Admin → Invoice (Project Type: Maintenance)
          </span>
        </div>

        {invoices.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">
            No Maintenance invoices generated for this folder yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                  <th className="py-2.5 px-3">Invoice Number</th>
                  <th className="py-2.5 px-3">Company Name</th>
                  <th className="py-2.5 px-3">Address</th>
                  <th className="py-2.5 px-3">Mobile Number</th>
                  <th className="py-2.5 px-3">Invoice Date</th>
                  <th className="py-2.5 px-3 text-right">Invoice Amount</th>
                  <th className="py-2.5 px-3 text-right">Paid Amount</th>
                  <th className="py-2.5 px-3 text-right">Remaining</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252525] text-white">
                {invoices.map((inv) => {
                  const total = Number(inv.amount || 0);
                  const paid =
                    inv.paid_amount != null
                      ? Math.max(0, Math.min(total, Number(inv.paid_amount)))
                      : total;
                  const remaining = Math.max(0, total - paid);
                  const status =
                    inv.invoice_status ||
                    (total <= 0 || paid >= total
                      ? 'Paid'
                      : paid > 0
                        ? 'Partial'
                        : 'Unpaid');
                  const invAddress = companyAddress || inv.project_snapshot?.location || '—';
                  const invMobile = companyMobile || inv.project_snapshot?.mobile_number || '—';
                  return (
                    <tr key={inv.id} className="hover:bg-black/50">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#00E5F0] whitespace-nowrap">
                        {inv.invoice_number}
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        {maintenance.company_name}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD] max-w-[200px] truncate">
                        {invAddress}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD] whitespace-nowrap">
                        {invMobile}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD] whitespace-nowrap">
                        {formatDate(inv.invoice_date)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                        {formatInr(total)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-emerald-400 whitespace-nowrap">
                        {formatInr(paid)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-amber-300 whitespace-nowrap">
                        {formatInr(remaining)}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${getInvoiceStatusBadge(
                            status
                          )}`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingInvoice(inv)}
                            className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                            title="View Invoice PDF"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentInvoice(inv);
                              setPaymentInput(String(paid));
                            }}
                            className="rounded p-1 bg-black border border-[#252525] text-emerald-400 hover:border-emerald-500/40 cursor-pointer"
                            title="Update Paid Amount"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 3: Expense Breakdown */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#252525]">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Expense Breakdown ({expenses.length})
            </h3>
            <p className="text-[11px] text-[#BDBDBD]">
              Total Expenses: <strong className="text-rose-400">{formatInr(financials.totalExpenses)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={openAddExpense}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ Add Expense</span>
          </button>
        </div>

        {loadingExpenses ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">
            No expenses recorded for this maintenance project yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Payment Method</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-center w-24">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252525] text-white">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-black/50">
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                      {formatDate(exp.expense_date)}
                    </td>
                    <td className="py-2.5 px-3 font-medium">{exp.description}</td>
                    <td className="py-2.5 px-3 text-[#00E5F0]">{exp.category}</td>
                    <td className="py-2.5 px-3 text-[#BDBDBD]">
                      {exp.payment_method || '--'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-rose-400 whitespace-nowrap">
                      {formatInr(exp.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-[#BDBDBD]">{exp.notes || '--'}</td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditExpense(exp)}
                          className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                          title="Edit expense"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingExpense(exp)}
                          className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                          title="Delete expense"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 4: Bug Fixing */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#252525]">
          <div className="flex items-center gap-2">
            <Bug className="h-4 w-4 text-[#00E5F0]" />
            <h3 className="text-sm font-semibold text-white">
              Bug Fixing ({bugs.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={openAddBug}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ Add Bug</span>
          </button>
        </div>

        {loadingBugs ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">Loading bugs...</div>
        ) : bugs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">
            No bug records logged for this maintenance project yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                  <th className="py-2.5 px-3">Bug Title</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Created Date</th>
                  <th className="py-2.5 px-3 text-center w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252525] text-white">
                {bugs.map((bug) => (
                  <tr key={bug.id} className="hover:bg-black/50">
                    <td className="py-2.5 px-3 font-medium">{bug.bug_title}</td>
                    <td className="py-2.5 px-3 text-[#BDBDBD]">
                      {bug.description || '--'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                      {formatDate(bug.created_at)}
                    </td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditBug(bug)}
                          className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                          title="Edit bug"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingBug(bug)}
                          className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                          title="Delete bug"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Expense Modal */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !saveExpenseMutation.isPending && setExpenseModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <h2 className="text-sm font-semibold text-white">
                {editingExpense ? 'Edit Expense' : 'Add Expense'}
              </h2>
              <button
                type="button"
                onClick={() => !saveExpenseMutation.isPending && setExpenseModalOpen(false)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveExpenseMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                  Expense Description *
                </label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                    Category *
                  </label>
                  <select
                    value={expCat}
                    onChange={(e) => setExpCat(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  >
                    {MAINTENANCE_EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                    Payment Method
                  </label>
                  <select
                    value={expPaymentMethod}
                    onChange={(e) => setExpPaymentMethod(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  >
                    {MAINTENANCE_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs text-[#BDBDBD] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveExpenseMutation.isPending}
                  className="rounded-lg bg-[#00E5F0] text-black px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saveExpenseMutation.isPending ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Bug Modal */}
      {bugModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !saveBugMutation.isPending && setBugModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <h2 className="text-sm font-semibold text-white">
                {editingBug ? 'Edit Bug' : 'Add Bug'}
              </h2>
              <button
                type="button"
                onClick={() => !saveBugMutation.isPending && setBugModalOpen(false)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveBugMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                  Bug Title *
                </label>
                <input
                  type="text"
                  required
                  value={bugTitle}
                  onChange={(e) => setBugTitle(e.target.value)}
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={bugDesc}
                  onChange={(e) => setBugDesc(e.target.value)}
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => setBugModalOpen(false)}
                  className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs text-[#BDBDBD] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveBugMutation.isPending}
                  className="rounded-lg bg-[#00E5F0] text-black px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saveBugMutation.isPending ? 'Saving...' : 'Save Bug'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Invoice Payment Modal */}
      {paymentInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !updatePaymentMutation.isPending && setPaymentInvoice(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <h2 className="text-sm font-semibold text-white">
                Update Payment ({paymentInvoice.invoice_number})
              </h2>
              <button
                type="button"
                onClick={() => setPaymentInvoice(null)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updatePaymentMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <p className="text-[#BDBDBD]">
                Invoice Amount: <strong className="text-white">{formatInr(paymentInvoice.amount)}</strong>
              </p>
              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wider text-[#BDBDBD]">
                  Paid Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={paymentInvoice.amount}
                  required
                  value={paymentInput}
                  onChange={(e) => setPaymentInput(e.target.value)}
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => setPaymentInvoice(null)}
                  className="rounded-lg bg-black border border-[#252525] px-3.5 py-1.5 text-xs text-[#BDBDBD] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatePaymentMutation.isPending}
                  className="rounded-lg bg-[#00E5F0] text-black px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {updatePaymentMutation.isPending ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice PDF Preview Modal */}
      {viewingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85">
          <div className="relative w-full max-w-4xl max-h-[92vh] rounded-xl bg-[#0D0D0D] border border-[#252525] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#252525]">
              <h3 className="text-sm font-semibold text-white">
                Invoice {viewingInvoice.invoice_number}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportInvoicePdf}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{exportingPdf ? 'Exporting...' : 'Download PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingInvoice(null)}
                  className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-neutral-900 flex justify-center">
              <div className="bg-white shadow-lg">
                <InvoiceDocument
                  ref={invoicePdfRef}
                  data={{
                    invoice_number: viewingInvoice.invoice_number,
                    invoice_date: viewingInvoice.invoice_date,
                    items: viewingInvoice.items,
                    item_name: viewingInvoice.item_name,
                    amount: viewingInvoice.amount,
                    payment_method: viewingInvoice.payment_method,
                    payment_method_custom: viewingInvoice.payment_method_custom,
                    project_snapshot: {
                      project_type: 'maintenance',
                      project_id: maintenance.id,
                      maintenance_id: maintenance.id,
                      maintenance_code: maintenance.maintenance_code,
                      primary_name: maintenance.company_name,
                      secondary_name: undefined,
                      location: companyAddress || viewingInvoice.project_snapshot?.location || undefined,
                      mobile_number: companyMobile || viewingInvoice.project_snapshot?.mobile_number || undefined,
                    },
                    template: viewingInvoice.template_snapshot,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Dialogs */}
      <ConfirmDialog
        open={Boolean(deletingDoc)}
        onClose={() => setDeletingDoc(null)}
        onConfirm={() => deletingDoc && deleteDocMutation.mutate(deletingDoc)}
        title="Delete Document"
        description={`Delete "${deletingDoc?.document_name || ''}"?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteDocMutation.isPending}
      />

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={() => deletingExpense && deleteExpenseMutation.mutate(deletingExpense.id)}
        title="Delete Expense"
        description={`Delete expense "${deletingExpense?.description || ''}"?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteExpenseMutation.isPending}
      />

      <ConfirmDialog
        open={Boolean(deletingBug)}
        onClose={() => setDeletingBug(null)}
        onConfirm={() => deletingBug && deleteBugMutation.mutate(deletingBug.id)}
        title="Delete Bug Record"
        description={`Delete bug "${deletingBug?.bug_title || ''}"?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteBugMutation.isPending}
      />
    </div>
  );
}
