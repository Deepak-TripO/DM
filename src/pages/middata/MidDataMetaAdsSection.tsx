import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MID_META_OBJECTIVES,
  getMidDataMetaFolders,
  createMidDataMetaFolder,
  updateMidDataMetaFolder,
  deleteMidDataMetaFolder,
  getAllMidDataMetaEntries,
  getMidDataMetaEntries,
  createMidDataMetaEntry,
  updateMidDataMetaEntry,
  deleteMidDataMetaEntry,
  calculateMetaFolderServiceTotalPaid,
  calculateMetaFolderActiveBudget,
  refreshMetaMediaUrl,
  normalizeMetaUrl,
  isValidMobileNumber,
  isValidOptionalUrl,
  type MidDataMetaFolderRecord,
  type MidDataMetaEntryRecord,
  type MidMetaObjective,
  type MidMetaEntryStatus,
} from '@/services/midDataMetaFolderService';
import {
  getMidDataInvoices,
  getMidDataInvoiceTemplate,
  getDefaultInvoiceTemplate,
  type MidDataInvoiceRecord,
} from '@/services/midDataInvoiceService';
import { InvoiceDocument, exportInvoiceToPdf, printInvoiceSheet } from './InvoiceDocument';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatDate } from '@/utils';
import {
  Megaphone,
  Plus,
  Search,
  Building2,
  MapPin,
  Phone,
  Pencil,
  Trash2,
  Loader2,
  AlertTriangle,
  X,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Upload,
  Image as ImageIcon,
  Calendar,
  Eye,
  FolderOpen,
  Filter,
  FileText,
  Printer,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataMetaAdsSectionProps {
  taskId: string;
  resetSignal?: number;
}

function formatInr(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val) || 0);
}

function formatNumber(val: number): string {
  return new Intl.NumberFormat('en-IN').format(Number(val) || 0);
}

function getStatusBadge(status: MidMetaEntryStatus): string {
  return status === 'Active'
    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
    : 'bg-rose-500/15 text-rose-400 border-rose-500/30';
}

