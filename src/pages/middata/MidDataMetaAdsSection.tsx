import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidFinanceProjects,
  type MidFinanceProject,
} from '@/services/midFinanceProjectService';
import {
  getMetaAdsRecords,
  createMetaAdRecord,
  updateMetaAdRecord,
  deleteMetaAdRecord,
  validateMetaAdInput,
  findDuplicateMetaAdRecord,
  normalizeExternalUrl,
  META_CAMPAIGN_STATUSES,
  META_MANAGEMENT_STATUSES,
  META_CAMPAIGN_OBJECTIVES,
  META_CAMPAIGN_TYPES,
  type MidDataMetaAdRecord,
  type UpsertMetaAdInput,
  type MetaCampaignStatus,
  type MetaManagementStatus,
  type MetaAdValidationErrors,
} from '@/services/midDataMetaAdsService';
import { useAdmin } from '@/hooks/useAdmin';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';
import {
  Megaphone,
  Plus,
  Search,
  Building2,
  Eye,
  Pencil,
  Trash2,
  Loader2,
  AlertTriangle,
  X,
  ExternalLink,
  Filter,
  IndianRupee,
  Calendar,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataMetaAdsSectionProps {
  taskId: string;
  resetSignal?: number;
}

interface CompanyGroupOption {
  key: string; // normalized company key or single project_id key
  companyName: string;
  projectIds: string[];
  projects: MidFinanceProject[];
}

function formatInr(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val) || 0);
}

function getCampaignStatusBadge(status: MetaCampaignStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'Paused':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'Completed':
      return 'bg-[#00E5F0]/15 text-[#00E5F0] border-[#00E5F0]/30';
    case 'Draft':
    default:
      return 'bg-slate-500/20 text-[#BDBDBD] border-[#252525]';
  }
}

function getManagementStatusBadge(status: MetaManagementStatus): string {
  return status === 'Active'
    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
    : 'bg-rose-500/15 text-rose-400 border-rose-500/30';
}

function createEmptyFormState(): UpsertMetaAdInput {
  return {
    project_id: '',
    company_name: '',
    project_name: '',
    contact_person: '',
    contact_mobile: '',
    contact_email: '',
    meta_business_name: '',
    business_manager_id: '',
    meta_ad_account_name: '',
    meta_ad_account_id: '',
    facebook_page_name: '',
    facebook_page_url: '',
    instagram_account_name: '',
    instagram_profile_url: '',
    campaign_name: '',
    campaign_objective: '',
    campaign_type: '',
    target_audience: '',
    target_location: '',
    daily_budget: 0,
    monthly_budget: 0,
    campaign_start_date: '',
    campaign_end_date: '',
    campaign_status: 'Draft',
    assigned_person: '',
    service_start_date: '',
    service_end_date: '',
    management_status: 'Active',
    notes: '',
  };
}

