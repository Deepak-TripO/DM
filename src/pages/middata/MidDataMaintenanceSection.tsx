import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidFinanceProjects,
  getMidFinanceProjectById,
  normalizeProjectStatus,
  type MidFinanceProject,
} from '@/services/midFinanceProjectService';
import {
  getMetaRecordsWithStatus,
  createMetaRecord,
  updateMetaRecord,
  deleteMetaRecord,
  type MetaRecordStatus,
  type MidDataMetaRecord,
} from '@/services/midDataMetaService';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';
import {
  Layers,
  ArrowLeft,
  Plus,
  Search,
  Building2,
  Pencil,
  Trash2,
  Loader2,
  AlertTriangle,
  X,
  ArrowRight,
  MapPin,
  Phone,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataMaintenanceSectionProps {
  taskId: string;
  resetSignal?: number;
  onBackToProject: () => void;
}

const META_STATUS_OPTIONS: MetaRecordStatus[] = ['Active', 'Paused', 'Pending', 'Completed'];

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function getStatusBadgeClasses(status: MetaRecordStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-500/15 text-emerald-400';
    case 'Paused':
      return 'bg-amber-500/15 text-amber-300';
    case 'Completed':
      return 'bg-[#00E5F0]/15 text-[#00E5F0]';
    case 'Pending':
    default:
      return 'bg-slate-500/20 text-[#BDBDBD]';
  }
}

/**
 * MID DATA -> Maintenance workspace featuring the renamed "Meta" section
 * organized strictly per company/project ID using existing mid_finance_projects.
 */