function DetailTile({ label, value, href }: { label: string; value?: string | null; href?: string }) {
  return (
    <div className="rounded-lg bg-black border border-[#252525] p-2.5">
      <div className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">{label}</div>
      {href && value ? (
        <a
          href={normalizeMetaUrl(href)}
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

interface OverviewKpiStats {
  totalCampaigns: number;
  activeCampaigns: number;
  activeManagement: number;
  totalMonthlyBudget: number;
}

function computeOverviewStats(
  entries: MidDataMetaEntryRecord[],
  activeManagementCount: number
): OverviewKpiStats {
  const totalCampaigns = entries.length;
  const activeCampaigns = entries.filter((e) => e.campaign_status === 'Active').length;
  const totalMonthlyBudget = entries.reduce((sum, e) => {
    const budget = Number(e.total_budget) > 0 ? Number(e.total_budget) : Number(e.daily_budget) * 30;
    return sum + (Number.isFinite(budget) ? budget : 0);
  }, 0);

  return {
    totalCampaigns,
    activeCampaigns,
    activeManagement: activeManagementCount,
    totalMonthlyBudget,
  };
}

interface FolderOverviewMode {
  serviceTotalPaid: number;
  activeBudget: number;
  invoiceCount: number;
  onOpenInvoices: () => void;
}

/**
 * Reusable Overview KPI + Filter Bar matching the MID DATA Meta dashboard design.
 */
function MetaOverviewSection({
  title,
  subtitle,
  stats,
  totalLabel = 'TOTAL CAMPAIGNS',
  folderMode,
}: {
  title: string;
  subtitle?: string;
  stats: OverviewKpiStats;
  totalLabel?: string;
  folderMode?: FolderOverviewMode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white">
            {title}
          </h3>
          {subtitle && <span className="text-[11px] text-[#BDBDBD]">{subtitle}</span>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            {totalLabel}
          </span>
          <p className="mt-0.5 text-sm sm:text-base font-semibold text-white">
            {stats.totalCampaigns}
          </p>
        </div>

        <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
            ACTIVE CAMPAIGNS
          </span>
          <p className="mt-0.5 text-sm sm:text-base font-semibold text-emerald-400">
            {stats.activeCampaigns}
          </p>
        </div>

        {folderMode ? (
          <>
            <button
              type="button"
              onClick={folderMode.onOpenInvoices}
              className="rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] px-3 py-2 text-left transition-colors cursor-pointer group"
              title="Click to view Meta invoice list"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD] group-hover:text-white">
                  SERVICE TOTAL PAID
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-[#00E5F0]/10 px-1.5 py-0.5 text-[9px] font-semibold text-[#00E5F0] shrink-0">
                  <FileText className="h-2.5 w-2.5" />
                  <span>{folderMode.invoiceCount}</span>
                </span>
              </div>
              <p className="mt-0.5 text-sm sm:text-base font-semibold text-[#00E5F0] tabular-nums">
                {formatInr(folderMode.serviceTotalPaid)}
              </p>
            </button>

            <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
                BUDGET
              </span>
              <p className="mt-0.5 text-sm sm:text-base font-semibold text-[#00E5F0] tabular-nums">
                {formatInr(folderMode.activeBudget)}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
                ACTIVE MANAGEMENT
              </span>
              <p className="mt-0.5 text-sm sm:text-base font-semibold text-[#00E5F0]">
                {stats.activeManagement}
              </p>
            </div>

            <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
                TOTAL MONTHLY BUDGET
              </span>
              <p className="mt-0.5 text-sm sm:text-base font-semibold text-[#00E5F0]">
                {formatInr(stats.totalMonthlyBudget)}
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * Shared hook to auto-refresh an expired Supabase Storage signed URL once on 400/error.
 */
function useRecoverableSignedUrl(initialUrl?: string | null, storagePath?: string | null) {
  const sourceKey = `${initialUrl || ''}::${storagePath || ''}`;
  const [recovery, setRecovery] = useState<{
    key: string;
    url: string | null;
    failed: boolean;
  }>({ key: sourceKey, url: null, failed: false });
  const retriedKeyRef = useRef('');

  const isSameKey = recovery.key === sourceKey;
  const resolvedUrl = isSameKey && recovery.url ? recovery.url : initialUrl || null;
  const loadFailed = isSameKey ? recovery.failed : false;

  const handleMediaError = async () => {
    if (
      retriedKeyRef.current !== sourceKey &&
      storagePath &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      retriedKeyRef.current = sourceKey;
      const freshUrl = await refreshMetaMediaUrl(storagePath);
      if (freshUrl && freshUrl !== resolvedUrl) {
        setRecovery({ key: sourceKey, url: freshUrl, failed: false });
        return;
      }
    }
    setRecovery({ key: sourceKey, url: null, failed: true });
  };

  return { resolvedUrl, loadFailed, handleMediaError };
}

/**
 * Company logo thumbnail with expired-signed-URL auto-recovery and clean fallback icon.
 */
function MetaLogoImage({
  logoUrl,
  logoPath,
  alt,
  className,
  iconClassName,
}: {
  logoUrl?: string | null;
  logoPath?: string | null;
  alt: string;
  className: string;
  iconClassName: string;
}) {
  const { resolvedUrl, loadFailed, handleMediaError } = useRecoverableSignedUrl(logoUrl, logoPath);

  if (!resolvedUrl || loadFailed) {
    return <Building2 className={iconClassName} />;
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      className={className}
      onError={() => void handleMediaError()}
    />
  );
}

/**
 * Campaign card media container with compact height, object-cover sizing, and signed-URL recovery.
 */
function CampaignCardMedia({
  mediaUrl,
  mediaPath,
  mediaType,
  alt,
}: {
  mediaUrl?: string | null;
  mediaPath?: string | null;
  mediaType?: 'image' | 'video' | null;
  alt: string;
}) {
  const { resolvedUrl, loadFailed, handleMediaError } = useRecoverableSignedUrl(mediaUrl, mediaPath);
  const showMedia = Boolean(resolvedUrl) && !loadFailed;

  return (
    <div className="h-28 w-full bg-black border-b border-[#252525] overflow-hidden flex items-center justify-center">
      {showMedia ? (
        mediaType === 'video' ? (
          <video
            src={resolvedUrl || undefined}
            className="h-full w-full object-cover"
            muted
            playsInline
            preload="metadata"
            onError={() => void handleMediaError()}
          />
        ) : (
          <img
            src={resolvedUrl || undefined}
            alt={alt}
            className="h-full w-full object-cover object-center"
            loading="lazy"
            onError={() => void handleMediaError()}
          />
        )
      ) : (
        <div className="flex flex-col items-center justify-center gap-1 text-[#737373] p-2">
          <ImageIcon className="h-5 w-5 text-[#00E5F0]/40" />
          <span className="text-[10px]">No campaign image</span>
        </div>
      )}
    </div>
  );
}

/**
 * Full-width media preview inside the Details modal with expired-signed-URL recovery.
 */
function CampaignDetailMedia({
  mediaUrl,
  mediaPath,
  mediaType,
  alt,
}: {
  mediaUrl?: string | null;
  mediaPath?: string | null;
  mediaType?: 'image' | 'video' | null;
  alt: string;
}) {
  const { resolvedUrl, loadFailed, handleMediaError } = useRecoverableSignedUrl(mediaUrl, mediaPath);
  if (!resolvedUrl || loadFailed) return null;

  return (
    <div className="rounded-xl bg-black border border-[#252525] overflow-hidden max-h-72 flex items-center justify-center">
      {mediaType === 'video' ? (
        <video
          src={resolvedUrl}
          controls
          className="max-h-72 w-full object-contain"
          onError={() => void handleMediaError()}
        />
      ) : (
        <img
          src={resolvedUrl}
          alt={alt}
          className="max-h-72 w-full object-contain"
          onError={() => void handleMediaError()}
        />
      )}
    </div>
  );
}

/**
 * MID DATA -> Meta:
 * Two-step company-specific Meta Ads workflow:
 *   Step 1: Overview + Add Meta Ads -> Company Information + Meta Business Information -> Create compact folder.
 *   Step 2: Open folder -> Folder Overview + Add Entry -> Advertising Information -> Campaign cards with media preview.
 */
export function MidDataMetaAdsSection({ taskId, resetSignal }: MidDataMetaAdsSectionProps) {
  const queryClient = useQueryClient();

  const [openedFolderId, setOpenedFolderId] = useState<string>('');
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MidMetaEntryStatus>('ALL');

  // Step 1: Folder modal state
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<MidDataMetaFolderRecord | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<MidDataMetaFolderRecord | null>(null);

  const [companyName, setCompanyName] = useState('');
  const [metaProject, setMetaProject] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [existingLogoPath, setExistingLogoPath] = useState<string | null>(null);

  const [metaBusinessName, setMetaBusinessName] = useState('');
  const [metaBusinessId, setMetaBusinessId] = useState('');
  const [metaAdAccountName, setMetaAdAccountName] = useState('');
  const [metaAdAccountId, setMetaAdAccountId] = useState('');
  const [metaBusinessPageName, setMetaBusinessPageName] = useState('');
  const [metaBusinessPageUrl, setMetaBusinessPageUrl] = useState('');

  const [folderFormError, setFolderFormError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const folderSaveLockRef = useRef(false);
  const prevResetSignalRef = useRef(resetSignal ?? 0);

  useEffect(() => {
    const sig = resetSignal ?? 0;
    if (sig > 0 && sig !== prevResetSignalRef.current) {
      prevResetSignalRef.current = sig;
      setOpenedFolderId('');
      setFolderModalOpen(false);
      setEditingFolder(null);
      setDeletingFolder(null);
    } else {
      prevResetSignalRef.current = sig;
    }
  }, [resetSignal]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  const {
    data: foldersResult = { folders: [], tableMissing: false },
    isLoading: loadingFolders,
    isError: isFoldersError,
    error: foldersError,
  } = useQuery({
    queryKey: ['midDataMetaFolders', taskId],
    queryFn: () => getMidDataMetaFolders(taskId),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const { data: allEntries = [] } = useQuery({
    queryKey: ['midDataMetaAllEntries', taskId],
    queryFn: () => getAllMidDataMetaEntries(taskId),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const openedFolder = useMemo(
    () => foldersResult.folders.find((f) => f.id === openedFolderId) || null,
    [foldersResult.folders, openedFolderId]
  );

  // Scoped entries for main Overview based on Company Filter & Status Filter
  const overviewScopedEntries = useMemo(() => {
    return allEntries.filter((entry) => {
      if (selectedFolderFilter !== 'ALL' && entry.folder_id !== selectedFolderFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && entry.campaign_status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [allEntries, selectedFolderFilter, statusFilter]);

  const mainOverviewStats = useMemo(() => {
    const folderCount =
      selectedFolderFilter === 'ALL'
        ? foldersResult.folders.length
        : foldersResult.folders.some((f) => f.id === selectedFolderFilter)
          ? 1
          : 0;
    return computeOverviewStats(overviewScopedEntries, folderCount);
  }, [overviewScopedEntries, foldersResult.folders, selectedFolderFilter]);

  // Entry count badge per folder
  const entryCountByFolder = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of allEntries) {
      map.set(entry.folder_id, (map.get(entry.folder_id) || 0) + 1);
    }
    return map;
  }, [allEntries]);

  const filteredFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return foldersResult.folders.filter((f) => {
      if (selectedFolderFilter !== 'ALL' && f.id !== selectedFolderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        f.company_name.toLowerCase().includes(q) ||
        (f.meta_project || '').toLowerCase().includes(q) ||
        f.company_address.toLowerCase().includes(q) ||
        f.mobile_number.toLowerCase().includes(q) ||
        f.meta_business_name.toLowerCase().includes(q) ||
        f.meta_ad_account_id.toLowerCase().includes(q)
      );
    });
  }, [foldersResult.folders, selectedFolderFilter, searchQuery]);

  const resetFolderForm = () => {
    setCompanyName('');
    setMetaProject('');
    setCompanyAddress('');
    setMobileNumber('');
    setLogoFile(null);
    setLogoPreviewUrl(null);
    setExistingLogoPath(null);
    setMetaBusinessName('');
    setMetaBusinessId('');
    setMetaAdAccountName('');
    setMetaAdAccountId('');
    setMetaBusinessPageName('');
    setMetaBusinessPageUrl('');
    setFolderFormError(null);
    folderSaveLockRef.current = false;
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const openCreateFolderModal = () => {
    setEditingFolder(null);
    resetFolderForm();
    setFolderModalOpen(true);
  };

  const openEditFolderModal = (folder: MidDataMetaFolderRecord) => {
    setEditingFolder(folder);
    setCompanyName(folder.company_name);
    setMetaProject(folder.meta_project || '');
    setCompanyAddress(folder.company_address);
    setMobileNumber(folder.mobile_number);
    setLogoFile(null);
    setLogoPreviewUrl(folder.company_logo_url || null);
    setExistingLogoPath(folder.company_logo_path || null);
    setMetaBusinessName(folder.meta_business_name);
    setMetaBusinessId(folder.meta_business_id);
    setMetaAdAccountName(folder.meta_ad_account_name);
    setMetaAdAccountId(folder.meta_ad_account_id);
    setMetaBusinessPageName(folder.meta_business_page_name);
    setMetaBusinessPageUrl(folder.meta_business_page_url);
    setFolderFormError(null);
    folderSaveLockRef.current = false;
    if (logoInputRef.current) logoInputRef.current.value = '';
    setFolderModalOpen(true);
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFolderFormError('Company Logo must be an image file (JPG, PNG, WebP, GIF, or SVG).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFolderFormError('Company Logo must be 10 MB or smaller.');
      return;
    }
    setFolderFormError(null);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const saveFolderMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        company_name: companyName,
        meta_project: metaProject,
        company_address: companyAddress,
        mobile_number: mobileNumber,
        logo_file: logoFile,
        existing_logo_path: existingLogoPath,
        meta_business_name: metaBusinessName,
        meta_business_id: metaBusinessId,
        meta_ad_account_name: metaAdAccountName,
        meta_ad_account_id: metaAdAccountId,
        meta_business_page_name: metaBusinessPageName,
        meta_business_page_url: metaBusinessPageUrl,
      };
      if (editingFolder) {
        return updateMidDataMetaFolder(editingFolder.id, payload);
      }
      return createMidDataMetaFolder(taskId, payload);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaFolders', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midDataInvoices', taskId] });
      setFolderModalOpen(false);
      setEditingFolder(null);
      resetFolderForm();
      toast.success(
        editingFolder
          ? `Updated Meta folder for ${saved.company_name}`
          : `Created Meta folder for ${saved.company_name}`
      );
    },
    onError: (err: unknown) => {
      setFolderFormError(err instanceof Error ? err.message : 'Failed to save Meta folder.');
    },
    onSettled: () => {
      folderSaveLockRef.current = false;
    },
  });

  const deleteFolderMutation = useMutation({
    mutationFn: (folder: MidDataMetaFolderRecord) => deleteMidDataMetaFolder(folder, taskId),
    onSuccess: (_, deleted) => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaFolders', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaAllEntries', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaExpenses', deleted.id] });
      queryClient.invalidateQueries({ queryKey: ['midDataInvoices', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setDeletingFolder(null);
      if (openedFolderId === deleted.id) setOpenedFolderId('');
      if (selectedFolderFilter === deleted.id) setSelectedFolderFilter('ALL');
      toast.success('Meta folder deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete Meta folder.');
    },
  });

  const handleFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (folderSaveLockRef.current || saveFolderMutation.isPending) return;
    setFolderFormError(null);

    if (!companyName.trim()) {
      setFolderFormError('Company Name is required.');
      return;
    }
    if (!metaProject.trim()) {
      setFolderFormError('Meta Project is required.');
      return;
    }
    if (!companyAddress.trim()) {
      setFolderFormError('Company Address is required.');
      return;
    }
    if (!mobileNumber.trim() || !isValidMobileNumber(mobileNumber)) {
      setFolderFormError('Please enter a valid Mobile Number (10–15 digits).');
      return;
    }
    if (!metaBusinessName.trim()) {
      setFolderFormError('Meta Business Name is required.');
      return;
    }
    if (!isValidOptionalUrl(metaBusinessPageUrl)) {
      setFolderFormError('Please enter a valid Meta Business Page URL.');
      return;
    }

    folderSaveLockRef.current = true;
    saveFolderMutation.mutate();
  };

  // STEP 2: Inside Opened Company-Specific Meta Folder
  if (openedFolder) {
    return (
      <>
        <MetaFolderWorkspace
          taskId={taskId}
          folder={openedFolder}
          onBack={() => setOpenedFolderId('')}
          onEditFolder={() => openEditFolderModal(openedFolder)}
          onDeleteFolder={() => setDeletingFolder(openedFolder)}
        />
        {folderModalOpen && (
          <FolderFormModal
            editing={Boolean(editingFolder)}
            companyName={companyName}
            setCompanyName={setCompanyName}
            metaProject={metaProject}
            setMetaProject={setMetaProject}
            companyAddress={companyAddress}
            setCompanyAddress={setCompanyAddress}
            mobileNumber={mobileNumber}
            setMobileNumber={setMobileNumber}
            logoPreviewUrl={logoPreviewUrl}
            onLogoChange={handleLogoChange}
            onRemoveLogo={() => {
              setLogoFile(null);
              setLogoPreviewUrl(null);
              setExistingLogoPath(null);
              if (logoInputRef.current) logoInputRef.current.value = '';
            }}
            logoInputRef={logoInputRef}
            metaBusinessName={metaBusinessName}
            setMetaBusinessName={setMetaBusinessName}
            metaBusinessId={metaBusinessId}
            setMetaBusinessId={setMetaBusinessId}
            metaAdAccountName={metaAdAccountName}
            setMetaAdAccountName={setMetaAdAccountName}
            metaAdAccountId={metaAdAccountId}
            setMetaAdAccountId={setMetaAdAccountId}
            metaBusinessPageName={metaBusinessPageName}
            setMetaBusinessPageName={setMetaBusinessPageName}
            metaBusinessPageUrl={metaBusinessPageUrl}
            setMetaBusinessPageUrl={setMetaBusinessPageUrl}
            error={folderFormError}
            saving={saveFolderMutation.isPending}
            onClose={() => !saveFolderMutation.isPending && setFolderModalOpen(false)}
            onSubmit={handleFolderSubmit}
          />
        )}
        <ConfirmDialog
          open={Boolean(deletingFolder)}
          onClose={() => !deleteFolderMutation.isPending && setDeletingFolder(null)}
          onConfirm={() => deletingFolder && deleteFolderMutation.mutate(deletingFolder)}
          title="Delete Meta Folder"
          description={`Are you sure you want to delete "${deletingFolder?.company_name || ''}" and all advertising entries inside it?`}
          confirmLabel="Delete"
          confirmVariant="danger"
          loading={deleteFolderMutation.isPending}
        />
      </>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* Top Header, Search & + Add Meta Ads matching reference layout */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 w-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] shrink-0">
            <Megaphone className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white">Meta</h1>
            <p className="text-[11px] text-[#BDBDBD] truncate">
              Company-specific Meta folders &amp; advertising entries
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company folders..."
              className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={openCreateFolderModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Meta Ads</span>
          </button>
        </div>
      </div>

      {/* Table Missing Banner */}
      {foldersResult.tableMissing && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-300">Supabase Migration Required</p>
            <p className="mt-0.5">
              Run <code className="font-mono text-white">supabase/migrations/064_mid_data_meta_folders.sql</code>{' '}
              in Supabase Dashboard → SQL Editor to enable company-specific Meta folders and campaign media storage.
            </p>
          </div>
        </div>
      )}

      {/* 1. OVERVIEW SECTION (Before Folder Creation / Listing) */}
      <MetaOverviewSection
        title="Overview"
        stats={mainOverviewStats}
        totalLabel={
          selectedFolderFilter !== 'ALL'
            ? `${foldersResult.folders.find((f) => f.id === selectedFolderFilter)?.company_name || 'COMPANY'} CAMPAIGNS`
            : 'TOTAL CAMPAIGNS'
        }
      />

      {/* Compact Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
        <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5">
          <Building2 className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <select
            aria-label="Company Filter"
            value={selectedFolderFilter}
            onChange={(e) => setSelectedFolderFilter(e.target.value)}
            disabled={loadingFolders}
            className="w-full bg-transparent text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-[#0D0D0D]">
              Company Filter: All ({foldersResult.folders.length})
            </option>
            {foldersResult.folders.map((folder) => (
              <option key={folder.id} value={folder.id} className="bg-[#0D0D0D]">
                {folder.company_name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5">
          <Filter className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <select
            aria-label="Campaign Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | MidMetaEntryStatus)}
            className="w-full bg-transparent text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-[#0D0D0D]">
              Campaign Status: All
            </option>
            <option value="Active" className="bg-[#0D0D0D]">
              Active
            </option>
            <option value="Inactive" className="bg-[#0D0D0D]">
              Inactive
            </option>
          </select>
        </div>
      </div>

      {/* Company Meta Folders Grid (Compact Card Size) */}
      {loadingFolders ? (
        <div className="flex h-40 items-center justify-center rounded-xl bg-[#0D0D0D] border border-[#252525]">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
        </div>
      ) : isFoldersError ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-red-500/30 p-5 text-center space-y-2">
          <AlertTriangle className="mx-auto h-5 w-5 text-red-400" />
          <p className="text-xs text-red-300">
            {foldersError instanceof Error ? foldersError.message : 'Failed to load Meta folders.'}
          </p>
        </div>
      ) : filteredFolders.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center space-y-2">
          <FolderOpen className="mx-auto h-7 w-7 text-[#00E5F0]/70" />
          <p className="text-sm font-semibold text-white">No Meta folders yet</p>
          <p className="text-xs text-[#BDBDBD]">
            Click &quot;Add Meta Ads&quot; to create a company-specific Meta folder.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {filteredFolders.map((folder) => {
            const entriesCount = entryCountByFolder.get(folder.id) || 0;
            return (
              <div
                key={folder.id}
                onClick={() => setOpenedFolderId(folder.id)}
                className="rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-2.5 space-y-1.5 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div className="flex items-start gap-2">
                  <div className="h-8 w-8 rounded-lg bg-black border border-[#252525] flex items-center justify-center overflow-hidden shrink-0">
                    <MetaLogoImage
                      logoUrl={folder.company_logo_url}
                      logoPath={folder.company_logo_path}
                      alt={folder.company_name}
                      className="h-full w-full object-contain p-0.5"
                      iconClassName="h-4 w-4 text-[#00E5F0]"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <h3 className="text-xs font-semibold text-white truncate">
                        {folder.company_name}
                      </h3>
                      <span className="rounded bg-[#00E5F0]/10 px-1.5 py-0.5 text-[9px] font-semibold text-[#00E5F0] shrink-0">
                        {entriesCount}
                      </span>
                    </div>
                    {folder.meta_business_name && (
                      <p className="text-[10px] text-[#00E5F0] truncate">
                        {folder.meta_business_name}
                      </p>
                    )}
                    {folder.company_address && (
                      <p className="flex items-center gap-1 text-[10px] text-[#BDBDBD] truncate">
                        <MapPin className="h-2.5 w-2.5 shrink-0 text-[#00E5F0]" />
                        <span className="truncate">{folder.company_address}</span>
                      </p>
                    )}
                    {folder.mobile_number && (
                      <p className="flex items-center gap-1 text-[10px] text-[#BDBDBD] truncate">
                        <Phone className="h-2.5 w-2.5 shrink-0 text-[#00E5F0]" />
                        <span>{folder.mobile_number}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[#252525] text-[10px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenedFolderId(folder.id);
                    }}
                    className="inline-flex items-center gap-1 text-[#00E5F0] hover:underline font-medium cursor-pointer"
                  >
                    <span>Open Folder</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditFolderModal(folder);
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] text-[10px] cursor-pointer"
                      title="Edit folder"
                    >
                      <Pencil className="h-2.5 w-2.5 text-[#00E5F0]" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletingFolder(folder);
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 text-[10px] cursor-pointer"
                      title="Delete folder"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Step 1 Modal */}
      {folderModalOpen && (
        <FolderFormModal
          editing={Boolean(editingFolder)}
          companyName={companyName}
          setCompanyName={setCompanyName}
          metaProject={metaProject}
          setMetaProject={setMetaProject}
          companyAddress={companyAddress}
          setCompanyAddress={setCompanyAddress}
          mobileNumber={mobileNumber}
          setMobileNumber={setMobileNumber}
          logoPreviewUrl={logoPreviewUrl}
          onLogoChange={handleLogoChange}
          onRemoveLogo={() => {
            setLogoFile(null);
            setLogoPreviewUrl(null);
            setExistingLogoPath(null);
            if (logoInputRef.current) logoInputRef.current.value = '';
          }}
          logoInputRef={logoInputRef}
          metaBusinessName={metaBusinessName}
          setMetaBusinessName={setMetaBusinessName}
          metaBusinessId={metaBusinessId}
          setMetaBusinessId={setMetaBusinessId}
          metaAdAccountName={metaAdAccountName}
          setMetaAdAccountName={setMetaAdAccountName}
          metaAdAccountId={metaAdAccountId}
          setMetaAdAccountId={setMetaAdAccountId}
          metaBusinessPageName={metaBusinessPageName}
          setMetaBusinessPageName={setMetaBusinessPageName}
          metaBusinessPageUrl={metaBusinessPageUrl}
          setMetaBusinessPageUrl={setMetaBusinessPageUrl}
          error={folderFormError}
          saving={saveFolderMutation.isPending}
          onClose={() => !saveFolderMutation.isPending && setFolderModalOpen(false)}
          onSubmit={handleFolderSubmit}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingFolder)}
        onClose={() => !deleteFolderMutation.isPending && setDeletingFolder(null)}
        onConfirm={() => deletingFolder && deleteFolderMutation.mutate(deletingFolder)}
        title="Delete Meta Folder"
        description={`Are you sure you want to delete "${deletingFolder?.company_name || ''}" and all advertising entries inside it?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteFolderMutation.isPending}
      />
    </div>
  );
}

// =====================================================================
// STEP 1 FORM MODAL: Company Information + Meta Business Information
// =====================================================================
function FolderFormModal({
  editing,
  companyName,
  setCompanyName,
  metaProject,
  setMetaProject,
  companyAddress,
  setCompanyAddress,
  mobileNumber,
  setMobileNumber,
  logoPreviewUrl,
  onLogoChange,
  onRemoveLogo,
  logoInputRef,
  metaBusinessName,
  setMetaBusinessName,
  metaBusinessId,
  setMetaBusinessId,
  metaAdAccountName,
  setMetaAdAccountName,
  metaAdAccountId,
  setMetaAdAccountId,
  metaBusinessPageName,
  setMetaBusinessPageName,
  metaBusinessPageUrl,
  setMetaBusinessPageUrl,
  error,
  saving,
  onClose,
  onSubmit,
}: {
  editing: boolean;
  companyName: string;
  setCompanyName: (v: string) => void;
  metaProject: string;
  setMetaProject: (v: string) => void;
  companyAddress: string;
  setCompanyAddress: (v: string) => void;
  mobileNumber: string;
  setMobileNumber: (v: string) => void;
  logoPreviewUrl: string | null;
  onLogoChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveLogo: () => void;
  logoInputRef: React.RefObject<HTMLInputElement | null>;
  metaBusinessName: string;
  setMetaBusinessName: (v: string) => void;
  metaBusinessId: string;
  setMetaBusinessId: (v: string) => void;
  metaAdAccountName: string;
  setMetaAdAccountName: (v: string) => void;
  metaAdAccountId: string;
  setMetaAdAccountId: (v: string) => void;
  metaBusinessPageName: string;
  setMetaBusinessPageName: (v: string) => void;
  metaBusinessPageUrl: string;
  setMetaBusinessPageUrl: (v: string) => void;
  error: string | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[92vh] rounded-xl bg-[#0D0D0D] border border-[#252525] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#252525]">
          <h2 className="text-sm font-semibold text-white">
            {editing ? 'Edit Meta Folder' : 'Add Meta Ads'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="overflow-y-auto p-5 space-y-5 text-xs">
          {/* A. Company Information */}
          <section className="space-y-3 rounded-xl bg-black/60 border border-[#252525] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
              A. Company Information
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">
                  Company Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Enter company name"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">
                  Mobile Number <span className="text-red-400">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-[#BDBDBD]">
                Meta Project <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                value={metaProject}
                onChange={(e) => setMetaProject(e.target.value)}
                placeholder="Enter Meta project name"
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-[#BDBDBD]">
                Company Address <span className="text-red-400">*</span>
              </label>
              <textarea
                rows={2}
                required
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="Enter full company address"
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none resize-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-[#BDBDBD]">Company Logo</label>
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-lg bg-black border border-[#252525] flex items-center justify-center overflow-hidden shrink-0">
                  {logoPreviewUrl ? (
                    <img
                      src={logoPreviewUrl}
                      alt="Company logo preview"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <Building2 className="h-5 w-5 text-[#737373]" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={onLogoChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs text-white cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#00E5F0]" />
                    <span>{logoPreviewUrl ? 'Change Logo' : 'Upload Logo'}</span>
                  </button>
                  {logoPreviewUrl && (
                    <button
                      type="button"
                      onClick={onRemoveLogo}
                      className="rounded-lg bg-black border border-[#252525] hover:border-red-500/40 px-2.5 py-1.5 text-xs text-red-400 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* B. Meta Business Information */}
          <section className="space-y-3 rounded-xl bg-black/60 border border-[#252525] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
              B. Meta Business Information
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">
                  Meta Business Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={metaBusinessName}
                  onChange={(e) => setMetaBusinessName(e.target.value)}
                  placeholder="Enter Meta Business name"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">Meta Business ID</label>
                <input
                  type="text"
                  value={metaBusinessId}
                  onChange={(e) => setMetaBusinessId(e.target.value)}
                  placeholder="e.g. 123456789012345"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">Meta Ad Account Name</label>
                <input
                  type="text"
                  value={metaAdAccountName}
                  onChange={(e) => setMetaAdAccountName(e.target.value)}
                  placeholder="Enter Ad Account name"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">Meta Ad Account ID</label>
                <input
                  type="text"
                  value={metaAdAccountId}
                  onChange={(e) => setMetaAdAccountId(e.target.value)}
                  placeholder="e.g. act_123456789"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">Meta Business Page Name</label>
                <input
                  type="text"
                  value={metaBusinessPageName}
                  onChange={(e) => setMetaBusinessPageName(e.target.value)}
                  placeholder="Enter Facebook/Meta page name"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">Meta Business Page URL</label>
                <input
                  type="text"
                  value={metaBusinessPageUrl}
                  onChange={(e) => setMetaBusinessPageUrl(e.target.value)}
                  placeholder="https://facebook.com/yourpage"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs text-[#BDBDBD] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Create'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =====================================================================
// STEP 2 WORKSPACE: Inside Individual Company-Specific Meta Folder
// =====================================================================
function MetaFolderWorkspace({
  taskId,
  folder,
  onBack,
  onEditFolder,
  onDeleteFolder,
}: {
  taskId: string;
  folder: MidDataMetaFolderRecord;
  onBack: () => void;
  onEditFolder: () => void;
  onDeleteFolder: () => void;
}) {
  const queryClient = useQueryClient();
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const entrySaveLockRef = useRef(false);
  const invoiceDocRef = useRef<HTMLDivElement | null>(null);

  const [entrySearch, setEntrySearch] = useState('');
  const [objectiveFilter, setObjectiveFilter] = useState<'ALL' | MidMetaObjective>('ALL');

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MidDataMetaEntryRecord | null>(null);
  const [viewingEntry, setViewingEntry] = useState<MidDataMetaEntryRecord | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<MidDataMetaEntryRecord | null>(null);

  // Meta Invoice list modal (triggered by clicking SERVICE TOTAL PAID card) & single invoice viewer
  const [invoiceListModalOpen, setInvoiceListModalOpen] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printingInvoice, setPrintingInvoice] = useState(false);

  // Advertising Information form state
  const [campaignName, setCampaignName] = useState('');
  const [campaignObjective, setCampaignObjective] = useState<MidMetaObjective>('Leads');
  const [campaignStatus, setCampaignStatus] = useState<MidMetaEntryStatus>('Active');
  const [campaignStartDate, setCampaignStartDate] = useState('');
  const [campaignEndDate, setCampaignEndDate] = useState('');
  const [dailyBudget, setDailyBudget] = useState('');
  const [amountSpent, setAmountSpent] = useState('');
  const [totalReach, setTotalReach] = useState('');
  const [totalImpressions, setTotalImpressions] = useState('');
  const [totalLeads, setTotalLeads] = useState('');
  const [notes, setNotes] = useState('');

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [mediaPreviewType, setMediaPreviewType] = useState<'image' | 'video' | null>(null);
  const [existingMediaPath, setExistingMediaPath] = useState<string | null>(null);
  const [existingMediaName, setExistingMediaName] = useState<string | null>(null);
  const [removeMedia, setRemoveMedia] = useState(false);
  const [entryFormError, setEntryFormError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (mediaPreviewUrl && mediaPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(mediaPreviewUrl);
      }
    };
  }, [mediaPreviewUrl]);

  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ['midDataMetaEntries', folder.id],
    queryFn: () => getMidDataMetaEntries(folder.id),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const { data: allInvoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ['midDataInvoices', taskId],
    queryFn: () => getMidDataInvoices(taskId),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const { data: invoiceTemplate } = useQuery({
    queryKey: ['midDataInvoiceTemplate', taskId],
    queryFn: () => getMidDataInvoiceTemplate(taskId),
  });

  const folderInvoices = useMemo(() => {
    const seen = new Set<string>();
    const list: MidDataInvoiceRecord[] = [];
    for (const inv of allInvoices) {
      if (!inv?.id || inv.project_type !== 'meta') continue;
      const linkedFolderId =
        inv.meta_folder_id || inv.project_snapshot?.meta_folder_id || inv.project_id;
      if (linkedFolderId !== folder.id) continue;
      if (seen.has(inv.id)) continue;
      seen.add(inv.id);
      list.push(inv);
    }
    return list;
  }, [allInvoices, folder.id]);

  const serviceTotalPaid = useMemo(
    () => calculateMetaFolderServiceTotalPaid(folder.id, folderInvoices),
    [folder.id, folderInvoices]
  );

  const activeBudget = useMemo(
    () => calculateMetaFolderActiveBudget(folder.id, entries),
    [folder.id, entries]
  );

  const handleExportViewingPdf = async () => {
    if (!viewingInvoice || !invoiceDocRef.current || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportInvoiceToPdf(invoiceDocRef.current, viewingInvoice.invoice_number);
      toast.success('PDF downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintViewingInvoice = async () => {
    if (!viewingInvoice || !invoiceDocRef.current || printingInvoice) return;
    setPrintingInvoice(true);
    try {
      await printInvoiceSheet(invoiceDocRef.current, viewingInvoice.invoice_number);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to print invoice.');
    } finally {
      setPrintingInvoice(false);
    }
  };

  // Scoped Folder Overview KPIs (strictly for this company folder)
  const folderOverviewStats = useMemo(
    () => computeOverviewStats(entries, 1),
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (objectiveFilter !== 'ALL' && entry.campaign_objective !== objectiveFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.campaign_objective.toLowerCase().includes(q) ||
        entry.campaign_name.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q)
      );
    });
  }, [entries, entrySearch, objectiveFilter]);

  const resetEntryForm = () => {
    setCampaignName('');
    setCampaignObjective('Leads');
    setCampaignStatus('Active');
    setCampaignStartDate('');
    setCampaignEndDate('');
    setDailyBudget('');
    setAmountSpent('');
    setTotalReach('');
    setTotalImpressions('');
    setTotalLeads('');
    setNotes('');
    setMediaFile(null);
    setMediaPreviewUrl(null);
    setMediaPreviewType(null);
    setExistingMediaPath(null);
    setExistingMediaName(null);
    setRemoveMedia(false);
    setEntryFormError(null);
    entrySaveLockRef.current = false;
    if (mediaInputRef.current) mediaInputRef.current.value = '';
  };

  const openAddEntry = () => {
    setEditingEntry(null);
    resetEntryForm();
    setEntryModalOpen(true);
  };

  const openEditEntry = (entry: MidDataMetaEntryRecord) => {
    setEditingEntry(entry);
    setCampaignName(entry.campaign_name || '');
    setCampaignObjective(entry.campaign_objective);
    setCampaignStatus(entry.campaign_status === 'Inactive' ? 'Inactive' : 'Active');
    setCampaignStartDate(entry.campaign_start_date || '');
    setCampaignEndDate(entry.campaign_end_date || '');
    setDailyBudget(entry.daily_budget ? String(entry.daily_budget) : '');
    setAmountSpent(entry.amount_spent ? String(entry.amount_spent) : '');
    setTotalReach(entry.total_reach ? String(entry.total_reach) : '');
    setTotalImpressions(entry.total_impressions ? String(entry.total_impressions) : '');
    setTotalLeads(entry.total_leads ? String(entry.total_leads) : '');
    setNotes(entry.notes);
    setMediaFile(null);
    setMediaPreviewUrl(entry.media_url || null);
    setMediaPreviewType(entry.media_type);
    setExistingMediaPath(entry.media_path);
    setExistingMediaName(entry.media_name);
    setRemoveMedia(false);
    setEntryFormError(null);
    entrySaveLockRef.current = false;
    if (mediaInputRef.current) mediaInputRef.current.value = '';
    setViewingEntry(null);
    setEntryModalOpen(true);
  };

  const handleMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) {
      setEntryFormError('Please select a valid image or video file.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setEntryFormError('Campaign media must be 50 MB or smaller.');
      return;
    }
    setEntryFormError(null);
    setRemoveMedia(false);
    setMediaFile(file);
    setMediaPreviewType(isVideo ? 'video' : 'image');
    setMediaPreviewUrl(URL.createObjectURL(file));
  };

  const saveEntryMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        folder_id: folder.id,
        company_name: folder.company_name,
        campaign_name: campaignName,
        campaign_objective: campaignObjective,
        campaign_start_date: campaignStartDate || null,
        campaign_end_date: campaignEndDate || null,
        daily_budget: Number(dailyBudget || 0),
        amount_spent: Number(amountSpent || 0),
        total_reach: Number(totalReach || 0),
        total_impressions: Number(totalImpressions || 0),
        total_leads: Number(totalLeads || 0),
        notes,
        media_file: mediaFile,
        existing_media_path: existingMediaPath,
        existing_media_type: mediaPreviewType,
        existing_media_name: existingMediaName,
        remove_media: removeMedia,
      };
      if (editingEntry) {
        return updateMidDataMetaEntry(editingEntry.id, {
          ...payload,
          campaign_status: campaignStatus,
        });
      }
      return createMidDataMetaEntry(taskId, {
        ...payload,
        ad_account_name: folder.meta_ad_account_name || '',
        campaign_status: 'Active',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaEntries', folder.id] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaAllEntries', taskId] });
      setEntryModalOpen(false);
      setEditingEntry(null);
      resetEntryForm();
      toast.success(editingEntry ? 'Advertising entry updated' : 'Advertising entry added');
    },
    onError: (err: unknown) => {
      setEntryFormError(err instanceof Error ? err.message : 'Failed to save advertising entry.');
    },
    onSettled: () => {
      entrySaveLockRef.current = false;
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (entry: MidDataMetaEntryRecord) => deleteMidDataMetaEntry(entry),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataMetaEntries', folder.id] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaAllEntries', taskId] });
      setDeletingEntry(null);
      setViewingEntry(null);
      toast.success('Advertising entry deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete advertising entry.');
    },
  });

  const handleEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (entrySaveLockRef.current || saveEntryMutation.isPending) return;
    setEntryFormError(null);

    if (!campaignName.trim()) {
      setEntryFormError('Campaign Name is required.');
      return;
    }
    if (campaignStartDate && campaignEndDate && campaignEndDate < campaignStartDate) {
      setEntryFormError('Campaign End Date cannot be before Start Date.');
      return;
    }
    const numericFields = [
      { label: 'Daily Budget', value: dailyBudget },
      { label: 'Amount Spent', value: amountSpent },
      { label: 'Total Reach', value: totalReach },
      { label: 'Total Impressions', value: totalImpressions },
      { label: 'Total Leads', value: totalLeads },
    ];
    for (const field of numericFields) {
      if (field.value.trim() === '') continue;
      const num = Number(field.value);
      if (Number.isNaN(num) || num < 0) {
        setEntryFormError(`${field.label} must be a valid non-negative number.`);
        return;
      }
    }

    entrySaveLockRef.current = true;
    saveEntryMutation.mutate();
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Folder Header (Company Info & Meta Business Info) */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#00E5F0]" />
            <span>Back</span>
          </button>

          <div className="h-11 w-11 rounded-lg bg-black border border-[#252525] flex items-center justify-center overflow-hidden shrink-0">
            <MetaLogoImage
              logoUrl={folder.company_logo_url}
              logoPath={folder.company_logo_path}
              alt={folder.company_name}
              className="h-full w-full object-contain p-1"
              iconClassName="h-5 w-5 text-[#00E5F0]"
            />
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {folder.company_name}
              </h2>
              {folder.meta_project && (
                <span className="rounded-md bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2 py-0.5 text-[11px] font-medium text-[#00E5F0]">
                  Meta Project: {folder.meta_project}
                </span>
              )}
            </div>
            <p className="text-xs text-[#00E5F0] truncate">
              {folder.meta_business_name}
              {folder.meta_business_id ? ` · ID: ${folder.meta_business_id}` : ''}
              {folder.meta_ad_account_name ? ` · Ad Account: ${folder.meta_ad_account_name}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#BDBDBD]">
              {folder.company_address && <span>{folder.company_address}</span>}
              {folder.mobile_number && <span>{folder.mobile_number}</span>}
              {folder.meta_business_page_url && (
                <a
                  href={normalizeMetaUrl(folder.meta_business_page_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#00E5F0] hover:underline"
                >
                  <span>{folder.meta_business_page_name || 'Meta Page'}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openAddEntry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Entry</span>
          </button>
          <button
            type="button"
            onClick={onEditFolder}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-2 text-xs text-white cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-[#00E5F0]" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={onDeleteFolder}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-red-500/40 px-3 py-2 text-xs text-red-400 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* 2. OVERVIEW SECTION INSIDE EACH COMPANY FOLDER */}
      <MetaOverviewSection
        title="Overview"
        subtitle={`${folder.company_name} performance summary`}
        stats={folderOverviewStats}
        totalLabel={`${folder.company_name.toUpperCase()} CAMPAIGNS`}
        folderMode={{
          serviceTotalPaid,
          activeBudget,
          invoiceCount: folderInvoices.length,
          onOpenInvoices: () => setInvoiceListModalOpen(true),
        }}
      />

      {/* Inside Folder Search & Objective Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
          <input
            type="text"
            value={entrySearch}
            onChange={(e) => setEntrySearch(e.target.value)}
            placeholder="Search entries by campaign name, objective, or notes..."
            className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-2.5 py-1.5">
          <Filter className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <select
            aria-label="Filter by Campaign Objective"
            value={objectiveFilter}
            onChange={(e) => setObjectiveFilter(e.target.value as 'ALL' | MidMetaObjective)}
            className="w-full bg-transparent text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-[#0D0D0D]">
              Objective: All
            </option>
            {MID_META_OBJECTIVES.map((obj) => (
              <option key={obj} value={obj} className="bg-[#0D0D0D]">
                {obj}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Campaign Entries List */}
      {loadingEntries ? (
        <div className="flex h-44 items-center justify-center rounded-xl bg-[#0D0D0D] border border-[#252525]">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center space-y-2">
          <Megaphone className="mx-auto h-7 w-7 text-[#00E5F0]/70" />
          <p className="text-sm font-semibold text-white">No advertising entries yet</p>
          <p className="text-xs text-[#BDBDBD]">
            Click &quot;Add Entry&quot; to log Advertising Information for {folder.company_name}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
          {filteredEntries.map((entry) => {
            const cardTitle = entry.campaign_name?.trim() || entry.campaign_objective;
            return (
              <div
                key={entry.id}
                onClick={() => setViewingEntry(entry)}
                className="rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] overflow-hidden cursor-pointer transition-colors flex flex-col justify-between"
              >
                {/* Compact Campaign Image/Media on outside card */}
                <CampaignCardMedia
                  mediaUrl={entry.media_url}
                  mediaPath={entry.media_path}
                  mediaType={entry.media_type}
                  alt={cardTitle}
                />

                <div className="p-2.5 space-y-2 flex-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-white truncate">{cardTitle}</h3>
                      <p className="text-[10px] font-medium text-[#00E5F0] truncate">
                        {entry.campaign_objective}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold shrink-0 ${getStatusBadge(
                        entry.campaign_status
                      )}`}
                    >
                      {entry.campaign_status}
                    </span>
                  </div>

                  {(entry.campaign_start_date || entry.campaign_end_date) && (
                    <p className="flex items-center gap-1 text-[10px] text-[#BDBDBD] truncate">
                      <Calendar className="h-2.5 w-2.5 text-[#00E5F0] shrink-0" />
                      <span className="truncate">
                        {entry.campaign_start_date ? formatDate(entry.campaign_start_date) : '—'} –{' '}
                        {entry.campaign_end_date ? formatDate(entry.campaign_end_date) : '—'}
                      </span>
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className="rounded bg-black border border-[#252525] px-2 py-1">
                      <span className="text-[#BDBDBD] block text-[9px]">Daily Budget</span>
                      <span className="font-semibold text-white truncate block">
                        {formatInr(entry.daily_budget)}
                      </span>
                    </div>
                    <div className="rounded bg-black border border-[#252525] px-2 py-1">
                      <span className="text-[#BDBDBD] block text-[9px]">Spent</span>
                      <span className="font-semibold text-amber-300 truncate block">
                        {formatInr(entry.amount_spent)}
                      </span>
                    </div>
                    <div className="rounded bg-black border border-[#252525] px-2 py-1">
                      <span className="text-[#BDBDBD] block text-[9px]">Reach</span>
                      <span className="font-semibold text-white truncate block">
                        {formatNumber(entry.total_reach)}
                      </span>
                    </div>
                    <div className="rounded bg-black border border-[#252525] px-2 py-1">
                      <span className="text-[#BDBDBD] block text-[9px]">Leads</span>
                      <span className="font-semibold text-emerald-400 truncate block">
                        {formatNumber(entry.total_leads)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-t border-[#252525] text-[10px]">
                  <span className="inline-flex items-center gap-1 text-[#00E5F0] font-medium">
                    <Eye className="h-3 w-3" />
                    <span>Details</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditEntry(entry);
                      }}
                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] text-[10px] cursor-pointer"
                    >
                      <Pencil className="h-2.5 w-2.5 text-[#00E5F0]" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletingEntry(entry);
                      }}
                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 text-[10px] cursor-pointer"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Step 2 Modal: Advertising Information (WITHOUT Campaign Name, Campaign ID, Ad Account Name, Campaign Status) */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !saveEntryMutation.isPending && setEntryModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl max-h-[92vh] rounded-xl bg-[#0D0D0D] border border-[#252525] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#252525]">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  {editingEntry ? 'Edit Advertising Information' : 'Advertising Information'}
                </h2>
                <p className="text-[11px] text-[#BDBDBD]">{folder.company_name}</p>
              </div>
              <button
                type="button"
                onClick={() => !saveEntryMutation.isPending && setEntryModalOpen(false)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleEntrySubmit} className="overflow-y-auto p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={`space-y-1 ${editingEntry ? '' : 'sm:col-span-2'}`}>
                  <label className="block text-[11px] text-[#BDBDBD]">
                    Campaign Name <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    placeholder="Enter campaign name"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                {editingEntry && (
                  <div className="space-y-1">
                    <label className="block text-[11px] text-[#BDBDBD]">Status</label>
                    <select
                      value={campaignStatus}
                      onChange={(e) => setCampaignStatus(e.target.value as MidMetaEntryStatus)}
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-[11px] text-[#BDBDBD]">
                    Campaign Objective <span className="text-red-400">*</span>
                  </label>
                  <select
                    required
                    value={campaignObjective}
                    onChange={(e) => setCampaignObjective(e.target.value as MidMetaObjective)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  >
                    {MID_META_OBJECTIVES.map((obj) => (
                      <option key={obj} value={obj}>
                        {obj}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Campaign Start Date</label>
                  <input
                    type="date"
                    value={campaignStartDate}
                    onChange={(e) => setCampaignStartDate(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Campaign End Date</label>
                  <input
                    type="date"
                    min={campaignStartDate || undefined}
                    value={campaignEndDate}
                    onChange={(e) => setCampaignEndDate(e.target.value)}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Daily Budget (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={dailyBudget}
                    onChange={(e) => setDailyBudget(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Amount Spent (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={amountSpent}
                    onChange={(e) => setAmountSpent(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Total Reach</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={totalReach}
                    onChange={(e) => setTotalReach(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Total Impressions</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={totalImpressions}
                    onChange={(e) => setTotalImpressions(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#BDBDBD]">Total Leads</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={totalLeads}
                    onChange={(e) => setTotalLeads(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#BDBDBD]">
                  Campaign Description / Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Enter notes or campaign description..."
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] text-[#BDBDBD]">
                  Upload Campaign Image or Video
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={mediaInputRef}
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleMediaChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs text-white cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#00E5F0]" />
                    <span>{mediaPreviewUrl ? 'Change Media' : 'Upload Image / Video'}</span>
                  </button>
                  {mediaPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setMediaFile(null);
                        setMediaPreviewUrl(null);
                        setMediaPreviewType(null);
                        setRemoveMedia(true);
                        if (mediaInputRef.current) mediaInputRef.current.value = '';
                      }}
                      className="rounded-lg bg-black border border-[#252525] hover:border-red-500/40 px-2.5 py-1.5 text-xs text-red-400 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {mediaPreviewUrl && (
                  <div className="mt-2 rounded-lg bg-black border border-[#252525] overflow-hidden max-h-56 flex items-center justify-center">
                    {mediaPreviewType === 'video' ? (
                      <video src={mediaPreviewUrl} controls className="max-h-56 w-full object-contain" />
                    ) : (
                      <img
                        src={mediaPreviewUrl}
                        alt="Campaign preview"
                        className="max-h-56 w-full object-contain"
                      />
                    )}
                  </div>
                )}
              </div>

              {entryFormError && (
                <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{entryFormError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => !saveEntryMutation.isPending && setEntryModalOpen(false)}
                  className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveEntryMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saveEntryMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{saveEntryMutation.isPending ? 'Saving...' : 'Save Entry'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detailed Advertising Information Modal */}
      {viewingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setViewingEntry(null)} />
          <div className="relative z-10 w-full max-w-2xl max-h-[92vh] rounded-xl bg-[#0D0D0D] border border-[#252525] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#252525]">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  {viewingEntry.campaign_name || viewingEntry.campaign_objective}
                </h2>
                <p className="text-[11px] text-[#00E5F0]">{viewingEntry.campaign_objective}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEntry(null)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <CampaignDetailMedia
                mediaUrl={viewingEntry.media_url}
                mediaPath={viewingEntry.media_path}
                mediaType={viewingEntry.media_type}
                alt={viewingEntry.campaign_name || viewingEntry.campaign_objective}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <DetailTile label="Company" value={viewingEntry.company_name} />
                <DetailTile label="Campaign Name" value={viewingEntry.campaign_name} />
                <DetailTile label="Objective" value={viewingEntry.campaign_objective} />
                <DetailTile label="Status" value={viewingEntry.campaign_status} />
                <DetailTile
                  label="Start Date"
                  value={viewingEntry.campaign_start_date ? formatDate(viewingEntry.campaign_start_date) : ''}
                />
                <DetailTile
                  label="End Date"
                  value={viewingEntry.campaign_end_date ? formatDate(viewingEntry.campaign_end_date) : ''}
                />
                <DetailTile label="Daily Budget" value={formatInr(viewingEntry.daily_budget)} />
                <DetailTile label="Amount Spent" value={formatInr(viewingEntry.amount_spent)} />
                <DetailTile label="Total Reach" value={formatNumber(viewingEntry.total_reach)} />
                <DetailTile
                  label="Total Impressions"
                  value={formatNumber(viewingEntry.total_impressions)}
                />
                <DetailTile label="Total Leads" value={formatNumber(viewingEntry.total_leads)} />
              </div>

              {viewingEntry.notes && (
                <div className="rounded-lg bg-black border border-[#252525] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#BDBDBD] mb-1">
                    Campaign Description / Notes
                  </div>
                  <p className="text-xs text-white whitespace-pre-wrap">{viewingEntry.notes}</p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={() => openEditEntry(viewingEntry)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3.5 py-2 text-xs text-white cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#00E5F0]" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingEntry(viewingEntry)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-red-500/40 px-3.5 py-2 text-xs text-red-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingEntry)}
        onClose={() => !deleteEntryMutation.isPending && setDeletingEntry(null)}
        onConfirm={() => deletingEntry && deleteEntryMutation.mutate(deletingEntry)}
        title="Delete Advertising Entry"
        description={`Are you sure you want to delete "${deletingEntry?.campaign_name || deletingEntry?.campaign_objective || ''}"?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteEntryMutation.isPending}
      />

      {/* Click SERVICE TOTAL PAID -> Meta Invoice List Modal */}
      {invoiceListModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => setInvoiceListModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-5xl max-h-[90vh] rounded-xl bg-[#0D0D0D] border border-[#252525] flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-[#252525]">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Meta Invoices ({folderInvoices.length})
                </h2>
                <p className="text-[11px] text-[#00E5F0]">
                  {folder.company_name}
                  {folder.meta_project ? ` · ${folder.meta_project}` : ''} · Service Total Paid:{' '}
                  {formatInr(serviceTotalPaid)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceListModalOpen(false)}
                className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
                aria-label="Close Meta invoice list"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5 space-y-3">
              {loadingInvoices ? (
                <div className="flex h-28 items-center justify-center rounded-lg bg-black border border-[#252525]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
                </div>
              ) : folderInvoices.length === 0 ? (
                <div className="rounded-lg bg-black border border-[#252525] p-6 text-center text-xs text-[#BDBDBD]">
                  No Meta invoices found for {folder.company_name}. Create one under MID DATA → Admin → Invoice Creation using Project Type &quot;Meta&quot;.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto rounded-lg border border-[#252525] bg-black">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#252525] text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                        <tr>
                          <th className="px-3 py-2.5">Invoice Number</th>
                          <th className="px-3 py-2.5">Invoice Date</th>
                          <th className="px-3 py-2.5">Company Name</th>
                          <th className="px-3 py-2.5">Meta Project</th>
                          <th className="px-3 py-2.5 text-right">Invoice Amount</th>
                          <th className="px-3 py-2.5">Payment Status</th>
                          <th className="px-3 py-2.5 text-right">Amount Paid</th>
                          <th className="px-3 py-2.5 text-right">Remaining Amount</th>
                          <th className="px-3 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#252525]">
                        {folderInvoices.map((inv) => {
                          const totalAmt = Math.max(0, Number(inv.amount || 0));
                          const paidAmt = Math.max(
                            0,
                            Math.min(
                              totalAmt,
                              Number(
                                inv.paid_amount ??
                                  inv.project_snapshot?.paid_amount ??
                                  (inv.invoice_status === 'Unpaid' ? 0 : totalAmt)
                              )
                            )
                          );
                          const remAmt = Math.max(0, totalAmt - paidAmt);
                          const statusLabel =
                            inv.invoice_status ||
                            inv.project_snapshot?.invoice_status ||
                            (remAmt <= 0 ? 'Paid' : paidAmt > 0 ? 'Partial' : 'Unpaid');
                          const statusClass =
                            statusLabel === 'Paid'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : statusLabel === 'Partial'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-rose-500/15 text-rose-400 border-rose-500/30';

                          return (
                            <tr key={inv.id} className="hover:bg-[#141414]">
                              <td className="px-3 py-2.5 font-semibold text-[#00E5F0] whitespace-nowrap">
                                {inv.invoice_number}
                              </td>
                              <td className="px-3 py-2.5 text-[#BDBDBD] whitespace-nowrap">
                                {formatDate(inv.invoice_date)}
                              </td>
                              <td className="px-3 py-2.5 text-white">
                                {inv.project_snapshot?.primary_name || folder.company_name}
                              </td>
                              <td className="px-3 py-2.5 text-[#BDBDBD]">
                                {inv.project_snapshot?.meta_project || folder.meta_project || '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold text-white whitespace-nowrap tabular-nums">
                                {formatInr(totalAmt)}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span
                                  className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusClass}`}
                                >
                                  {statusLabel}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold text-emerald-400 whitespace-nowrap tabular-nums">
                                {formatInr(paidAmt)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold text-amber-300 whitespace-nowrap tabular-nums">
                                {formatInr(remAmt)}
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setViewingInvoice(inv)}
                                  className="inline-flex items-center gap-1 rounded px-2.5 py-1 bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] text-[10px] font-medium text-white cursor-pointer"
                                >
                                  <Eye className="h-3 w-3 text-[#00E5F0]" />
                                  <span>View / PDF</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-2.5">
                    {folderInvoices.map((inv) => {
                      const totalAmt = Math.max(0, Number(inv.amount || 0));
                      const paidAmt = Math.max(
                        0,
                        Math.min(
                          totalAmt,
                          Number(
                            inv.paid_amount ??
                              inv.project_snapshot?.paid_amount ??
                              (inv.invoice_status === 'Unpaid' ? 0 : totalAmt)
                          )
                        )
                      );
                      const remAmt = Math.max(0, totalAmt - paidAmt);
                      const statusLabel =
                        inv.invoice_status ||
                        inv.project_snapshot?.invoice_status ||
                        (remAmt <= 0 ? 'Paid' : paidAmt > 0 ? 'Partial' : 'Unpaid');
                      const statusClass =
                        statusLabel === 'Paid'
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : statusLabel === 'Partial'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30';

                      return (
                        <div
                          key={inv.id}
                          className="rounded-lg bg-black border border-[#252525] p-3 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#00E5F0]">
                                {inv.invoice_number}
                              </div>
                              <div className="text-[11px] text-[#BDBDBD]">
                                {formatDate(inv.invoice_date)} ·{' '}
                                {inv.project_snapshot?.primary_name || folder.company_name}
                              </div>
                              {(inv.project_snapshot?.meta_project || folder.meta_project) && (
                                <div className="text-[11px] text-white">
                                  {inv.project_snapshot?.meta_project || folder.meta_project}
                                </div>
                              )}
                            </div>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-[11px]">
                            <div className="rounded bg-[#0D0D0D] border border-[#252525] p-2">
                              <span className="block text-[9px] text-[#BDBDBD]">Invoice Amount</span>
                              <span className="font-semibold text-white tabular-nums">
                                {formatInr(totalAmt)}
                              </span>
                            </div>
                            <div className="rounded bg-[#0D0D0D] border border-[#252525] p-2">
                              <span className="block text-[9px] text-[#BDBDBD]">Amount Paid</span>
                              <span className="font-semibold text-emerald-400 tabular-nums">
                                {formatInr(paidAmt)}
                              </span>
                            </div>
                            <div className="rounded bg-[#0D0D0D] border border-[#252525] p-2">
                              <span className="block text-[9px] text-[#BDBDBD]">Remaining</span>
                              <span className="font-semibold text-amber-300 tabular-nums">
                                {formatInr(remAmt)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setViewingInvoice(inv)}
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] py-1.5 text-xs font-medium text-white cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#00E5F0]" />
                            <span>View / Download PDF</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invoice View / PDF Download / Print Modal */}
      {viewingInvoice && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setViewingInvoice(null)} />
          <div className="relative z-10 w-full max-w-4xl max-h-[94vh] rounded-xl bg-[#0D0D0D] border border-[#252525] flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-[#252525]">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Invoice {viewingInvoice.invoice_number}
                </h2>
                <p className="text-[11px] text-[#00E5F0]">
                  {viewingInvoice.project_snapshot?.primary_name || folder.company_name}
                  {viewingInvoice.project_snapshot?.meta_project
                    ? ` · ${viewingInvoice.project_snapshot.meta_project}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleExportViewingPdf()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {exportingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  disabled={printingInvoice}
                  onClick={() => void handlePrintViewingInvoice()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs text-white cursor-pointer disabled:opacity-50"
                >
                  {printingInvoice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Printer className="h-3.5 w-3.5 text-[#00E5F0]" />
                  )}
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingInvoice(null)}
                  className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto p-4 sm:p-6 bg-[#141414]">
              <InvoiceDocument
                ref={invoiceDocRef}
                data={{
                  invoice_number: viewingInvoice.invoice_number,
                  invoice_date: viewingInvoice.invoice_date,
                  item_name: viewingInvoice.item_name,
                  amount: viewingInvoice.amount,
                  items: viewingInvoice.items,
                  payment_method: viewingInvoice.payment_method,
                  payment_method_custom: viewingInvoice.payment_method_custom,
                  project_snapshot: viewingInvoice.project_snapshot,
                  template: invoiceTemplate || getDefaultInvoiceTemplate(taskId),
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
