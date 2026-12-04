import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidFinanceEntries,
  createMidFinanceEntry,
  updateMidFinanceEntry,
  deleteMidFinanceEntry,
  subscribeToMidFinanceChange,
} from '@/services/midFinanceService';
import type { MidFinanceEntry } from '@/services/midFinanceService';
import type { TaskItem } from '@/services/taskService';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAdmin } from '@/hooks/useAdmin';
import { useMidFinanceAccess } from '@/hooks/useMidFinanceAccess';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Header } from '@/components/Header';
import { cn } from '@/lib/utils';
import {
  exportToPdf,
  exportToJpg,
  exportToDocx,
} from '@/utils/midFinanceExportService';
import { MidFinanceSidebar, type MidFinanceSection } from './MidFinanceSidebar';
import { MidFinanceProjectsView } from './MidFinanceProjectsView';
import { MidFinanceProjectDetailView } from './MidFinanceProjectDetailView';
import { MidFinanceMobileBottomNav } from './MidFinanceMobileBottomNav';
import type { MidFinanceProject } from '@/services/midFinanceProjectService';
import {
  getTaskFiles,
  getTaskRecentFiles,
  getTaskTrashFiles,
  softDeleteFile,
  restoreFile,
  toggleStarFile,
} from '@/services/fileService';
import type { FileItem } from '@/types';
import { EmptyState } from '@/components/EmptyState';
import { FileIcon } from '@/components/FileIcon';
import { FilePreviewModal } from '@/features/files/preview/FilePreviewModal';
import { UploadDialog } from '@/features/files/UploadDialog';
import { formatBytes, formatDate } from '@/utils';
import {
  Plus,
  Lock,
  Search,
  Pencil,
  Trash2,
  Loader2,
  IndianRupee,
  Receipt,
  Download,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  MoreVertical,
  Eye,
  X,
  FolderOpen,
  Clock,
  Star,
  Grid3X3,
  List,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidFinanceViewProps {
  task?: TaskItem;
  allowedSections?: string[];
  enableOutgoingCompanyName?: boolean;
  renderSidebar?: (props: {
    isOpen: boolean;
    onClose: () => void;
    activeSection: string;
    onSectionChange: (section: string) => void;
  }) => React.ReactNode;
  renderMobileNav?: (props: {
    activeSection: string;
    onSectionChange: (section: string) => void;
  }) => React.ReactNode;
  renderExtraSection?: (section: string) => React.ReactNode;
}

function resolveFinanceCompanyName(entry: MidFinanceEntry, displayPerson: string): string {
  const raw = (entry.company_name || entry.item || '').trim();
  if (displayPerson === 'Outgoing') {
    if (!raw || raw === 'General') return '—';
    return raw;
  }
  return raw || '—';
}

export function MidFinanceView({
  task,
  allowedSections,
  enableOutgoingCompanyName = false,
  renderSidebar,
  renderMobileNav,
  renderExtraSection,
}: MidFinanceViewProps) {
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const { canAddEntry } = useMidFinanceAccess();
  const queryClient = useQueryClient();

  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get('section');
  const validSections = allowedSections ?? ['finance', 'project', 'files', 'recent', 'trash'];
  const activeSection = (
    sectionParam && validSections.includes(sectionParam) ? sectionParam : validSections[0] || 'finance'
  ) as MidFinanceSection;

  const handleSectionChange = (section: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (section === 'finance') {
        next.delete('section');
      } else {
        next.set('section', section);
      }
      return next;
    });
    setOpenedProject(null);
  };
  const taskId = task?.id || 'mid-finance';

  const [openedProject, setOpenedProject] = useState<MidFinanceProject | null>(null);
  const [localSidebarOpen, setLocalSidebarOpen] = useState(true);
  const toggleLocalSidebar = () => setLocalSidebarOpen((prev) => !prev);

  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MidFinanceEntry | null>(null);
  const [viewingEntry, setViewingEntry] = useState<MidFinanceEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<MidFinanceEntry | null>(null);
  const [financeMoreOpen, setFinanceMoreOpen] = useState(false);

  // Files, Recent & Trash states
  const [filesViewMode, setFilesViewMode] = useState<'grid' | 'list'>('grid');
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Queries for MID Finance files, recent files, and trash files (loaded only when their tab is active)
  const { data: files = [], isLoading: loadingFiles } = useQuery({
    queryKey: ['midFinanceFiles', taskId, searchQuery],
    queryFn: () => getTaskFiles(taskId, { search: searchQuery }),
    enabled: activeSection === 'files',
  });

  const { data: recentFiles = [], isLoading: loadingRecentFiles } = useQuery({
    queryKey: ['midFinanceRecentFiles', taskId],
    queryFn: () => getTaskRecentFiles(taskId),
    enabled: activeSection === 'recent',
  });

  const { data: trashFiles = [], isLoading: loadingTrashFiles } = useQuery({
    queryKey: ['midFinanceTrashFiles', taskId],
    queryFn: () => getTaskTrashFiles(taskId),
    enabled: activeSection === 'trash',
  });

  const toggleStarFileMutation = useMutation({
    mutationFn: ({ fileId, starred }: { fileId: string; starred: boolean }) =>
      toggleStarFile(fileId, starred),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceFiles', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceRecentFiles', taskId] });
      toast.success('Starred status updated');
    },
    onError: () => toast.error('Failed to update starred status'),
  });

  const softDeleteFileMutation = useMutation({
    mutationFn: (fileId: string) => softDeleteFile(fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceFiles', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceRecentFiles', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceTrashFiles', taskId] });
      toast.success('File moved to trash');
    },
    onError: () => toast.error('Failed to move file to trash'),
  });

  const restoreFileMutation = useMutation({
    mutationFn: (fileId: string) => restoreFile(fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceFiles', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceRecentFiles', taskId] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceTrashFiles', taskId] });
      toast.success('File restored');
    },
    onError: () => toast.error('Failed to restore file'),
  });

  // Form State
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    company_name: '',
    description: '',
    person: 'Incoming',
    amount: '',
    incomingAmount: '',
    outgoingAmount: '',
  });
  const [companyError, setCompanyError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeToMidFinanceChange(() => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
    });
    return () => unsubscribe();
  }, [queryClient]);

  // Query MID Finance entries from Supabase / Memory (only fetched when Finance section is active)
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['midFinanceEntries', taskId, searchQuery],
    queryFn: () => getMidFinanceEntries(taskId, searchQuery, 'All'),
    enabled: activeSection === 'finance',
    staleTime: 1000 * 30,
  });

  const [expenseCardOpen, setExpenseCardOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState<'pdf' | 'jpg' | 'docx' | null>(null);

  // Date Range Export State
  const [exportMode, setExportMode] = useState<'range' | 'all'>('all');
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');

  const getFilteredExportData = async () => {
    let allStoredEntries: MidFinanceEntry[] = [];
    try {
      allStoredEntries = await getMidFinanceEntries(taskId, '', 'All');
    } catch {
      allStoredEntries = entries;
    }

    let exportEntries = [...allStoredEntries];

    if (exportMode === 'range') {
      if (!exportStartDate || !exportEndDate) {
        toast.error('Please select both Start Date and End Date.');
        return null;
      }
      if (exportStartDate > exportEndDate) {
        toast.error('Start date cannot be after end date.');
        return null;
      }
      exportEntries = allStoredEntries.filter(
        (e) => e.date >= exportStartDate && e.date <= exportEndDate
      );
    }

    if (exportEntries.length === 0) {
      toast.error('No data available for the selected date range.');
      return null;
    }

    const summary = {
      overallTotal: exportEntries.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0),
      incomingTotal: exportEntries.reduce((acc, curr) => {
        if (curr.incoming_amount != null) return acc + Number(curr.incoming_amount);
        if (curr.deepak_amount != null) return acc + Number(curr.deepak_amount);
        if (curr.person === 'Incoming' || curr.person === 'Deepak') return acc + Number(curr.amount || 0);
        if (curr.person === 'Incoming + Outgoing' || curr.person === 'Elumugam+Deepak') return acc + (Number(curr.amount || 0) / 2);
        return acc;
      }, 0),
      outgoingTotal: exportEntries.reduce((acc, curr) => {
        if (curr.outgoing_amount != null) return acc + Number(curr.outgoing_amount);
        if (curr.elumugam_amount != null) return acc + Number(curr.elumugam_amount);
        if (curr.person === 'Outgoing' || curr.person === 'Elumugam') return acc + Number(curr.amount || 0);
        if (curr.person === 'Incoming + Outgoing' || curr.person === 'Elumugam+Deepak') return acc + (Number(curr.amount || 0) / 2);
        return acc;
      }, 0),
    };

    return { entries: exportEntries, summary };
  };

  const handleExportPdf = async () => {
    const data = await getFilteredExportData();
    if (!data) return;
    setIsExporting('pdf');
    try {
      await exportToPdf(data.entries, data.summary);
      toast.success('PDF generated and downloaded successfully!');
      setExportModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate PDF. Please try again.');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportJpg = async () => {
    const data = await getFilteredExportData();
    if (!data) return;
    setIsExporting('jpg');
    try {
      await exportToJpg(data.entries, data.summary);
      toast.success('JPG generated and downloaded successfully!');
      setExportModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate JPG. Please try again.');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportDocx = async () => {
    const data = await getFilteredExportData();
    if (!data) return;
    setIsExporting('docx');
    try {
      await exportToDocx(data.entries, data.summary);
      toast.success('Document generated and downloaded successfully!');
      setExportModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate Document. Please try again.');
    } finally {
      setIsExporting(null);
    }
  };

  // Calculate Expense amounts (Incoming Amount, Outgoing Amount, Total Amount)
  const { expenseIncomingTotal, expenseOutgoingTotal, expenseOverallTotal } = useMemo(() => {
    let incoming = 0;
    let outgoing = 0;

    entries.forEach((entry) => {
      const amt = Number(entry.amount) || 0;
      const p = (entry.person || '').trim();

      if (entry.incoming_amount != null || entry.outgoing_amount != null) {
        incoming += Number(entry.incoming_amount) || 0;
        outgoing += Number(entry.outgoing_amount) || 0;
      } else if (entry.deepak_amount != null || entry.elumugam_amount != null) {
        incoming += Number(entry.deepak_amount) || 0;
        outgoing += Number(entry.elumugam_amount) || 0;
      } else if (p === 'Incoming' || p === 'Deepak') {
        incoming += amt;
      } else if (p === 'Outgoing' || p === 'Elumugam') {
        outgoing += amt;
      } else if (
        p === 'Incoming + Outgoing' ||
        p === 'Incoming+Outgoing' ||
        p === 'Elumugam+Deepak' ||
        p === 'Elumugam + Deepak'
      ) {
        incoming += amt / 2;
        outgoing += amt / 2;
      } else {
        incoming += amt;
      }
    });

    return {
      expenseIncomingTotal: incoming,
      expenseOutgoingTotal: outgoing,
      expenseOverallTotal: incoming + outgoing,
    };
  }, [entries]);

  // Entry Mutations
  const createMutation = useMutation({
    mutationFn: (newEntry: Omit<MidFinanceEntry, 'id' | 'created_at' | 'updated_at'>) =>
      createMidFinanceEntry(newEntry),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setAddModalOpen(false);
      resetForm();
      toast.success('MID Finance entry added successfully');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Failed to add MID finance entry';
      toast.error(msg || 'Failed to add MID finance entry');
    },
    onSettled: () => {
      isSubmittingRef.current = false;
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<MidFinanceEntry> }) =>
      updateMidFinanceEntry(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setEditingEntry(null);
      resetForm();
      toast.success('MID Finance entry updated successfully');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Failed to update MID finance entry';
      toast.error(msg || 'Failed to update MID finance entry');
    },
    onSettled: () => {
      isSubmittingRef.current = false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMidFinanceEntry(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setDeletingEntry(null);
      toast.success('MID Finance entry deleted successfully');
    },
    onError: () => toast.error('Failed to delete MID finance entry'),
  });

  const resetForm = () => {
    isSubmittingRef.current = false;
    setCompanyError(null);
    setFormData({
      date: new Date().toISOString().split('T')[0],
      company_name: '',
      description: '',
      person: 'Incoming',
      amount: '',
      incomingAmount: '',
      outgoingAmount: '',
    });
  };

  const handleOpenAdd = () => {
    if (!canAddEntry) {
      toast.error('MID Finance entry access is locked by administrator.');
      return;
    }
    resetForm();
    setAddModalOpen(true);
  };

  const handleOpenEdit = (entry: MidFinanceEntry) => {
    isSubmittingRef.current = false;
    setCompanyError(null);
    setEditingEntry(entry);
    const mappedPerson = (entry.person === 'Outgoing' || entry.person === 'Elumugam') ? 'Outgoing' : 'Incoming';
    const incVal = entry.incoming_amount ?? entry.deepak_amount ?? null;
    const outVal = entry.outgoing_amount ?? entry.elumugam_amount ?? null;
    const rawCompany = (entry.company_name || entry.item || '').trim();
    const loadedCompanyName =
      enableOutgoingCompanyName && mappedPerson === 'Outgoing' && rawCompany === 'General'
        ? ''
        : rawCompany;

    setFormData({
      date: entry.date,
      company_name: loadedCompanyName,
      description: entry.description || '',
      person: mappedPerson,
      amount: String(entry.amount || ''),
      incomingAmount: incVal != null ? String(incVal) : (mappedPerson === 'Incoming' ? String(entry.amount || '') : ''),
      outgoingAmount: outVal != null ? String(outVal) : (mappedPerson === 'Outgoing' ? String(entry.amount || '') : ''),
    });
  };

  const rawEditingCompany = editingEntry
    ? (editingEntry.company_name || (editingEntry.item && editingEntry.item !== 'General' ? editingEntry.item : '') || '').trim()
    : '';
  const isHistoricalBlankOutgoingEdit =
    enableOutgoingCompanyName &&
    !!editingEntry &&
    formData.person === 'Outgoing' &&
    rawEditingCompany === '';
  const isCompanyRequired =
    formData.person === 'Incoming' || (enableOutgoingCompanyName && !isHistoricalBlankOutgoingEdit);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || createMutation.isPending || updateMutation.isPending) {
      return;
    }
    if (!editingEntry && !canAddEntry) {
      toast.error('MID Finance entry access is locked by administrator.');
      return;
    }
    const isIncoming = formData.person === 'Incoming';
    const trimmedCompanyName = formData.company_name.trim();
    if (isCompanyRequired && !trimmedCompanyName) {
      setCompanyError('Please enter company name');
      toast.error('Please enter company name');
      return;
    }
    setCompanyError(null);
    if (!formData.person.trim()) {
      toast.error('Please select an entry type (Incoming or Outgoing)');
      return;
    }

    let finalTotal = 0;
    let finalIncomingAmt: number | null = null;
    let finalOutgoingAmt: number | null = null;

    if (formData.person === 'Outgoing') {
      const val = parseFloat(formData.outgoingAmount || formData.amount);
      if (isNaN(val) || val < 0) {
        toast.error('Please enter a valid amount.');
        return;
      }
      finalOutgoingAmt = val;
      finalTotal = val;
    } else {
      const val = parseFloat(formData.incomingAmount || formData.amount);
      if (isNaN(val) || val < 0) {
        toast.error('Please enter a valid amount.');
        return;
      }
      finalIncomingAmt = val;
      finalTotal = val;
    }

    // Use entered company name for Incoming and (when enabled in MID DATA) Outgoing; preserve legacy behavior otherwise
    const finalCompanyName =
      isIncoming || enableOutgoingCompanyName
        ? trimmedCompanyName
        : (editingEntry?.company_name || trimmedCompanyName || '');

    isSubmittingRef.current = true;

    if (editingEntry) {
      updateMutation.mutate({
        id: editingEntry.id,
        updates: {
          date: formData.date,
          company_name: finalCompanyName,
          description: formData.description.trim(),
          person: formData.person.trim(),
          amount: finalTotal,
          incoming_amount: finalIncomingAmt,
          outgoing_amount: finalOutgoingAmt,
          deepak_amount: finalIncomingAmt,
          elumugam_amount: finalOutgoingAmt,
        },
      });
    } else {
      createMutation.mutate({
        task_id: taskId,
        date: formData.date,
        company_name: finalCompanyName,
        description: formData.description.trim(),
        person: formData.person.trim(),
        amount: finalTotal,
        incoming_amount: finalIncomingAmt,
        outgoing_amount: finalOutgoingAmt,
        deepak_amount: finalIncomingAmt,
        elumugam_amount: finalOutgoingAmt,
        created_by: user?.id,
      });
    }
  };

  const formatDateString = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const formatMobileDateString = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return dateStr;
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);
  };

  const extraSection = renderExtraSection ? renderExtraSection(activeSection) : null;

  return (
    <div className="flex min-h-screen bg-[var(--color-surface-secondary)] relative">
      {/* Dedicated Desktop & Mobile Sidebar */}
      {renderSidebar ? (
        renderSidebar({
          isOpen: localSidebarOpen,
          onClose: toggleLocalSidebar,
          activeSection,
          onSectionChange: handleSectionChange,
        })
      ) : (
        <MidFinanceSidebar
          isOpen={localSidebarOpen}
          onClose={toggleLocalSidebar}
          activeSection={activeSection}
          onSectionChange={handleSectionChange}
        />
      )}

      {/* Main Container */}
      <div
        className={cn(
          'flex flex-1 flex-col min-w-0 transition-[margin] duration-200',
          localSidebarOpen ? 'lg:ml-64' : 'ml-0'
        )}
      >
        <Header onLogoClick={toggleLocalSidebar} sidebarOpen={localSidebarOpen} />
        <main className="flex-1 space-y-6 p-4 md:p-6 max-w-7xl mx-auto w-full pb-20 lg:pb-6">
          {extraSection ? (
            extraSection
          ) : activeSection === 'project' ? (
            openedProject ? (
              <MidFinanceProjectDetailView
                project={openedProject}
                onBack={() => setOpenedProject(null)}
              />
            ) : (
              <MidFinanceProjectsView
                taskId={taskId}
                onOpenProject={(p) => setOpenedProject(p)}
              />
            )
          ) : activeSection === 'files' ? (
            <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-150">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-[var(--color-text-primary)] tracking-tight">
                    MID Finance Files
                  </h1>
                  <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5 sm:mt-1">
                    Manage and upload documents and attachments for MID Finance
                  </p>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <div className="flex items-center rounded-xl neu-pressed p-1">
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('grid')}
                      className={cn(
                        'rounded-lg p-1.5 transition-all cursor-pointer',
                        filesViewMode === 'grid'
                          ? 'neu-active text-[var(--color-primary)] font-bold'
                          : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                      )}
                      title="Grid View"
                    >
                      <Grid3X3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('list')}
                      className={cn(
                        'rounded-lg p-1.5 transition-all cursor-pointer',
                        filesViewMode === 'list'
                          ? 'neu-active text-[var(--color-primary)] font-bold'
                          : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                      )}
                      title="List View"
                    >
                      <List className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="neu-btn-primary px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs font-extrabold text-white flex items-center gap-1.5 sm:gap-2 cursor-pointer shadow-md shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Upload File</span>
                  </button>
                </div>
              </div>

              {/* Search bar on files page */}
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files..."
                  className="w-full rounded-xl neu-input py-2 pl-8 pr-3 text-xs font-medium text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                />
              </div>

              {loadingFiles ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
                </div>
              ) : files.length === 0 ? (
                <EmptyState
                  icon={FolderOpen}
                  title="No files in MID Finance"
                  description="Upload receipts, documents, or attachments to get started."
                  action={
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="neu-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer shadow-md flex items-center gap-2"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Upload First File</span>
                    </button>
                  }
                />
              ) : filesViewMode === 'grid' ? (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5">
                  {files.map((file) => (
                    <div
                      key={file.id}
                      className="rounded-2xl neu-card p-3 sm:p-4 relative group hover:border-[var(--color-primary)]/40 transition-all border border-[var(--color-border-light)]/40"
                    >
                      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                          className={cn(
                            'p-1 rounded-lg transition-colors cursor-pointer',
                            file.is_starred ? 'text-amber-500' : 'text-[var(--color-text-tertiary)] hover:text-amber-500'
                          )}
                          title={file.is_starred ? 'Unstar File' : 'Star File'}
                        >
                          <Star className={cn('h-3.5 w-3.5', file.is_starred && 'fill-amber-500 text-amber-500')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => softDeleteFileMutation.mutate(file.id)}
                          className="p-1 rounded-lg text-[var(--color-text-tertiary)] hover:text-red-500 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="Delete File"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div onClick={() => setPreviewFile(file)} className="cursor-pointer space-y-2.5">
                        <div className="h-24 w-full neu-pressed rounded-xl flex items-center justify-center overflow-hidden">
                          <FileIcon extension={file.extension} />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-[var(--color-text-primary)] truncate" title={file.name}>
                            {file.name}
                          </h4>
                          <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
                            {formatBytes(file.size_bytes)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="neu-card rounded-2xl overflow-hidden border border-[var(--color-border-light)]/40">
                  <div className="divide-y divide-[var(--color-border-light)]/40">
                    {files.map((file) => (
                      <div
                        key={file.id}
                        className="p-3 sm:p-4 flex items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors"
                      >
                        <div onClick={() => setPreviewFile(file)} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                          <div className="h-9 w-9 sm:h-10 sm:w-10 neu-circle flex items-center justify-center shrink-0">
                            <FileIcon extension={file.extension} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs sm:text-sm font-bold text-[var(--color-text-primary)] truncate">{file.name}</h4>
                            <div className="flex items-center gap-3 text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
                              <span>{formatBytes(file.size_bytes)}</span>
                              <span>•</span>
                              <span>{formatDate(file.created_at)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <button
                            type="button"
                            onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                            className={cn(
                              'p-1.5 rounded-lg transition-colors cursor-pointer',
                              file.is_starred ? 'text-amber-500' : 'text-[var(--color-text-tertiary)] hover:text-amber-500'
                            )}
                          >
                            <Star className={cn('h-4 w-4', file.is_starred && 'fill-amber-500 text-amber-500')} />
                          </button>
                          <button
                            type="button"
                            onClick={() => softDeleteFileMutation.mutate(file.id)}
                            className="p-1.5 rounded-lg text-[var(--color-text-tertiary)] hover:text-red-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : activeSection === 'recent' ? (
            <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-150">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[var(--color-text-primary)] tracking-tight">
                  Recent Activity
                </h1>
                <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5 sm:mt-1">
                  Recently accessed and updated files in MID Finance
                </p>
              </div>

              {loadingRecentFiles ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
                </div>
              ) : recentFiles.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No recent files"
                  description="Files uploaded or modified in MID Finance will appear here."
                />
              ) : (
                <div className="neu-card rounded-2xl overflow-hidden border border-[var(--color-border-light)]/40">
                  <div className="divide-y divide-[var(--color-border-light)]/40">
                    {recentFiles.map((file) => (
                      <div
                        key={file.id}
                        onClick={() => setPreviewFile(file)}
                        className="p-3 sm:p-4 flex items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="h-9 w-9 sm:h-10 sm:w-10 neu-circle flex items-center justify-center shrink-0">
                            <FileIcon extension={file.extension} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs sm:text-sm font-bold text-[var(--color-text-primary)] truncate">{file.name}</h4>
                            <div className="flex items-center gap-3 text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
                              <span>{formatBytes(file.size_bytes)}</span>
                              <span>•</span>
                              <span>Updated {formatDate(file.updated_at || file.created_at)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : activeSection === 'trash' ? (
            <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-150">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[var(--color-text-primary)] tracking-tight">
                  Trash
                </h1>
                <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5 sm:mt-1">
                  Deleted files in MID Finance
                </p>
              </div>

              {loadingTrashFiles ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
                </div>
              ) : trashFiles.length === 0 ? (
                <EmptyState
                  icon={Trash2}
                  title="Trash is empty"
                  description="Items deleted in MID Finance will appear here."
                />
              ) : (
                <div className="neu-card rounded-2xl overflow-hidden border border-[var(--color-border-light)]/40">
                  <div className="p-3 bg-[var(--neu-bg)] border-b border-[var(--color-border-light)]/40 font-bold text-xs text-[var(--color-text-secondary)]">
                    Deleted Files ({trashFiles.length})
                  </div>
                  <div className="divide-y divide-[var(--color-border-light)]/40">
                    {trashFiles.map((file) => (
                      <div key={file.id} className="p-3 sm:p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="h-9 w-9 sm:h-10 sm:w-10 neu-circle flex items-center justify-center text-red-500 shrink-0">
                            <FileText className="h-4.5 w-4.5 text-red-400" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs sm:text-sm font-bold text-[var(--color-text-primary)] truncate block">
                              {file.name}
                            </span>
                            <span className="text-[10px] font-semibold text-[var(--color-text-tertiary)]">
                              {formatBytes(file.size_bytes)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => restoreFileMutation.mutate(file.id)}
                          disabled={restoreFileMutation.isPending}
                          className="neu-btn px-3 py-1.5 rounded-xl text-xs font-extrabold text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 transition-colors cursor-pointer shrink-0"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Mobile-Only Header & Controls (< md) */}
              <div className="block md:hidden space-y-3">
                {/* MID Finance Header Title */}
                <h1 className="text-xl font-black tracking-tight text-[var(--color-text-primary)]">
                  MID Finance
                </h1>

          {/* Row 1: Search Bar (flex: 1) + More (⋮) directly beside Search Bar */}
          <div className="flex items-center gap-2 w-full">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full rounded-xl neu-input py-1.5 pl-8 pr-2.5 text-xs font-medium text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
              />
            </div>

            {/* More Option: Icon ONLY (⋮) directly beside Search Bar */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setFinanceMoreOpen((prev) => !prev)}
                className="flex h-8 w-8 items-center justify-center rounded-xl neu-btn text-[var(--color-text-primary)] transition-all cursor-pointer"
                title="More options"
                aria-label="More options"
              >
                <MoreVertical className="h-4 w-4 text-[var(--color-primary)]" />
              </button>

              {financeMoreOpen && (
                <div className="absolute right-0 top-full mt-2 w-44 z-50 rounded-2xl neu-flat bg-[var(--neu-bg)] border border-[var(--color-border-light)]/40 p-2 shadow-xl animate-in fade-in zoom-in-95 duration-100">
                  <button
                    type="button"
                    onClick={() => {
                      setFinanceMoreOpen(false);
                      setExpenseCardOpen((prev) => !prev);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[var(--color-primary)] hover:neu-pressed"
                  >
                    <Receipt className="h-4 w-4 text-[var(--color-primary)]" />
                    <span>Expense</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFinanceMoreOpen(false);
                      setExportModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[var(--color-text-primary)] hover:neu-pressed"
                  >
                    <Download className="h-4 w-4 text-[var(--color-primary)]" />
                    <span>Export</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Total + Add Entry */}
          <div className="flex items-center justify-between gap-2 w-full">
            {/* Total */}
            <div className="flex items-center gap-1.5 rounded-xl neu-card px-2.5 py-1 text-[11px] font-bold shadow-sm border border-[var(--color-border-light)]/50 shrink-0">
              <span className="text-[var(--color-text-secondary)] font-extrabold uppercase text-[9px] tracking-tight">Total</span>
              <span className="text-xs font-black text-[var(--color-primary)]">{formatCurrency(expenseOverallTotal)}</span>
            </div>

            {/* Add Entry */}
            {canAddEntry ? (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1 rounded-xl neu-btn-primary px-3 py-1.5 text-xs font-bold text-white shadow-md hover:scale-[1.02] shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Entry</span>
              </button>
            ) : (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1 rounded-xl neu-btn px-3 py-1.5 text-xs font-bold text-[var(--color-text-secondary)] opacity-60 cursor-not-allowed shadow-sm shrink-0"
                title="MID Finance entry access is locked by administrator"
              >
                <Lock className="h-3.5 w-3.5 text-[var(--color-text-secondary)]" />
                <span>Add Entry</span>
              </button>
            )}
          </div>
        </div>

        {/* Desktop-Only Header & Top Controls (md:flex) */}
        <div className="hidden md:flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-black tracking-tight text-[var(--color-text-primary)]">MID Finance</h1>
              <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">MID Finance Updated</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* 1. Search Bar */}
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full rounded-xl neu-input py-1.5 pl-8 pr-3 text-xs font-medium text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
              />
            </div>

            {/* 2. Total Option Card */}
            <div className="flex items-center gap-2 rounded-xl neu-card px-3.5 py-2 text-xs font-bold shadow-sm border border-[var(--color-border-light)]/50">
              <span className="text-[var(--color-text-secondary)] font-extrabold uppercase tracking-wider">Total</span>
              <span className="text-sm font-black text-[var(--color-primary)]">{formatCurrency(expenseOverallTotal)}</span>
            </div>

            {/* 3. Expense Option Button */}
            <button
              type="button"
              onClick={() => setExpenseCardOpen((prev) => !prev)}
              className={cn(
                'flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer shadow-sm',
                expenseCardOpen
                  ? 'neu-pressed text-[var(--color-primary)] font-black border border-[var(--color-primary)]/30'
                  : 'neu-btn text-[var(--color-text-primary)] hover:scale-[1.02]'
              )}
              title="Toggle Expense summary card"
            >
              <Receipt className="h-4 w-4 text-[var(--color-primary)]" />
              <span>Expense</span>
            </button>

            {/* 4. Add Entry Button */}
            {canAddEntry ? (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1.5 rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white transition-all shadow-md hover:scale-[1.02] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Entry</span>
              </button>
            ) : (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1.5 rounded-xl neu-btn px-4 py-2 text-xs font-bold text-[var(--color-text-secondary)] opacity-60 cursor-not-allowed transition-all shadow-sm"
                title="MID Finance entry access is locked by administrator"
              >
                <Lock className="h-4 w-4 text-[var(--color-text-secondary)]" />
                <span>Add Entry</span>
              </button>
            )}

            {/* 5. Export Button */}
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl neu-btn px-4 py-2 text-xs font-bold text-[var(--color-text-primary)] transition-all shadow-md hover:scale-[1.02] cursor-pointer"
              title="Export MID Finance Data"
            >
              <Download className="h-4 w-4 text-[var(--color-primary)]" />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Compact Expense Summary Card */}
        {expenseCardOpen && (
          <div className="rounded-3xl neu-card p-5 border border-[var(--color-primary)]/20 shadow-md space-y-3 transition-all animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4.5 w-4.5 text-[var(--color-primary)]" />
                <h3 className="text-sm font-black text-[var(--color-text-primary)]">Expense Summary</h3>
              </div>
              <button
                onClick={() => setExpenseCardOpen(false)}
                className="text-[11px] font-bold text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-2 text-xs font-bold text-[var(--color-text-secondary)]">
              <div className="flex items-center justify-between p-2.5 rounded-xl neu-pressed">
                <span className="uppercase tracking-wider font-extrabold">Incoming Amount</span>
                <span className="text-sm font-black text-[var(--color-text-primary)]">{formatCurrency(expenseIncomingTotal)}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl neu-pressed">
                <span className="uppercase tracking-wider font-extrabold">Outgoing Amount</span>
                <span className="text-sm font-black text-[var(--color-text-primary)]">{formatCurrency(expenseOutgoingTotal)}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl neu-pressed border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5">
                <span className="text-xs font-black uppercase tracking-wider text-[var(--color-text-primary)]">Total Amount</span>
                <span className="text-base font-black text-[var(--color-primary)]">{formatCurrency(expenseOverallTotal)}</span>
              </div>
            </div>
          </div>
        )}

        {/* MID Finance Table Container */}
        <div className="rounded-3xl neu-card p-4 md:p-6 space-y-4">
          {isLoading ? (
            <div className="flex h-48 w-full items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-2xl neu-pressed p-10 text-center flex flex-col items-center justify-center min-h-[220px]">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full neu-circle text-[var(--color-primary)]">
                <IndianRupee className="h-6 w-6 text-[var(--color-primary)]" />
              </div>
              <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">No MID finance entries yet</h3>
              <p className="mt-1 text-xs font-semibold text-[var(--color-text-secondary)] max-w-sm">
                Add your first MID finance entry to start tracking expenses.
              </p>
              <button
                onClick={handleOpenAdd}
                className="mt-5 flex items-center gap-1.5 rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white shadow-md hover:scale-[1.02]"
              >
                <Plus className="h-4 w-4" />
                <span>Add Entry</span>
              </button>
            </div>
          ) : (
            <>
              {/* Desktop View Table */}
              <div className="hidden md:block overflow-x-auto rounded-2xl border border-[var(--color-border-light)]/40">
                <table className="w-full text-left text-xs font-medium border-collapse min-w-[700px]">
                  <thead>
                    <tr className="bg-[var(--color-surface-secondary)]/50 text-[var(--color-text-tertiary)] uppercase tracking-wider font-extrabold text-[11px] border-b border-[var(--color-border-light)]/60">
                      <th className="py-3.5 px-4 w-14 text-center">S.No</th>
                      <th className="py-3.5 px-4">Date</th>
                      <th className="py-3.5 px-4">Company Name</th>
                      <th className="py-3.5 px-4">Description</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-4 text-right">Amount</th>
                      <th className="py-3.5 px-4 w-28 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-light)]/30 text-[var(--color-text-primary)]">
                    {entries.map((entry, idx) => {
                      const displayPerson = entry.person === 'Deepak' ? 'Incoming' : entry.person === 'Elumugam' ? 'Outgoing' : (entry.person || 'Incoming');
                      const displayCompanyName = resolveFinanceCompanyName(entry, displayPerson);
                      return (
                        <tr key={entry.id} className="transition-colors hover:bg-[var(--color-primary)]/5">
                          <td className="py-3.5 px-4 text-center font-extrabold text-[var(--color-text-tertiary)]">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4 font-bold whitespace-nowrap">
                            {formatDateString(entry.date)}
                          </td>
                          <td className="py-3.5 px-4 font-extrabold text-sm text-[var(--color-text-primary)]">
                            {displayCompanyName}
                          </td>
                          <td className="py-3.5 px-4 max-w-xs truncate text-[var(--color-text-secondary)] font-medium">
                            {entry.description || '--'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap font-bold">
                            <span className={cn(
                              "inline-block rounded-lg px-2.5 py-1 text-[11px] font-extrabold",
                              displayPerson === 'Incoming'
                                ? "neu-pressed text-emerald-600 dark:text-emerald-400"
                                : displayPerson === 'Outgoing'
                                ? "neu-pressed text-rose-600 dark:text-rose-400"
                                : "neu-pressed text-[var(--color-primary)]"
                            )}>
                              {displayPerson}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-black text-sm text-[var(--color-primary)] whitespace-nowrap">
                            {formatCurrency(Number(entry.amount))}
                          </td>
                          <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {enableOutgoingCompanyName && (
                                <button
                                  onClick={() => setViewingEntry(entry)}
                                  className="rounded-lg p-1.5 neu-btn text-blue-500 hover:text-blue-600 hover:bg-blue-500/10 transition-colors cursor-pointer"
                                  aria-label="View entry details"
                                  title="View entry details"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {(!entry.created_by || entry.created_by === user?.id || isAdmin) ? (
                                <>
                                  {/* Edit Button */}
                                  <button
                                    onClick={() => handleOpenEdit(entry)}
                                    className="rounded-lg p-1.5 neu-btn text-green-600 hover:text-green-700 hover:bg-green-500/10 transition-colors cursor-pointer"
                                    aria-label="Edit entry"
                                    title="Edit entry"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>

                                  {/* Delete Button */}
                                  <button
                                    onClick={() => setDeletingEntry(entry)}
                                    className="rounded-lg p-1.5 neu-btn text-red-500 hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
                                    aria-label="Delete entry"
                                    title="Delete entry"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] font-extrabold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                                  View Only
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile View Cards List (< md) */}
              <div className="block md:hidden space-y-2.5 max-h-[60vh] overflow-y-auto pr-0.5">
                {entries.map((entry) => {
                  const displayPerson = entry.person === 'Deepak' ? 'Incoming' : entry.person === 'Elumugam' ? 'Outgoing' : (entry.person || 'Incoming');
                  const displayCompanyName = resolveFinanceCompanyName(entry, displayPerson);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl neu-card p-3 space-y-1.5 border border-[var(--color-border-light)]/40 text-xs shadow-sm hover:border-[var(--color-primary)]/30 transition-all"
                    >
                      {/* 1. Date (DD/MM) & Action Buttons */}
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-[var(--color-text-secondary)]">
                        <span className="inline-block rounded-md neu-pressed px-2 py-0.5 text-[10px] text-[var(--color-primary)] font-mono">
                          {formatMobileDateString(entry.date)}
                        </span>
                        <div className="flex items-center gap-1">
                          {/* View Button */}
                          <button
                            onClick={() => setViewingEntry(entry)}
                            className="rounded-lg p-1 neu-btn text-blue-500 hover:text-blue-600 hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title="View entry details"
                          >
                            <Eye className="h-3 w-3" />
                          </button>

                          {(!entry.created_by || entry.created_by === user?.id || isAdmin) && (
                            <>
                              <button
                                onClick={() => handleOpenEdit(entry)}
                                className="rounded-lg p-1 neu-btn text-green-600 hover:text-green-700 hover:bg-green-500/10 transition-colors cursor-pointer"
                                title="Edit entry"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => setDeletingEntry(entry)}
                                className="rounded-lg p-1 neu-btn text-red-500 hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* 2. Company Name */}
                      {displayCompanyName !== '—' && (
                        <div className="font-black text-sm text-[var(--color-text-primary)] tracking-tight">
                          {displayCompanyName}
                        </div>
                      )}

                      {/* 3. Amount */}
                      <div className="text-sm font-black text-[var(--color-primary)]">
                        {formatCurrency(Number(entry.amount))}
                      </div>

                      {/* 4. Type & Description */}
                      <div className="flex items-center justify-between text-[11px] font-bold text-[var(--color-text-secondary)] pt-1 border-t border-[var(--color-border-light)]/30">
                        <span className={cn(
                          "inline-block rounded-md px-2 py-0.5 text-[10px] font-extrabold",
                          displayPerson === 'Incoming'
                            ? "neu-pressed text-emerald-600 dark:text-emerald-400"
                            : displayPerson === 'Outgoing'
                            ? "neu-pressed text-rose-600 dark:text-rose-400"
                            : "neu-pressed text-[var(--color-primary)]"
                        )}>
                          {displayPerson}
                        </span>
                        {entry.description && (
                          <span className="text-[10px] text-[var(--color-text-tertiary)] font-medium truncate max-w-[150px]">
                            {entry.description}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </>
    )}
  </main>
</div>

        {/* View Finance Entry Details Read-Only Modal */}
        {viewingEntry && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="relative w-full max-w-md rounded-3xl neu-modal p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-pressed text-blue-500">
                    <Eye className="h-4.5 w-4.5 text-blue-500" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">MID Finance Details</h3>
                    <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">Read-only entry view</p>
                  </div>
                </div>
                <button
                  onClick={() => setViewingEntry(null)}
                  className="p-1.5 rounded-full neu-circle text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs font-bold text-[var(--color-text-primary)]">
                <div className="p-3 rounded-2xl neu-pressed flex items-center justify-between">
                  <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px] font-extrabold">Date</span>
                  <span className="text-xs font-bold text-[var(--color-text-primary)]">{formatDateString(viewingEntry.date)}</span>
                </div>

                {resolveFinanceCompanyName(
                  viewingEntry,
                  viewingEntry.person === 'Deepak'
                    ? 'Incoming'
                    : viewingEntry.person === 'Elumugam'
                      ? 'Outgoing'
                      : viewingEntry.person || 'Incoming'
                ) !== '—' && (
                  <div className="p-3 rounded-2xl neu-pressed flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px] font-extrabold">Company Name</span>
                    <span className="text-xs font-black text-[var(--color-primary)] truncate max-w-[200px]">
                      {resolveFinanceCompanyName(
                        viewingEntry,
                        viewingEntry.person === 'Deepak'
                          ? 'Incoming'
                          : viewingEntry.person === 'Elumugam'
                            ? 'Outgoing'
                            : viewingEntry.person || 'Incoming'
                      )}
                    </span>
                  </div>
                )}

                <div className="p-3 rounded-2xl neu-pressed flex items-center justify-between">
                  <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px] font-extrabold">Type</span>
                  <span className="text-xs font-bold text-[var(--color-text-primary)]">
                    {viewingEntry.person === 'Deepak' ? 'Incoming' : viewingEntry.person === 'Elumugam' ? 'Outgoing' : (viewingEntry.person || 'Incoming')}
                  </span>
                </div>

                <div className="p-3 rounded-2xl neu-pressed space-y-1">
                  <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px] font-extrabold block">Description</span>
                  <p className="text-xs font-semibold text-[var(--color-text-primary)] whitespace-pre-wrap leading-relaxed">
                    {viewingEntry.description?.trim() || 'No description provided.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl neu-pressed border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5 flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-[var(--color-text-primary)]">Total Amount</span>
                  <span className="text-base font-black text-[var(--color-primary)]">{formatCurrency(Number(viewingEntry.amount))}</span>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-[var(--color-border-light)]/40">
                <button
                  onClick={() => setViewingEntry(null)}
                  className="rounded-xl neu-btn px-5 py-2 text-xs font-bold text-[var(--color-text-primary)] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Add / Edit Entry Modal */}
        {(addModalOpen || editingEntry) && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
              onClick={() => {
                if (createMutation.isPending || updateMutation.isPending) return;
                setAddModalOpen(false);
                setEditingEntry(null);
              }}
            />
            <div className="relative w-full max-w-md rounded-3xl neu-modal p-7 shadow-2xl space-y-5">
              <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">
                {editingEntry ? 'Edit MID Finance Entry' : 'Add MID Finance Entry'}
              </h3>

              <form onSubmit={handleFormSubmit} className="space-y-4 text-xs font-bold">
                {/* 1. Type (Toggle Button) */}
                <div>
                  <label className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider text-[11px] font-extrabold">
                    Type *
                  </label>
                  <div className="grid grid-cols-2 gap-2 rounded-2xl neu-pressed p-1.5">
                    <button
                      type="button"
                      id="mid-finance-type-incoming"
                      onClick={() => {
                        if (companyError) setCompanyError(null);
                        setFormData({ ...formData, person: 'Incoming' });
                      }}
                      className={cn(
                        'w-full py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer',
                        formData.person === 'Incoming'
                          ? 'neu-btn text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 shadow-sm'
                          : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                      )}
                    >
                      <span
                        className={cn(
                          'h-2.5 w-2.5 rounded-full transition-all',
                          formData.person === 'Incoming'
                            ? 'bg-emerald-500 shadow-xs'
                            : 'bg-[var(--color-text-tertiary)]/40'
                        )}
                      />
                      <span>Incoming</span>
                    </button>
                    <button
                      type="button"
                      id="mid-finance-type-outgoing"
                      onClick={() => {
                        if (companyError) setCompanyError(null);
                        setFormData({ ...formData, person: 'Outgoing' });
                      }}
                      className={cn(
                        'w-full py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer',
                        formData.person === 'Outgoing'
                          ? 'neu-btn text-rose-600 dark:text-rose-400 border border-rose-500/40 shadow-sm'
                          : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                      )}
                    >
                      <span
                        className={cn(
                          'h-2.5 w-2.5 rounded-full transition-all',
                          formData.person === 'Outgoing'
                            ? 'bg-rose-500 shadow-xs'
                            : 'bg-[var(--color-text-tertiary)]/40'
                        )}
                      />
                      <span>Outgoing</span>
                    </button>
                  </div>
                </div>

                {/* 2. Company Name (Shown for Incoming, and for Outgoing in MID DATA) */}
                {(enableOutgoingCompanyName || formData.person === 'Incoming') && (
                  <div>
                    <label
                      htmlFor="mid-finance-company-name"
                      className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                    >
                      Company Name {isCompanyRequired ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      id="mid-finance-company-name"
                      value={formData.company_name}
                      onChange={(e) => {
                        if (companyError) setCompanyError(null);
                        setFormData({ ...formData, company_name: e.target.value });
                      }}
                      placeholder="Enter company name"
                      required={isCompanyRequired}
                      className={cn(
                        'w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] font-semibold',
                        companyError && 'border border-rose-500/70'
                      )}
                    />
                    {companyError && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-500">{companyError}</p>
                    )}
                  </div>
                )}

                {/* 3. Date */}
                <div>
                  <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Date *
                  </label>
                  <input
                    type="date"
                    id="mid-finance-date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
                  />
                </div>

                {/* 4. Description */}
                <div>
                  <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Description
                  </label>
                  <input
                    type="text"
                    id="mid-finance-description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Short explanation of entry (optional)"
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                  />
                </div>

                {/* 5. Amount Inputs */}
                {formData.person === 'Outgoing' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                        Outgoing Amount (₹) *
                      </label>
                      <input
                        type="number"
                        id="mid-finance-outgoing-amount"
                        step="0.01"
                        min="0"
                        value={formData.outgoingAmount || formData.amount}
                        onChange={(e) => setFormData({ ...formData, outgoingAmount: e.target.value, amount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] font-bold"
                      />
                    </div>
                    <div className="rounded-xl neu-pressed p-3 flex items-center justify-between text-xs font-black text-[var(--color-primary)] border border-[var(--color-primary)]/20">
                      <span className="uppercase tracking-wider">Total</span>
                      <span className="text-base">{formatCurrency(parseFloat(formData.outgoingAmount || formData.amount) || 0)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                        Incoming Amount (₹) *
                      </label>
                      <input
                        type="number"
                        id="mid-finance-incoming-amount"
                        step="0.01"
                        min="0"
                        value={formData.incomingAmount || formData.amount}
                        onChange={(e) => setFormData({ ...formData, incomingAmount: e.target.value, amount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] font-bold"
                      />
                    </div>
                    <div className="rounded-xl neu-pressed p-3 flex items-center justify-between text-xs font-black text-[var(--color-primary)] border border-[var(--color-primary)]/20">
                      <span className="uppercase tracking-wider">Total</span>
                      <span className="text-base">{formatCurrency(parseFloat(formData.incomingAmount || formData.amount) || 0)}</span>
                    </div>
                  </div>
                )}

                {/* Buttons */}
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddModalOpen(false);
                      setEditingEntry(null);
                    }}
                    className="flex-1 rounded-xl neu-btn px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="flex-1 rounded-xl neu-btn-primary px-4 py-2.5 text-xs font-bold text-white shadow-md disabled:opacity-60 cursor-pointer"
                  >
                    {createMutation.isPending || updateMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin mx-auto" />
                    ) : editingEntry ? (
                      'Save Changes'
                    ) : (
                      'Add Entry'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Delete Entry Confirmation Modal */}
        <ConfirmDialog
          open={!!deletingEntry}
          onClose={() => setDeletingEntry(null)}
          onConfirm={() => deletingEntry && deleteMutation.mutate(deletingEntry.id)}
          title="Delete MID finance entry?"
          description={`Are you sure you want to delete "${deletingEntry?.company_name || deletingEntry?.item || 'this entry'}" (${formatCurrency(Number(deletingEntry?.amount || 0))})?`}
          confirmLabel="Delete"
        />

        {/* Export Options Modal */}
        {exportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
              onClick={() => !isExporting && setExportModalOpen(false)}
            />
            <div className="relative w-full max-w-sm rounded-3xl neu-modal p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
                <div className="flex items-center gap-2">
                  <Download className="h-5 w-5 text-[var(--color-primary)]" />
                  <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">Export MID Finance Data</h3>
                </div>
                {!isExporting && (
                  <button
                    onClick={() => setExportModalOpen(false)}
                    className="text-xs font-bold text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>

              {/* Selection Mode: Date Range vs All Data */}
              <div className="space-y-3">
                <label className="block text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider">
                  Select Export Range
                </label>

                <div className="grid grid-cols-2 gap-2 rounded-2xl neu-pressed p-1">
                  <button
                    type="button"
                    onClick={() => setExportMode('range')}
                    className={cn(
                      'py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-center',
                      exportMode === 'range'
                        ? 'neu-active text-[var(--color-primary)] shadow-xs'
                        : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                    )}
                  >
                    Select Date Range
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportMode('all')}
                    className={cn(
                      'py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-center',
                      exportMode === 'all'
                        ? 'neu-active text-[var(--color-primary)] shadow-xs'
                        : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                    )}
                  >
                    All Data
                  </button>
                </div>

                {/* Date Inputs when Date Range Mode selected */}
                {exportMode === 'range' && (
                  <div className="grid grid-cols-2 gap-3 pt-1 animate-in fade-in zoom-in-95 duration-150">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[var(--color-text-secondary)]">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={exportStartDate}
                        onChange={(e) => setExportStartDate(e.target.value)}
                        className="w-full rounded-xl neu-input px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[var(--color-text-secondary)]">
                        End Date
                      </label>
                      <input
                        type="date"
                        value={exportEndDate}
                        onChange={(e) => setExportEndDate(e.target.value)}
                        className="w-full rounded-xl neu-input px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <p className="text-xs font-medium text-[var(--color-text-secondary)] pt-1 border-t border-[var(--color-border-light)]/40">
                Select export format:
              </p>

              <div className="space-y-2.5">
                {/* PDF Option */}
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleExportPdf}
                  className={cn(
                    'w-full flex items-center justify-between p-3.5 rounded-2xl neu-btn text-left transition-all cursor-pointer border border-transparent hover:border-[var(--color-primary)]/30',
                    isExporting === 'pdf' && 'neu-pressed opacity-80 cursor-wait'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-circle text-red-500 bg-red-500/10">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-[var(--color-text-primary)]">PDF Document</h4>
                      <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)]">Print-ready formatted PDF report (.pdf)</p>
                    </div>
                  </div>
                  {isExporting === 'pdf' ? (
                    <span className="text-xs font-bold text-[var(--color-primary)] flex items-center gap-1">
                      <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                    </span>
                  ) : (
                    <Download className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                  )}
                </button>

                {/* JPG Option */}
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleExportJpg}
                  className={cn(
                    'w-full flex items-center justify-between p-3.5 rounded-2xl neu-btn text-left transition-all cursor-pointer border border-transparent hover:border-[var(--color-primary)]/30',
                    isExporting === 'jpg' && 'neu-pressed opacity-80 cursor-wait'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-circle text-blue-500 bg-blue-500/10">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-[var(--color-text-primary)]">JPG Image</h4>
                      <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)]">High-resolution export image (.jpg)</p>
                    </div>
                  </div>
                  {isExporting === 'jpg' ? (
                    <span className="text-xs font-bold text-[var(--color-primary)] flex items-center gap-1">
                      <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                    </span>
                  ) : (
                    <Download className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                  )}
                </button>

                {/* DOCX Option */}
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleExportDocx}
                  className={cn(
                    'w-full flex items-center justify-between p-3.5 rounded-2xl neu-btn text-left transition-all cursor-pointer border border-transparent hover:border-[var(--color-primary)]/30',
                    isExporting === 'docx' && 'neu-pressed opacity-80 cursor-wait'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-circle text-emerald-600 bg-emerald-500/10">
                      <FileSpreadsheet className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-[var(--color-text-primary)]">Document (DOCX)</h4>
                      <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)]">Editable Word document (.docx)</p>
                    </div>
                  </div>
                  {isExporting === 'docx' ? (
                    <span className="text-xs font-bold text-[var(--color-primary)] flex items-center gap-1">
                      <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                    </span>
                  ) : (
                    <Download className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Mobile Bottom Navigation */}
      {renderMobileNav ? (
        renderMobileNav({
          activeSection,
          onSectionChange: handleSectionChange,
        })
      ) : (
        <MidFinanceMobileBottomNav
          activeSection={activeSection}
          onSectionChange={handleSectionChange}
        />
      )}

      {/* File Upload Modal */}
      <UploadDialog
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          queryClient.invalidateQueries({ queryKey: ['midFinanceFiles', taskId] });
          queryClient.invalidateQueries({ queryKey: ['midFinanceRecentFiles', taskId] });
        }}
        folderId={taskId}
      />

      {/* File Preview Modal */}
      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  );
}