function DetailRow({ label, value, href }: { label: string; value?: string | null; href?: string }) {
  return (
    <div className="rounded-lg bg-black border border-[#252525] p-2.5">
      <div className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">{label}</div>
      {href && value ? (
        <a
          href={normalizeExternalUrl(href)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-[#00E5F0] hover:underline break-all"
        >
          <span>{value}</span>
          <ExternalLink className="h-3 w-3 shrink-0" />
        </a>
      ) : (
        <div className="mt-0.5 text-xs font-medium text-white break-words">
          {value && value.trim() ? value : '—'}
        </div>
      )}
    </div>
  );
}

/**
 * MID DATA -> Meta (formerly Trash):
 * Company-wise Meta Ads Management dashboard, form, filters, search, and detail view.
 */
export function MidDataMetaAdsSection({ taskId, resetSignal }: MidDataMetaAdsSectionProps) {
  const { isAdmin } = useAdmin();
  const queryClient = useQueryClient();

  const [selectedCompanyKey, setSelectedCompanyKey] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<'ALL' | MetaCampaignStatus>('ALL');
  const [managementStatusFilter, setManagementStatusFilter] = useState<'ALL' | MetaManagementStatus>(
    'ALL'
  );

  const [viewingRecord, setViewingRecord] = useState<MidDataMetaAdRecord | null>(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MidDataMetaAdRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<MidDataMetaAdRecord | null>(null);

  // Form state & string budget inputs for smooth decimal editing
  const [formState, setFormState] = useState<UpsertMetaAdInput>(createEmptyFormState);
  const [selectedFormCompanyKey, setSelectedFormCompanyKey] = useState<string>('');
  const [dailyBudgetInput, setDailyBudgetInput] = useState('');
  const [monthlyBudgetInput, setMonthlyBudgetInput] = useState('');
  const [formErrors, setFormErrors] = useState<MetaAdValidationErrors>({});
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

  const saveLockRef = useRef(false);
  const prevResetSignalRef = useRef(resetSignal ?? 0);

  // Reset detail/modal state when user re-clicks Meta in navigation
  useEffect(() => {
    const sig = resetSignal ?? 0;
    if (sig > 0 && sig !== prevResetSignalRef.current) {
      prevResetSignalRef.current = sig;
      setViewingRecord(null);
      setFormModalOpen(false);
      setEditingRecord(null);
      setDeletingRecord(null);
    } else {
      prevResetSignalRef.current = sig;
    }
  }, [resetSignal]);

  // Load existing MID DATA companies/projects
  const { data: existingProjects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ['midFinanceProjects', taskId, ''],
    queryFn: () => getMidFinanceProjects(taskId, ''),
    staleTime: 1000 * 30,
  });

  // Load Meta Ads records from Supabase
  const {
    data: metaAdsResult = { records: [], tableMissing: false },
    isLoading: loadingMetaAds,
    isError: isMetaError,
    error: metaError,
  } = useQuery({
    queryKey: ['midDataMetaAds'],
    queryFn: () => getMetaAdsRecords(),
    staleTime: 1000 * 15,
  });

  // Build company options backed strictly by existing MID DATA project IDs
  const companyGroups = useMemo<CompanyGroupOption[]>(() => {
    const byName = new Map<string, CompanyGroupOption>();
    for (const proj of existingProjects) {
      const cleanName = (proj.company_name || proj.project_name || '').trim();
      if (!cleanName) continue;
      const norm = cleanName.toLowerCase();
      const existingGroup = byName.get(norm);
      if (existingGroup) {
        existingGroup.projectIds.push(proj.id);
        existingGroup.projects.push(proj);
      } else {
        byName.set(norm, {
          key: norm,
          companyName: cleanName,
          projectIds: [proj.id],
          projects: [proj],
        });
      }
    }
    return Array.from(byName.values()).sort((a, b) =>
      a.companyName.localeCompare(b.companyName)
    );
  }, [existingProjects]);

  const activeCompanyGroup = useMemo(
    () => companyGroups.find((g) => g.key === selectedCompanyKey) || null,
    [companyGroups, selectedCompanyKey]
  );

  // Filter records strictly using company project IDs, status filters, and search query
  const filteredRecords = useMemo(() => {
    const allowedProjectIds = activeCompanyGroup
      ? new Set(activeCompanyGroup.projectIds)
      : null;

    const q = searchQuery.trim().toLowerCase();

    return metaAdsResult.records.filter((rec) => {
      if (allowedProjectIds && !allowedProjectIds.has(rec.project_id)) {
        return false;
      }
      if (campaignStatusFilter !== 'ALL' && rec.campaign_status !== campaignStatusFilter) {
        return false;
      }
      if (managementStatusFilter !== 'ALL' && rec.management_status !== managementStatusFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          rec.company_name,
          rec.project_name,
          rec.campaign_name,
          rec.meta_ad_account_id,
          rec.meta_ad_account_name,
          rec.meta_business_name,
          rec.campaign_objective,
          rec.assigned_person,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    metaAdsResult.records,
    activeCompanyGroup,
    campaignStatusFilter,
    managementStatusFilter,
    searchQuery,
  ]);

  // Company-scoped summary KPIs (respects top selected company)
  const companyBaseRecords = useMemo(() => {
    if (!activeCompanyGroup) return metaAdsResult.records;
    const allowedIds = new Set(activeCompanyGroup.projectIds);
    return metaAdsResult.records.filter((r) => allowedIds.has(r.project_id));
  }, [metaAdsResult.records, activeCompanyGroup]);

  const summaryStats = useMemo(() => {
    const total = companyBaseRecords.length;
    const activeCampaigns = companyBaseRecords.filter(
      (r) => r.campaign_status === 'Active'
    ).length;
    const activeManagement = companyBaseRecords.filter(
      (r) => r.management_status === 'Active'
    ).length;
    const totalMonthlyBudget = companyBaseRecords.reduce(
      (sum, r) => sum + (Number(r.monthly_budget) || 0),
      0
    );
    return { total, activeCampaigns, activeManagement, totalMonthlyBudget };
  }, [companyBaseRecords]);

  // Form Company -> Projects cascading dropdown
  const selectedFormCompanyGroup = useMemo(
    () => companyGroups.find((g) => g.key === selectedFormCompanyKey) || null,
    [companyGroups, selectedFormCompanyKey]
  );

  const handleSelectFormCompany = (companyKey: string) => {
    setSelectedFormCompanyKey(companyKey);
    const group = companyGroups.find((g) => g.key === companyKey);
    if (!group || group.projects.length === 0) {
      setFormState((prev) => ({
        ...prev,
        project_id: '',
        company_name: '',
        project_name: '',
      }));
      return;
    }

    const defaultProject = group.projects[0];
    setFormState((prev) => ({
      ...prev,
      project_id: defaultProject.id,
      company_name: group.companyName,
      project_name: '',
      contact_mobile:
        prev.contact_mobile?.trim() || !defaultProject.mobile_number
          ? prev.contact_mobile
          : defaultProject.mobile_number,
    }));
    setFormErrors((prev) => ({ ...prev, project_id: undefined }));
    setDuplicateError(null);
  };

  const handleSelectFormProject = (projectId: string) => {
    if (!selectedFormCompanyGroup) return;
    if (!projectId) {
      const defaultProj = selectedFormCompanyGroup.projects[0];
      setFormState((prev) => ({
        ...prev,
        project_id: defaultProj?.id || '',
        project_name: '',
      }));
      setDuplicateError(null);
      return;
    }
    const matched = selectedFormCompanyGroup.projects.find((p) => p.id === projectId);
    if (matched) {
      setFormState((prev) => ({
        ...prev,
        project_id: matched.id,
        company_name: matched.company_name || selectedFormCompanyGroup.companyName,
        project_name: matched.project_name,
        contact_mobile:
          prev.contact_mobile?.trim() || !matched.mobile_number
            ? prev.contact_mobile
            : matched.mobile_number,
      }));
      setDuplicateError(null);
    }
  };

  const openAddModal = () => {
    setEditingRecord(null);
    const empty = createEmptyFormState();

    // If a company filter is selected at the top, pre-select it conveniently
    if (activeCompanyGroup && activeCompanyGroup.projects.length > 0) {
      const defaultProj = activeCompanyGroup.projects[0];
      setSelectedFormCompanyKey(activeCompanyGroup.key);
      empty.project_id = defaultProj.id;
      empty.company_name = activeCompanyGroup.companyName;
      empty.contact_mobile = defaultProj.mobile_number || '';
    } else {
      setSelectedFormCompanyKey('');
    }

    setFormState(empty);
    setDailyBudgetInput('');
    setMonthlyBudgetInput('');
    setFormErrors({});
    setDuplicateError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (rec: MidDataMetaAdRecord) => {
    setEditingRecord(rec);
    const matchedGroup =
      companyGroups.find((g) => g.projectIds.includes(rec.project_id)) ||
      companyGroups.find((g) => g.companyName.toLowerCase() === rec.company_name.toLowerCase());
    setSelectedFormCompanyKey(matchedGroup?.key || '');

    setFormState({
      task_id: rec.task_id || taskId,
      project_id: rec.project_id,
      company_name: rec.company_name,
      project_name: rec.project_name,
      contact_person: rec.contact_person,
      contact_mobile: rec.contact_mobile,
      contact_email: rec.contact_email,
      meta_business_name: rec.meta_business_name,
      business_manager_id: rec.business_manager_id,
      meta_ad_account_name: rec.meta_ad_account_name,
      meta_ad_account_id: rec.meta_ad_account_id,
      facebook_page_name: rec.facebook_page_name,
      facebook_page_url: rec.facebook_page_url,
      instagram_account_name: rec.instagram_account_name,
      instagram_profile_url: rec.instagram_profile_url,
      campaign_name: rec.campaign_name,
      campaign_objective: rec.campaign_objective,
      campaign_type: rec.campaign_type,
      target_audience: rec.target_audience,
      target_location: rec.target_location,
      daily_budget: rec.daily_budget,
      monthly_budget: rec.monthly_budget,
      campaign_start_date: rec.campaign_start_date || '',
      campaign_end_date: rec.campaign_end_date || '',
      campaign_status: rec.campaign_status,
      assigned_person: rec.assigned_person,
      service_start_date: rec.service_start_date || '',
      service_end_date: rec.service_end_date || '',
      management_status: rec.management_status,
      notes: rec.notes,
    });
    setDailyBudgetInput(rec.daily_budget ? String(rec.daily_budget) : '');
    setMonthlyBudgetInput(rec.monthly_budget ? String(rec.monthly_budget) : '');
    setFormErrors({});
    setDuplicateError(null);
    setFormModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: UpsertMetaAdInput) => {
      if (editingRecord) {
        return updateMetaAdRecord(editingRecord.id, payload);
      }
      return createMetaAdRecord({ ...payload, task_id: taskId });
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaAds'] });
      if (viewingRecord && viewingRecord.id === saved.id) {
        setViewingRecord(saved);
      }
      toast.success(
        editingRecord
          ? `Meta Ads record "${saved.campaign_name}" updated`
          : `Meta Ads record "${saved.campaign_name}" saved`
      );
      setFormModalOpen(false);
      setEditingRecord(null);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Failed to save Meta Ads record';
      if (msg.toLowerCase().includes('duplicate')) {
        setDuplicateError(msg);
      }
      toast.error(msg);
    },
    onSettled: () => {
      saveLockRef.current = false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMetaAdRecord(id),
    onSuccess: (_, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaAds'] });
      if (viewingRecord?.id === deletedId) {
        setViewingRecord(null);
      }
      setDeletingRecord(null);
      toast.success('Meta Ads record deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete Meta Ads record');
    },
  });

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLockRef.current || saveMutation.isPending) return;

    const payload: UpsertMetaAdInput = {
      ...formState,
      task_id: taskId,
      daily_budget: dailyBudgetInput.trim() ? Number(dailyBudgetInput) : 0,
      monthly_budget: monthlyBudgetInput.trim() ? Number(monthlyBudgetInput) : 0,
    };

    const errors = validateMetaAdInput(payload);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      toast.error('Please fix the highlighted fields before saving.');
      return;
    }

    const dup = findDuplicateMetaAdRecord(
      metaAdsResult.records,
      payload.project_id,
      payload.campaign_name,
      payload.meta_ad_account_id || '',
      editingRecord?.id
    );
    if (dup) {
      const msg =
        'Duplicate campaign: This company already has a Meta Ads record with the same Campaign Name and Ad Account ID.';
      setDuplicateError(msg);
      toast.error(msg);
      return;
    }

    setFormErrors({});
    setDuplicateError(null);
    saveLockRef.current = true;
    saveMutation.mutate(payload);
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Top Header, Company Selector & Primary Action */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 w-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] shrink-0">
            <Megaphone className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-white">Meta</h1>
            <p className="text-[11px] text-[#BDBDBD] truncate">
              Company-wise Meta Ads Management
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Top Company Selection Dropdown */}
          <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5 flex-1 sm:flex-none min-w-[200px]">
            <Building2 className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
            <select
              aria-label="Select Company"
              value={selectedCompanyKey}
              onChange={(e) => setSelectedCompanyKey(e.target.value)}
              disabled={loadingProjects}
              className="w-full bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-[#0D0D0D] text-white">
                All Companies ({companyGroups.length})
              </option>
              {companyGroups.map((group) => (
                <option key={group.key} value={group.key} className="bg-[#0D0D0D] text-white">
                  {group.companyName}
                </option>
              ))}
            </select>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Meta Ads</span>
            </button>
          )}
        </div>
      </div>

      {/* Missing Migration Warning */}
      {metaAdsResult.tableMissing && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-300">
              Database Setup Required for Meta Ads Management
            </p>
            <p className="text-[11px] text-amber-200/90">
              Run <code className="text-amber-100">supabase/migrations/058_mid_data_meta_ads.sql</code> in Supabase SQL Editor to store and manage Meta Ads records.
            </p>
          </div>
        </div>
      )}

      {isMetaError && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
          {metaError instanceof Error ? metaError.message : 'Failed to load Meta Ads data.'}
        </div>
      )}

      {/* Company-Scoped KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            {activeCompanyGroup ? `${activeCompanyGroup.companyName} Campaigns` : 'Total Campaigns'}
          </span>
          <p className="mt-1 text-base font-semibold text-white">{summaryStats.total}</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Active Campaigns
          </span>
          <p className="mt-1 text-base font-semibold text-emerald-400">
            {summaryStats.activeCampaigns}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Active Management
          </span>
          <p className="mt-1 text-base font-semibold text-[#00E5F0]">
            {summaryStats.activeManagement}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            Total Monthly Budget
          </span>
          <p className="mt-1 text-base font-semibold text-[#00E5F0]">
            {formatInr(summaryStats.totalMonthlyBudget)}
          </p>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 w-full">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search campaign, company, ID..."
            className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
          />
        </div>

        {/* Company Filter (synchronized with top selector) */}
        <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5">
          <Building2 className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <select
            aria-label="Filter by Company"
            value={selectedCompanyKey}
            onChange={(e) => setSelectedCompanyKey(e.target.value)}
            className="w-full bg-transparent text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-[#0D0D0D]">
              Company Filter: All
            </option>
            {companyGroups.map((group) => (
              <option key={group.key} value={group.key} className="bg-[#0D0D0D]">
                {group.companyName}
              </option>
            ))}
          </select>
        </div>

        {/* Campaign Status Filter */}
        <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5">
          <Filter className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <select
            aria-label="Filter by Campaign Status"
            value={campaignStatusFilter}
            onChange={(e) =>
              setCampaignStatusFilter(e.target.value as 'ALL' | MetaCampaignStatus)
            }
            className="w-full bg-transparent text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-[#0D0D0D]">
              Campaign Status: All
            </option>
            {META_CAMPAIGN_STATUSES.map((st) => (
              <option key={st} value={st} className="bg-[#0D0D0D]">
                {st}
              </option>
            ))}
          </select>
        </div>

        {/* Management Status Filter */}
        <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5">
          <UserCheck className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <select
            aria-label="Filter by Management Status"
            value={managementStatusFilter}
            onChange={(e) =>
              setManagementStatusFilter(e.target.value as 'ALL' | MetaManagementStatus)
            }
            className="w-full bg-transparent text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-[#0D0D0D]">
              Management Status: All
            </option>
            {META_MANAGEMENT_STATUSES.map((st) => (
              <option key={st} value={st} className="bg-[#0D0D0D]">
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Meta Ads Records Table / Cards */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] w-full overflow-hidden">
        {loadingMetaAds || loadingProjects ? (
          <div className="flex h-44 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-8 text-center flex flex-col items-center justify-center space-y-2.5 min-h-[200px]">
            <Megaphone className="h-8 w-8 text-[#00E5F0]" />
            <h3 className="text-sm font-semibold text-white">
              {metaAdsResult.records.length === 0
                ? 'No Meta Ads records yet'
                : 'No matching Meta Ads records found'}
            </h3>
            <p className="text-xs text-[#BDBDBD] max-w-md">
              {activeCompanyGroup
                ? `Maintain separate Meta business, ad account, budget, and campaign details for ${activeCompanyGroup.companyName}.`
                : 'Add Meta Ads management details linked to existing MID DATA companies.'}
            </p>
            {isAdmin && companyGroups.length > 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-1 flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Meta Ads</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Full-Width Table */}
            <div className="hidden md:block w-full overflow-x-auto">
              <table className="w-full min-w-[1020px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-black text-[#BDBDBD] uppercase tracking-wider font-semibold text-[11px] border-b border-[#252525]">
                    <th className="py-2.5 px-3">Company Name</th>
                    <th className="py-2.5 px-3">Campaign Name</th>
                    <th className="py-2.5 px-3">Ad Account ID</th>
                    <th className="py-2.5 px-3">Campaign Objective</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Daily Budget</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Monthly Budget</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Campaign Status</th>
                    <th className="py-2.5 px-3">Assigned Person</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Management Status</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252525] text-white">
                  {filteredRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-black/60 transition-colors align-middle">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-white">{rec.company_name}</div>
                        {rec.project_name && (
                          <div className="text-[10px] text-[#BDBDBD]">{rec.project_name}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-white">{rec.campaign_name}</div>
                        {rec.campaign_type && (
                          <div className="text-[10px] text-[#BDBDBD]">{rec.campaign_type}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#BDBDBD]">
                        {rec.meta_ad_account_id || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD]">
                        {rec.campaign_objective || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-white whitespace-nowrap">
                        {formatInr(rec.daily_budget)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#00E5F0] whitespace-nowrap">
                        {formatInr(rec.monthly_budget)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border',
                            getCampaignStatusBadge(rec.campaign_status)
                          )}
                        >
                          {rec.campaign_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD]">
                        {rec.assigned_person || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border',
                            getManagementStatusBadge(rec.management_status)
                          )}
                        >
                          {rec.management_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                            title="View details"
                            aria-label="View details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(rec)}
                                className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                                title="Edit Meta Ads record"
                                aria-label="Edit Meta Ads record"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingRecord(rec)}
                                className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 transition-colors cursor-pointer"
                                title="Delete Meta Ads record"
                                aria-label="Delete Meta Ads record"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-[#252525]">
              {filteredRecords.map((rec) => (
                <div key={rec.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-[#00E5F0] truncate">
                        {rec.company_name}
                        {rec.project_name ? ` · ${rec.project_name}` : ''}
                      </div>
                      <h4 className="text-sm font-semibold text-white truncate">
                        {rec.campaign_name}
                      </h4>
                    </div>
                    <span
                      className={cn(
                        'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border shrink-0',
                        getCampaignStatusBadge(rec.campaign_status)
                      )}
                    >
                      {rec.campaign_status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#BDBDBD]">
                    <div>
                      <span className="text-[#888]">Ad Account ID: </span>
                      <span className="font-mono text-white">{rec.meta_ad_account_id || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[#888]">Objective: </span>
                      <span className="text-white">{rec.campaign_objective || '—'}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <IndianRupee className="h-3 w-3 text-[#00E5F0]" />
                      <span>Daily: {formatInr(rec.daily_budget)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <IndianRupee className="h-3 w-3 text-[#00E5F0]" />
                      <strong className="text-[#00E5F0]">Monthly: {formatInr(rec.monthly_budget)}</strong>
                    </div>
                    <div>
                      <span className="text-[#888]">Assigned: </span>
                      <span className="text-white">{rec.assigned_person || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[#888]">Management: </span>
                      <span
                        className={cn(
                          'font-semibold',
                          rec.management_status === 'Active' ? 'text-emerald-400' : 'text-rose-400'
                        )}
                      >
                        {rec.management_status}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#252525]">
                    <button
                      type="button"
                      onClick={() => setViewingRecord(rec)}
                      className="flex items-center gap-1 rounded-lg bg-black border border-[#252525] px-2.5 py-1 text-[11px] font-medium text-[#00E5F0] cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />
                      <span>View</span>
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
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
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Detailed View Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-[#252525] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-white">
                    {viewingRecord.campaign_name}
                  </h3>
                  <span
                    className={cn(
                      'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase border',
                      getCampaignStatusBadge(viewingRecord.campaign_status)
                    )}
                  >
                    {viewingRecord.campaign_status}
                  </span>
                  <span
                    className={cn(
                      'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase border',
                      getManagementStatusBadge(viewingRecord.management_status)
                    )}
                  >
                    Mgmt: {viewingRecord.management_status}
                  </span>
                </div>
                <p className="text-xs text-[#00E5F0] mt-0.5">
                  {viewingRecord.company_name}
                  {viewingRecord.project_name ? ` — ${viewingRecord.project_name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="rounded-lg p-1.5 text-[#BDBDBD] hover:text-white hover:bg-black cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0] mb-2">
                  Company Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  <DetailRow label="Company Name" value={viewingRecord.company_name} />
                  <DetailRow label="Project Name" value={viewingRecord.project_name} />
                  <DetailRow label="Contact Person" value={viewingRecord.contact_person} />
                  <DetailRow label="Contact Mobile" value={viewingRecord.contact_mobile} />
                  <DetailRow label="Contact Email" value={viewingRecord.contact_email} />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0] mb-2">
                  Meta Business Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  <DetailRow label="Meta Business Name" value={viewingRecord.meta_business_name} />
                  <DetailRow label="Business Manager ID" value={viewingRecord.business_manager_id} />
                  <DetailRow label="Meta Ad Account Name" value={viewingRecord.meta_ad_account_name} />
                  <DetailRow label="Meta Ad Account ID" value={viewingRecord.meta_ad_account_id} />
                  <DetailRow label="Facebook Page Name" value={viewingRecord.facebook_page_name} />
                  <DetailRow
                    label="Facebook Page URL"
                    value={viewingRecord.facebook_page_url}
                    href={viewingRecord.facebook_page_url}
                  />
                  <DetailRow
                    label="Instagram Account Name"
                    value={viewingRecord.instagram_account_name}
                  />
                  <DetailRow
                    label="Instagram Profile URL"
                    value={viewingRecord.instagram_profile_url}
                    href={viewingRecord.instagram_profile_url}
                  />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0] mb-2">
                  Advertising Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  <DetailRow label="Campaign Name" value={viewingRecord.campaign_name} />
                  <DetailRow label="Campaign Objective" value={viewingRecord.campaign_objective} />
                  <DetailRow label="Campaign Type" value={viewingRecord.campaign_type} />
                  <DetailRow label="Daily Budget" value={formatInr(viewingRecord.daily_budget)} />
                  <DetailRow label="Monthly Budget" value={formatInr(viewingRecord.monthly_budget)} />
                  <DetailRow label="Campaign Status" value={viewingRecord.campaign_status} />
                  <DetailRow label="Target Audience" value={viewingRecord.target_audience} />
                  <DetailRow label="Target Location" value={viewingRecord.target_location} />
                  <DetailRow
                    label="Campaign Dates"
                    value={
                      viewingRecord.campaign_start_date || viewingRecord.campaign_end_date
                        ? `${viewingRecord.campaign_start_date || '—'} to ${viewingRecord.campaign_end_date || '—'}`
                        : '—'
                    }
                  />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0] mb-2">
                  Management Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  <DetailRow label="Assigned Person" value={viewingRecord.assigned_person} />
                  <DetailRow label="Management Status" value={viewingRecord.management_status} />
                  <DetailRow
                    label="Service Dates"
                    value={
                      viewingRecord.service_start_date || viewingRecord.service_end_date
                        ? `${viewingRecord.service_start_date || '—'} to ${viewingRecord.service_end_date || '—'}`
                        : '—'
                    }
                  />
                  <div className="sm:col-span-2 md:col-span-3">
                    <DetailRow label="Notes" value={viewingRecord.notes} />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#252525]">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingRecord;
                    setViewingRecord(null);
                    openEditModal(target);
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Record</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="rounded-lg bg-black border border-[#252525] px-3.5 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Meta Ads Form Modal */}
      {formModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
          <div className="w-full max-w-4xl rounded-2xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  {editingRecord ? 'Edit Meta Ads Record' : 'Add Meta Ads'}
                </h3>
                <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                  Maintain company-wise Meta Business, Ad Account IDs, Campaign details, and Management notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="rounded-lg p-1.5 text-[#BDBDBD] hover:text-white hover:bg-black cursor-pointer"
                aria-label="Close form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {duplicateError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{duplicateError}</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-5 text-xs">
              {/* SECTION 1: COMPANY INFORMATION */}
              <div className="space-y-3 rounded-xl bg-black/50 border border-[#252525] p-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                  Company Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Company Name *
                    </label>
                    <select
                      value={selectedFormCompanyKey}
                      onChange={(e) => handleSelectFormCompany(e.target.value)}
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                    >
                      <option value="">Select Existing Company...</option>
                      {companyGroups.map((g) => (
                        <option key={g.key} value={g.key}>
                          {g.companyName}
                        </option>
                      ))}
                    </select>
                    {formErrors.project_id && (
                      <p className="mt-1 text-[11px] text-red-400">{formErrors.project_id}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Project Name (Optional)
                    </label>
                    <select
                      value={formState.project_name ? formState.project_id : ''}
                      onChange={(e) => handleSelectFormProject(e.target.value)}
                      disabled={!selectedFormCompanyGroup}
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer disabled:opacity-50"
                    >
                      <option value="">Company Default / Optional</option>
                      {selectedFormCompanyGroup?.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.project_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Contact Person
                    </label>
                    <input
                      type="text"
                      value={formState.contact_person || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, contact_person: e.target.value }))
                      }
                      placeholder="Contact person name"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Contact Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={formState.contact_mobile || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({ ...prev, contact_mobile: e.target.value }));
                        if (formErrors.contact_mobile) {
                          setFormErrors((prev) => ({ ...prev, contact_mobile: undefined }));
                        }
                      }}
                      placeholder="10-digit mobile number"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.contact_mobile && (
                      <p className="mt-1 text-[11px] text-red-400">{formErrors.contact_mobile}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Contact Email
                    </label>
                    <input
                      type="email"
                      value={formState.contact_email || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({ ...prev, contact_email: e.target.value }));
                        if (formErrors.contact_email) {
                          setFormErrors((prev) => ({ ...prev, contact_email: undefined }));
                        }
                      }}
                      placeholder="contact@company.com"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.contact_email && (
                      <p className="mt-1 text-[11px] text-red-400">{formErrors.contact_email}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 2: META BUSINESS INFORMATION */}
              <div className="space-y-3 rounded-xl bg-black/50 border border-[#252525] p-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                  Meta Business Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Meta Business Name
                    </label>
                    <input
                      type="text"
                      value={formState.meta_business_name || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, meta_business_name: e.target.value }))
                      }
                      placeholder="Business portfolio name"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Business Manager ID
                    </label>
                    <input
                      type="text"
                      value={formState.business_manager_id || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, business_manager_id: e.target.value }))
                      }
                      placeholder="e.g. 102938475610"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Meta Ad Account Name
                    </label>
                    <input
                      type="text"
                      value={formState.meta_ad_account_name || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, meta_ad_account_name: e.target.value }))
                      }
                      placeholder="Ad account name"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Meta Ad Account ID
                    </label>
                    <input
                      type="text"
                      value={formState.meta_ad_account_id || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({ ...prev, meta_ad_account_id: e.target.value }));
                        setDuplicateError(null);
                      }}
                      placeholder="e.g. act_123456789"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Facebook Page Name
                    </label>
                    <input
                      type="text"
                      value={formState.facebook_page_name || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, facebook_page_name: e.target.value }))
                      }
                      placeholder="Facebook Page"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Facebook Page URL
                    </label>
                    <input
                      type="text"
                      value={formState.facebook_page_url || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({ ...prev, facebook_page_url: e.target.value }));
                        if (formErrors.facebook_page_url) {
                          setFormErrors((prev) => ({ ...prev, facebook_page_url: undefined }));
                        }
                      }}
                      placeholder="https://facebook.com/..."
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.facebook_page_url && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {formErrors.facebook_page_url}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Instagram Account Name
                    </label>
                    <input
                      type="text"
                      value={formState.instagram_account_name || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          instagram_account_name: e.target.value,
                        }))
                      }
                      placeholder="@brandhandle"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Instagram Profile URL
                    </label>
                    <input
                      type="text"
                      value={formState.instagram_profile_url || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({
                          ...prev,
                          instagram_profile_url: e.target.value,
                        }));
                        if (formErrors.instagram_profile_url) {
                          setFormErrors((prev) => ({
                            ...prev,
                            instagram_profile_url: undefined,
                          }));
                        }
                      }}
                      placeholder="https://instagram.com/..."
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.instagram_profile_url && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {formErrors.instagram_profile_url}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 3: ADVERTISING INFORMATION */}
              <div className="space-y-3 rounded-xl bg-black/50 border border-[#252525] p-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                  Advertising Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Campaign Name *
                    </label>
                    <input
                      type="text"
                      value={formState.campaign_name}
                      onChange={(e) => {
                        setFormState((prev) => ({ ...prev, campaign_name: e.target.value }));
                        if (formErrors.campaign_name) {
                          setFormErrors((prev) => ({ ...prev, campaign_name: undefined }));
                        }
                        setDuplicateError(null);
                      }}
                      placeholder="e.g. Q1 Lead Generation"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.campaign_name && (
                      <p className="mt-1 text-[11px] text-red-400">{formErrors.campaign_name}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Campaign Objective
                    </label>
                    <select
                      value={formState.campaign_objective || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, campaign_objective: e.target.value }))
                      }
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                    >
                      <option value="">Select Objective...</option>
                      {META_CAMPAIGN_OBJECTIVES.map((obj) => (
                        <option key={obj} value={obj}>
                          {obj}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Campaign Type
                    </label>
                    <select
                      value={formState.campaign_type || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, campaign_type: e.target.value }))
                      }
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                    >
                      <option value="">Select Type...</option>
                      {META_CAMPAIGN_TYPES.map((tp) => (
                        <option key={tp} value={tp}>
                          {tp}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Target Audience
                    </label>
                    <input
                      type="text"
                      value={formState.target_audience || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, target_audience: e.target.value }))
                      }
                      placeholder="e.g. Business Owners 25-50"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Target Location
                    </label>
                    <input
                      type="text"
                      value={formState.target_location || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, target_location: e.target.value }))
                      }
                      placeholder="e.g. Coimbatore, Tamil Nadu"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Campaign Status
                    </label>
                    <select
                      value={formState.campaign_status || 'Draft'}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          campaign_status: e.target.value as MetaCampaignStatus,
                        }))
                      }
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                    >
                      {META_CAMPAIGN_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Daily Budget (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={dailyBudgetInput}
                      onChange={(e) => setDailyBudgetInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.daily_budget && (
                      <p className="mt-1 text-[11px] text-red-400">{formErrors.daily_budget}</p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Monthly Budget (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={monthlyBudgetInput}
                      onChange={(e) => setMonthlyBudgetInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.monthly_budget && (
                      <p className="mt-1 text-[11px] text-red-400">{formErrors.monthly_budget}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[#BDBDBD] font-medium">
                        <Calendar className="h-3 w-3" />
                        <span>Start Date</span>
                      </label>
                      <input
                        type="date"
                        value={formState.campaign_start_date || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            campaign_start_date: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg bg-black border border-[#252525] px-2 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[#BDBDBD] font-medium">
                        <Calendar className="h-3 w-3" />
                        <span>End Date</span>
                      </label>
                      <input
                        type="date"
                        value={formState.campaign_end_date || ''}
                        onChange={(e) => {
                          setFormState((prev) => ({
                            ...prev,
                            campaign_end_date: e.target.value,
                          }));
                          if (formErrors.campaign_end_date) {
                            setFormErrors((prev) => ({ ...prev, campaign_end_date: undefined }));
                          }
                        }}
                        className="w-full rounded-lg bg-black border border-[#252525] px-2 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                    {formErrors.campaign_end_date && (
                      <p className="col-span-2 text-[11px] text-red-400">
                        {formErrors.campaign_end_date}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 4: MANAGEMENT INFORMATION */}
              <div className="space-y-3 rounded-xl bg-black/50 border border-[#252525] p-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                  Management Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Assigned Person
                    </label>
                    <input
                      type="text"
                      value={formState.assigned_person || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, assigned_person: e.target.value }))
                      }
                      placeholder="Manager name"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Service Start Date
                    </label>
                    <input
                      type="date"
                      value={formState.service_start_date || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, service_start_date: e.target.value }))
                      }
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Service End Date
                    </label>
                    <input
                      type="date"
                      value={formState.service_end_date || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({ ...prev, service_end_date: e.target.value }));
                        if (formErrors.service_end_date) {
                          setFormErrors((prev) => ({ ...prev, service_end_date: undefined }));
                        }
                      }}
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                    />
                    {formErrors.service_end_date && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {formErrors.service_end_date}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[#BDBDBD] font-medium">
                      Management Status
                    </label>
                    <select
                      value={formState.management_status || 'Active'}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          management_status: e.target.value as MetaManagementStatus,
                        }))
                      }
                      className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                    >
                      {META_MANAGEMENT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="mb-1 block text-[#BDBDBD] font-medium">Notes</label>
                    <textarea
                      rows={3}
                      value={formState.notes || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="Campaign management notes, deliverables, reporting cadence, or special instructions"
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#666] focus:border-[#00E5F0] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Form Footer Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  disabled={saveMutation.isPending}
                  className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editingRecord ? 'Save Changes' : 'Save Meta Ads'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingRecord)}
        title="Delete Meta Ads Record"
        description={`Are you sure you want to permanently delete campaign "${deletingRecord?.campaign_name || ''}" for ${deletingRecord?.company_name || ''}?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteMutation.isPending}
        onClose={() => setDeletingRecord(null)}
        onConfirm={() => {
          if (deletingRecord) {
            deleteMutation.mutate(deletingRecord.id);
          }
        }}
      />
    </div>
  );
}