export function MidDataMaintenanceSection({
  taskId,
  resetSignal,
  onBackToProject,
}: MidDataMaintenanceSectionProps) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMetaOpen = searchParams.get('metaSection') === 'meta';
  const selectedProjectId = isMetaOpen ? searchParams.get('metaProjectId') || '' : '';

  const [companySearch, setCompanySearch] = useState('');
  const [recordSearch, setRecordSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MidDataMetaRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<MidDataMetaRecord | null>(null);

  // Meta Form State
  const [title, setTitle] = useState('');
  const [adAccountName, setAdAccountName] = useState('');
  const [adAccountId, setAdAccountId] = useState('');
  const [monthlyBudget, setMonthlyBudget] = useState('');
  const [status, setStatus] = useState<MetaRecordStatus>('Active');
  const [startDate, setStartDate] = useState('');
  const [notes, setNotes] = useState('');
  const [titleError, setTitleError] = useState('');

  const saveLockRef = useRef(false);
  const prevResetSignalRef = useRef(resetSignal ?? 0);

  // Return to company directory when user explicitly clicks Meta in navigation
  useEffect(() => {
    const currentSignal = resetSignal ?? 0;
    if (currentSignal > 0 && currentSignal !== prevResetSignalRef.current) {
      prevResetSignalRef.current = currentSignal;
      setSearchParams(
        (prev) => {
          if (!prev.has('metaProjectId')) return prev;
          const next = new URLSearchParams(prev);
          next.delete('metaProjectId');
          return next;
        },
        { replace: true }
      );
    } else {
      prevResetSignalRef.current = currentSignal;
    }
  }, [resetSignal, setSearchParams]);

  // Reuse existing company/project folders when Meta section is opened
  const { data: allCompanies = [], isLoading: loadingCompanies } = useQuery({
    queryKey: ['midFinanceProjects', taskId, ''],
    queryFn: () => getMidFinanceProjects(taskId, ''),
    enabled: isMetaOpen,
    staleTime: 1000 * 30,
  });

  const { data: selectedCompanyDirect } = useQuery({
    queryKey: ['midFinanceProject', selectedProjectId],
    queryFn: () => getMidFinanceProjectById(selectedProjectId),
    enabled: isMetaOpen && Boolean(selectedProjectId),
    staleTime: 1000 * 15,
  });

  const selectedCompany: MidFinanceProject | null = useMemo(() => {
    if (!selectedProjectId) return null;
    return (
      selectedCompanyDirect ||
      allCompanies.find((p) => p.id === selectedProjectId) ||
      null
    );
  }, [selectedProjectId, selectedCompanyDirect, allCompanies]);

  // All Meta records overview (for per-company counts)
  const {
    data: allMetaResult = { records: [], tableMissing: false },
    isLoading: loadingAllMeta,
  } = useQuery({
    queryKey: ['midDataMetaRecords', 'all'],
    queryFn: () => getMetaRecordsWithStatus(),
    enabled: isMetaOpen,
    staleTime: 1000 * 20,
  });

  // Selected company's strictly scoped Meta records (filtered by project_id)
  const {
    data: companyMetaResult = { records: [], tableMissing: false },
    isLoading: loadingCompanyMeta,
  } = useQuery({
    queryKey: ['midDataMetaRecords', selectedProjectId],
    queryFn: () => getMetaRecordsWithStatus(selectedProjectId),
    enabled: isMetaOpen && Boolean(selectedProjectId),
    staleTime: 1000 * 15,
  });

  const tableMissing = allMetaResult.tableMissing || companyMetaResult.tableMissing;

  // Group counts strictly by project_id so identical company names never collide
  const countsByProjectId = useMemo(() => {
    const map = new Map<string, { total: number; active: number; budget: number }>();
    for (const rec of allMetaResult.records) {
      const current = map.get(rec.project_id) || { total: 0, active: 0, budget: 0 };
      current.total += 1;
      if (rec.status === 'Active') {
        current.active += 1;
      }
      current.budget += Number(rec.monthly_budget || 0);
      map.set(rec.project_id, current);
    }
    return map;
  }, [allMetaResult.records]);

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return allCompanies;
    return allCompanies.filter(
      (c) =>
        (c.company_name || '').toLowerCase().includes(q) ||
        (c.project_name || '').toLowerCase().includes(q) ||
        (c.mobile_number || '').toLowerCase().includes(q)
    );
  }, [allCompanies, companySearch]);

  const scopedCompanyRecords = useMemo(() => {
    const rows = companyMetaResult.records.filter(
      (r) => r.project_id === selectedProjectId
    );
    const q = recordSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.ad_account_name.toLowerCase().includes(q) ||
        r.ad_account_id.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
    );
  }, [companyMetaResult.records, selectedProjectId, recordSearch]);

  const handleOpenMetaSection = () => {
    setCompanySearch('');
    setRecordSearch('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.set('projectTab', 'maintenance');
      next.set('metaSection', 'meta');
      next.delete('metaProjectId');
      return next;
    });
  };

  const handleCloseMetaSection = () => {
    setCompanySearch('');
    setRecordSearch('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.set('projectTab', 'maintenance');
      next.delete('metaSection');
      next.delete('metaProjectId');
      return next;
    });
  };

  const openCompanyMeta = (project: MidFinanceProject) => {
    setRecordSearch('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.set('projectTab', 'maintenance');
      next.set('metaSection', 'meta');
      next.set('metaProjectId', project.id);
      return next;
    });
  };

  const closeCompanyMeta = () => {
    setRecordSearch('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.set('projectTab', 'maintenance');
      next.set('metaSection', 'meta');
      next.delete('metaProjectId');
      return next;
    });
  };

  const resetModalForm = () => {
    setTitle('');
    setAdAccountName('');
    setAdAccountId('');
    setMonthlyBudget('');
    setStatus('Active');
    setStartDate('');
    setNotes('');
    setTitleError('');
    setEditingRecord(null);
  };

  const handleOpenCreateModal = () => {
    resetModalForm();
    setModalOpen(true);
  };

  const handleOpenEditModal = (rec: MidDataMetaRecord) => {
    setEditingRecord(rec);
    setTitle(rec.title);
    setAdAccountName(rec.ad_account_name);
    setAdAccountId(rec.ad_account_id);
    setMonthlyBudget(rec.monthly_budget ? String(rec.monthly_budget) : '');
    setStatus(rec.status);
    setStartDate(rec.start_date || '');
    setNotes(rec.notes || '');
    setTitleError('');
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProjectId) throw new Error('No company selected.');
      const budgetNum = monthlyBudget.trim() ? Number(monthlyBudget) : 0;
      if (isNaN(budgetNum) || budgetNum < 0) {
        throw new Error('Monthly budget must be 0 or higher.');
      }
      if (editingRecord) {
        return updateMetaRecord(editingRecord.id, selectedProjectId, {
          task_id: taskId,
          title,
          ad_account_name: adAccountName,
          ad_account_id: adAccountId,
          monthly_budget: budgetNum,
          status,
          start_date: startDate || null,
          notes,
        });
      }
      return createMetaRecord({
        task_id: taskId,
        project_id: selectedProjectId,
        title,
        ad_account_name: adAccountName,
        ad_account_id: adAccountId,
        monthly_budget: budgetNum,
        status,
        start_date: startDate || null,
        notes,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaRecords'] });
      toast.success(editingRecord ? 'Meta record updated' : 'Meta record saved');
      setModalOpen(false);
      resetModalForm();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save Meta record');
    },
    onSettled: () => {
      saveLockRef.current = false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (rec: MidDataMetaRecord) => deleteMetaRecord(rec.id, rec.project_id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaRecords'] });
      setDeletingRecord(null);
      toast.success('Meta record deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete Meta record');
    },
  });

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLockRef.current || saveMutation.isPending) return;
    if (!title.trim()) {
      setTitleError('Record title is required.');
      return;
    }
    setTitleError('');
    saveLockRef.current = true;
    saveMutation.mutate();
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Maintenance Header Bar with explicit Meta section/tab (never auto-opened) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full border-b border-[#252525] pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold tracking-tight text-white">
            Maintenance
          </h2>

          {/* Separate Meta section/tab button inside Maintenance */}
          <button
            type="button"
            onClick={() => (isMetaOpen ? handleCloseMetaSection() : handleOpenMetaSection())}
            aria-pressed={isMetaOpen}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer',
              isMetaOpen
                ? 'bg-[#00E5F0] text-black border-[#00E5F0]'
                : 'bg-[#0D0D0D] text-[#00E5F0] border-[#00E5F0] hover:bg-[#00E5F0]/10'
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Meta</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onBackToProject}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer self-start sm:self-auto"
          title="Return to Project Management"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Project</span>
        </button>
      </div>

      {/* Missing SQL Schema Warning (only when Meta is opened and 057_mid_data_meta_records.sql is not run yet) */}
      {isMetaOpen && tableMissing && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-300">
              Database Table Setup Required for Meta Maintenance
            </p>
            <p className="text-[11px] text-amber-200/90">
              Please run <code className="text-amber-100">supabase/migrations/057_mid_data_meta_records.sql</code> in the Supabase SQL Editor to enable creating and saving company Meta records.
            </p>
          </div>
        </div>
      )}

      {/* VIEW 0: MAINTENANCE PAGE OVERVIEW (default view before clicking Meta) */}
      {!isMetaOpen ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-white">
                Project Maintenance Workspace
              </h3>
              <p className="text-xs text-[#BDBDBD]">
                Select a maintenance section below to manage company-wise records.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={handleOpenMetaSection}
                className="group flex flex-col justify-between rounded-xl bg-black p-4 text-left border border-[#252525] hover:border-[#00E5F0] transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#00E5F0]">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white group-hover:text-[#00E5F0] transition-colors">
                        Meta
                      </h4>
                      <p className="text-[11px] text-[#BDBDBD]">
                        Company-wise Meta Ads management
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#BDBDBD] group-hover:text-[#00E5F0] transition-colors shrink-0" />
                </div>
              </button>
            </div>
          </div>
        </div>
      ) : selectedProjectId ? (
        selectedCompany ? (
          <div className="space-y-4">
            {/* Selected Company Header & Controls */}
            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={closeCompanyMeta}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] transition-colors cursor-pointer shrink-0"
                  title="Back to All Companies (Meta)"
                  aria-label="Back to All Companies"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                {selectedCompany.company_logo ? (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252525] p-1 bg-white shrink-0 overflow-hidden">
                    <img
                      src={selectedCompany.company_logo}
                      alt={selectedCompany.company_name}
                      className="h-full w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#00E5F0] shrink-0">
                    <Building2 className="h-5 w-5" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-white truncate">
                      {selectedCompany.company_name}
                    </h2>
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                        normalizeProjectStatus(selectedCompany.status) === 'Active'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-rose-500/15 text-rose-400'
                      )}
                    >
                      {normalizeProjectStatus(selectedCompany.status)}
                    </span>
                  </div>
                  <p className="text-xs text-[#BDBDBD] truncate">
                    Project: {selectedCompany.project_name} &middot; Meta Ads Management
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Meta Record</span>
              </button>
            </div>

            {/* Search within Selected Company's Meta Records */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative w-full sm:max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
                <input
                  type="text"
                  value={recordSearch}
                  onChange={(e) => setRecordSearch(e.target.value)}
                  placeholder={`Search Meta records for ${selectedCompany.company_name}...`}
                  className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-[#BDBDBD]">
                <span>Total Records:</span>
                <span className="font-semibold text-[#00E5F0]">{scopedCompanyRecords.length}</span>
              </div>
            </div>

            {/* Scoped Meta Records List / Table */}
            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] w-full overflow-hidden">
              {loadingCompanyMeta ? (
                <div className="flex h-36 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
                </div>
              ) : scopedCompanyRecords.length === 0 ? (
                <div className="p-8 text-center flex flex-col items-center justify-center space-y-2.5">
                  <Layers className="h-8 w-8 text-[#00E5F0]" />
                  <h3 className="text-sm font-semibold text-white">
                    No Meta records for {selectedCompany.company_name}
                  </h3>
                  <p className="text-xs text-[#BDBDBD] max-w-md">
                    Store separate Meta Ads management details, ad account references, budgets, and status notes for this company.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenCreateModal}
                    className="mt-1 flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add First Meta Record</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Desktop & Tablet Table */}
                  <div className="hidden md:block w-full overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-black text-[#BDBDBD] uppercase tracking-wider font-semibold text-[11px] border-b border-[#252525]">
                          <th className="py-2.5 px-3 w-12 text-center">S.No</th>
                          <th className="py-2.5 px-3">Title & Notes</th>
                          <th className="py-2.5 px-3">Ad Account / Page</th>
                          <th className="py-2.5 px-3">Account ID</th>
                          <th className="py-2.5 px-3 text-right">Monthly Budget</th>
                          <th className="py-2.5 px-3">Start Date</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-center w-24">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#252525] text-white">
                        {scopedCompanyRecords.map((rec, idx) => (
                          <tr key={rec.id} className="hover:bg-black/60 transition-colors align-top">
                            <td className="py-2.5 px-3 text-center text-[#BDBDBD]">{idx + 1}</td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-white">{rec.title}</div>
                              {rec.notes && (
                                <p className="text-[11px] text-[#BDBDBD] mt-0.5 whitespace-pre-wrap">
                                  {rec.notes}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[#BDBDBD]">
                              {rec.ad_account_name || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-[#BDBDBD]">
                              {rec.ad_account_id || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-[#00E5F0] whitespace-nowrap">
                              {formatInr(rec.monthly_budget)}
                            </td>
                            <td className="py-2.5 px-3 text-[#BDBDBD] whitespace-nowrap">
                              {rec.start_date || '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={cn(
                                  'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                                  getStatusBadgeClasses(rec.status)
                                )}
                              >
                                {rec.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(rec)}
                                  className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                                  title="Edit Meta record"
                                  aria-label="Edit Meta record"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingRecord(rec)}
                                  className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 transition-colors cursor-pointer"
                                  title="Delete Meta record"
                                  aria-label="Delete Meta record"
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

                  {/* Mobile Card List (< md) */}
                  <div className="md:hidden divide-y divide-[#252525]">
                    {scopedCompanyRecords.map((rec) => (
                      <div key={rec.id} className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-xs font-semibold text-white">{rec.title}</h4>
                            {rec.ad_account_name && (
                              <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                                Page / Account: {rec.ad_account_name}
                              </p>
                            )}
                          </div>
                          <span
                            className={cn(
                              'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider shrink-0',
                              getStatusBadgeClasses(rec.status)
                            )}
                          >
                            {rec.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#BDBDBD]">
                          <span>
                            Budget: <strong className="text-[#00E5F0]">{formatInr(rec.monthly_budget)}</strong>
                          </span>
                          {rec.ad_account_id && (
                            <span className="font-mono">ID: {rec.ad_account_id}</span>
                          )}
                          {rec.start_date && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {rec.start_date}
                            </span>
                          )}
                        </div>

                        {rec.notes && (
                          <p className="text-[11px] text-[#BDBDBD] bg-black rounded-lg border border-[#252525] p-2 whitespace-pre-wrap">
                            {rec.notes}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(rec)}
                            className="flex items-center gap-1 rounded-lg bg-black border border-[#252525] px-2.5 py-1 text-[11px] font-medium text-[#00E5F0] cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(rec)}
                            className="flex items-center gap-1 rounded-lg bg-black border border-[#252525] px-2.5 py-1 text-[11px] font-medium text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : loadingCompanies ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
          </div>
        ) : (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center space-y-3 max-w-md mx-auto">
            <p className="text-sm font-semibold text-white">Company folder not found</p>
            <button
              type="button"
              onClick={closeCompanyMeta}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Companies</span>
            </button>
          </div>
        )
      ) : (
        /* VIEW 2: COMPANY-WISE META DIRECTORY */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
              <input
                type="text"
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
                placeholder="Search companies by name or project..."
                className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-1.5 text-[#BDBDBD]">
                Companies: <strong className="text-white">{allCompanies.length}</strong>
              </div>
              <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-1.5 text-[#BDBDBD]">
                Meta Records: <strong className="text-[#00E5F0]">{allMetaResult.records.length}</strong>
              </div>
            </div>
          </div>

          {loadingCompanies || loadingAllMeta ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
            </div>
          ) : filteredCompanies.length === 0 ? (
            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[200px] space-y-2.5">
              <Building2 className="h-8 w-8 text-[#00E5F0]" />
              <h3 className="text-sm font-semibold text-white">
                {companySearch.trim() ? 'No matching companies found' : 'No project companies yet'}
              </h3>
              <p className="text-xs text-[#BDBDBD] max-w-md">
                Create a company/project folder inside MID DATA Project first to organize its Meta management information here.
              </p>
              <button
                type="button"
                onClick={onBackToProject}
                className="mt-1 flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Go to Project Section</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 w-full">
              {filteredCompanies.map((company) => {
                const companyStatus = normalizeProjectStatus(company.status);
                const stats = countsByProjectId.get(company.id) || { total: 0, active: 0, budget: 0 };
                return (
                  <div
                    key={company.id}
                    onClick={() => openCompanyMeta(company)}
                    className="group flex flex-col justify-between rounded-xl bg-[#0D0D0D] p-4 border border-[#252525] hover:border-[#00E5F0] transition-colors cursor-pointer"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        {company.company_logo ? (
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252525] p-1 bg-white shrink-0 overflow-hidden">
                            <img
                              src={company.company_logo}
                              alt={company.company_name}
                              className="h-full w-full object-contain"
                            />
                          </div>
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#00E5F0] shrink-0">
                            <Building2 className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-white truncate group-hover:text-[#00E5F0] transition-colors">
                            {company.company_name}
                          </h3>
                          <p className="text-xs text-[#BDBDBD] truncate">
                            {company.project_name}
                          </p>
                        </div>

                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0',
                            companyStatus === 'Active'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                          )}
                        >
                          {companyStatus}
                        </span>
                      </div>

                      {(company.address || company.mobile_number) && (
                        <div className="space-y-1 text-[11px] text-[#BDBDBD] pt-0.5">
                          {company.address && (
                            <div className="flex items-center gap-1.5 truncate">
                              <MapPin className="h-3 w-3 shrink-0 text-[#00E5F0]/80" />
                              <span className="truncate">{company.address}</span>
                            </div>
                          )}
                          {company.mobile_number && (
                            <div className="flex items-center gap-1.5 truncate">
                              <Phone className="h-3 w-3 shrink-0 text-[#00E5F0]/80" />
                              <span>{company.mobile_number}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-[#252525] flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-black border border-[#252525] px-2 py-0.5 text-[11px] text-[#00E5F0] font-semibold">
                          {stats.total} {stats.total === 1 ? 'Record' : 'Records'}
                        </span>
                        {stats.active > 0 && (
                          <span className="text-[11px] text-emerald-400 font-medium">
                            {stats.active} Active
                          </span>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#BDBDBD] group-hover:text-[#00E5F0] transition-colors">
                        <span>Open Meta</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Meta Record Modal */}
      {modalOpen && selectedCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {editingRecord ? 'Edit Meta Record' : 'Add Meta Record'}
                </h3>
                <p className="text-[11px] text-[#00E5F0] mt-0.5">
                  Company: {selectedCompany.company_name} ({selectedCompany.project_name})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  resetModalForm();
                }}
                className="rounded-lg p-1.5 text-[#BDBDBD] hover:text-white hover:bg-black cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Meta Record / Management Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (titleError) setTitleError('');
                  }}
                  placeholder="e.g. Monthly Lead Generation / Brand Awareness Setup"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                />
                {titleError && <p className="mt-1 text-[11px] text-red-400">{titleError}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Meta Ad Account / Page Name
                  </label>
                  <input
                    type="text"
                    value={adAccountName}
                    onChange={(e) => setAdAccountName(e.target.value)}
                    placeholder="e.g. ABC Travels Official"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Meta Ad Account / Business ID
                  </label>
                  <input
                    type="text"
                    value={adAccountId}
                    onChange={(e) => setAdAccountId(e.target.value)}
                    placeholder="e.g. act_1234567890"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Monthly Budget (INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={monthlyBudget}
                    onChange={(e) => setMonthlyBudget(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as MetaRecordStatus)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                  >
                    {META_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Management Notes / Details
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Enter Meta management notes, target audience notes, deliverables, etc."
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    resetModalForm();
                  }}
                  className="rounded-lg bg-black border border-[#252525] px-3.5 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editingRecord ? 'Save Changes' : 'Save Meta Record'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deletingRecord)}
        title="Delete Meta Record"
        description={`Are you sure you want to delete "${deletingRecord?.title || ''}"?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteMutation.isPending}
        onClose={() => setDeletingRecord(null)}
        onConfirm={() => {
          if (deletingRecord) {
            deleteMutation.mutate(deletingRecord);
          }
        }}
      />
    </div>
  );
}
