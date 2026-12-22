import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  disableMobileSidebar?: boolean;
  renderFinanceShortcut?: () => React.ReactNode;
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
  disableMobileSidebar = false,
  renderFinanceShortcut,
  renderSidebar,
  renderMobileNav,
  renderExtraSection,
}: MidFinanceViewProps) {
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const { canAddEntry } = useMidFinanceAccess();
  const navigate = useNavigate();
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
  const handleHeaderLogoClick = () => {
    if (
      disableMobileSidebar &&
      typeof window !== 'undefined' &&
      window.innerWidth < 768
    ) {
      navigate('/home');
      return;
    }
    toggleLocalSidebar();
  };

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
    <div className="flex min-h-screen bg-black relative">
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
          localSidebarOpen ? 'lg:ml-56' : 'ml-0'
        )}
      >
        <Header onLogoClick={handleHeaderLogoClick} sidebarOpen={localSidebarOpen} />
        <main className="flex-1 min-w-0 space-y-3.5 px-2.5 py-3 sm:px-4 sm:py-4 w-full pb-20 lg:pb-6">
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
            <div className="space-y-4">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h1 className="text-lg font-semibold text-white tracking-tight">
                  MID Finance Files
                </h1>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <div className="flex items-center rounded-lg bg-[#0D0D0D] border border-[#252525] p-0.5">
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('grid')}
                      className={cn(
                        'rounded-md p-1.5 transition-colors cursor-pointer',
                        filesViewMode === 'grid'
                          ? 'bg-[#00E5F0] text-black'
                          : 'text-[#BDBDBD] hover:text-white'
                      )}
                      title="Grid View"
                    >
                      <Grid3X3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('list')}
                      className={cn(
                        'rounded-md p-1.5 transition-colors cursor-pointer',
                        filesViewMode === 'list'
                          ? 'bg-[#00E5F0] text-black'
                          : 'text-[#BDBDBD] hover:text-white'
                      )}
                      title="List View"
                    >
                      <List className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Upload File</span>
                  </button>
                </div>
              </div>

              {/* Search bar on files page */}
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files..."
                  className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              {loadingFiles ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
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
                      className="bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Upload First File</span>
                    </button>
                  }
                />
              ) : filesViewMode === 'grid' ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                  {files.map((file) => (
                    <div
                      key={file.id}
                      className="rounded-xl bg-[#0D0D0D] p-3 relative group hover:border-[#00E5F0] transition-colors border border-[#252525]"
                    >
                      <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                          className={cn(
                            'p-1 rounded transition-colors cursor-pointer',
                            file.is_starred ? 'text-amber-400' : 'text-[#BDBDBD] hover:text-amber-400'
                          )}
                          title={file.is_starred ? 'Unstar File' : 'Star File'}
                        >
                          <Star className={cn('h-3.5 w-3.5', file.is_starred && 'fill-amber-400 text-amber-400')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => softDeleteFileMutation.mutate(file.id)}
                          className="p-1 rounded text-[#BDBDBD] hover:text-red-400 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="Delete File"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div onClick={() => setPreviewFile(file)} className="cursor-pointer space-y-2">
                        <div className="h-20 w-full bg-black border border-[#252525] rounded-lg flex items-center justify-center overflow-hidden">
                          <FileIcon extension={file.extension} />
                        </div>
                        <div>
                          <h4 className="text-xs font-medium text-white truncate" title={file.name}>
                            {file.name}
                          </h4>
                          <p className="text-[10px] text-[#BDBDBD] mt-0.5">
                            {formatBytes(file.size_bytes)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-[#0D0D0D] rounded-xl overflow-hidden border border-[#252525]">
                  <div className="divide-y divide-[#252525]">
                    {files.map((file) => (
                      <div
                        key={file.id}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-black/60 transition-colors"
                      >
                        <div onClick={() => setPreviewFile(file)} className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <div className="h-8 w-8 rounded-lg bg-black border border-[#252525] flex items-center justify-center shrink-0">
                            <FileIcon extension={file.extension} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-medium text-white truncate">{file.name}</h4>
                            <div className="flex items-center gap-2 text-[10px] text-[#BDBDBD] mt-0.5">
                              <span>{formatBytes(file.size_bytes)}</span>
                              <span>•</span>
                              <span>{formatDate(file.created_at)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                            className={cn(
                              'p-1.5 rounded transition-colors cursor-pointer',
                              file.is_starred ? 'text-amber-400' : 'text-[#BDBDBD] hover:text-amber-400'
                            )}
                          >
                            <Star className={cn('h-3.5 w-3.5', file.is_starred && 'fill-amber-400 text-amber-400')} />
                          </button>
                          <button
                            type="button"
                            onClick={() => softDeleteFileMutation.mutate(file.id)}
                            className="p-1.5 rounded text-[#BDBDBD] hover:text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : activeSection === 'recent' ? (
            <div className="space-y-4">
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Recent Activity
              </h1>

              {loadingRecentFiles ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
                </div>
              ) : recentFiles.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No recent files"
                  description="Files uploaded or modified in MID Finance will appear here."
                />
              ) : (
                <div className="bg-[#0D0D0D] rounded-xl overflow-hidden border border-[#252525]">
                  <div className="divide-y divide-[#252525]">
                    {recentFiles.map((file) => (
                      <div
                        key={file.id}
                        onClick={() => setPreviewFile(file)}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-black/60 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="h-8 w-8 rounded-lg bg-black border border-[#252525] flex items-center justify-center shrink-0">
                            <FileIcon extension={file.extension} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-medium text-white truncate">{file.name}</h4>
                            <div className="flex items-center gap-2 text-[10px] text-[#BDBDBD] mt-0.5">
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
            <div className="space-y-4">
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Trash
              </h1>

              {loadingTrashFiles ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
                </div>
              ) : trashFiles.length === 0 ? (
                <EmptyState
                  icon={Trash2}
                  title="Trash is empty"
                  description="Items deleted in MID Finance will appear here."
                />
              ) : (
                <div className="bg-[#0D0D0D] rounded-xl overflow-hidden border border-[#252525]">
                  <div className="p-3 bg-black border-b border-[#252525] font-medium text-xs text-[#BDBDBD]">
                    Deleted Files ({trashFiles.length})
                  </div>
                  <div className="divide-y divide-[#252525]">
                    {trashFiles.map((file) => (
                      <div key={file.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="h-8 w-8 rounded-lg bg-black border border-[#252525] flex items-center justify-center text-red-400 shrink-0">
                            <FileText className="h-4 w-4 text-red-400" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-medium text-white truncate block">
                              {file.name}
                            </span>
                            <span className="text-[10px] text-[#BDBDBD]">
                              {formatBytes(file.size_bytes)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => restoreFileMutation.mutate(file.id)}
                          disabled={restoreFileMutation.isPending}
                          className="bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0"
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
              <div className="block md:hidden space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-lg font-semibold tracking-tight text-white">
                    MID Finance
                  </h1>
                  {renderFinanceShortcut?.()}
                </div>

          {/* Row 1: Search Bar (flex: 1) + More (⋮) directly beside Search Bar */}
          <div className="flex items-center gap-2 w-full">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
              />
            </div>

            {/* More Option: Icon ONLY (⋮) directly beside Search Bar */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setFinanceMoreOpen((prev) => !prev)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                title="More options"
                aria-label="More options"
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {financeMoreOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-40 z-50 rounded-xl bg-[#0D0D0D] border border-[#252525] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFinanceMoreOpen(false);
                      setExpenseCardOpen((prev) => !prev);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#00E5F0] hover:bg-black cursor-pointer"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>Expense</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFinanceMoreOpen(false);
                      setExportModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-white hover:bg-black cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 text-[#00E5F0]" />
                    <span>Export</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Total + Add Entry */}
          <div className="flex items-center justify-between gap-2 w-full">
            {/* Total */}
            <div className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] px-2.5 py-1 text-[11px] border border-[#252525] shrink-0">
              <span className="text-[#BDBDBD] font-medium uppercase text-[10px]">Total</span>
              <span className="text-xs font-semibold text-[#00E5F0]">{formatCurrency(expenseOverallTotal)}</span>
            </div>

            {/* Add Entry */}
            {canAddEntry ? (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Entry</span>
              </button>
            ) : (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1 rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-1.5 text-xs font-medium text-[#BDBDBD] opacity-60 cursor-not-allowed shrink-0"
                title="MID Finance entry access is locked by administrator"
              >
                <Lock className="h-3.5 w-3.5 text-[#BDBDBD]" />
                <span>Add Entry</span>
              </button>
            )}
          </div>
        </div>

        {/* Desktop-Only Header & Top Controls (md:flex) */}
        <div className="hidden md:flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-semibold tracking-tight text-white">MID Finance</h1>
            {renderFinanceShortcut?.()}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full">
            {/* 1. Search Bar */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
              />
            </div>

            {/* 2. Total Option Card */}
            <div className="flex items-center gap-2 rounded-lg bg-[#0D0D0D] px-3 py-1.5 text-xs border border-[#252525]">
              <span className="text-[#BDBDBD] font-medium uppercase tracking-wider text-[11px]">Total</span>
              <span className="text-xs font-semibold text-[#00E5F0]">{formatCurrency(expenseOverallTotal)}</span>
            </div>

            {/* 3. Expense Option Button */}
            <button
              type="button"
              onClick={() => setExpenseCardOpen((prev) => !prev)}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer border',
                expenseCardOpen
                  ? 'bg-[#00E5F0]/15 text-[#00E5F0] border-[#00E5F0]'
                  : 'bg-[#0D0D0D] border-[#252525] text-white hover:border-[#00E5F0]'
              )}
              title="Toggle Expense summary card"
            >
              <Receipt className="h-3.5 w-3.5 text-[#00E5F0]" />
              <span>Expense</span>
            </button>

            {/* 4. Add Entry Button */}
            {canAddEntry ? (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Entry</span>
              </button>
            ) : (
              <button
                onClick={handleOpenAdd}
                className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] px-3.5 py-1.5 text-xs font-medium text-[#BDBDBD] opacity-60 cursor-not-allowed"
                title="MID Finance entry access is locked by administrator"
              >
                <Lock className="h-3.5 w-3.5 text-[#BDBDBD]" />
                <span>Add Entry</span>
              </button>
            )}

            {/* 5. Export Button */}
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              title="Export MID Finance Data"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Compact Expense Summary Card */}
        {expenseCardOpen && (
          <div className="rounded-xl bg-[#0D0D0D] p-4 border border-[#252525] space-y-2.5">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#00E5F0]" />
                <h3 className="text-sm font-semibold text-white">Expense Summary</h3>
              </div>
              <button
                onClick={() => setExpenseCardOpen(false)}
                className="text-[11px] font-medium text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-black border border-[#252525]">
                <span className="uppercase tracking-wider text-[11px] text-[#BDBDBD]">Incoming Amount</span>
                <span className="text-xs font-semibold text-emerald-400">{formatCurrency(expenseIncomingTotal)}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-black border border-[#252525]">
                <span className="uppercase tracking-wider text-[11px] text-[#BDBDBD]">Outgoing Amount</span>
                <span className="text-xs font-semibold text-rose-400">{formatCurrency(expenseOutgoingTotal)}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-black border border-[#00E5F0]/40">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white">Total Amount</span>
                <span className="text-sm font-semibold text-[#00E5F0]">{formatCurrency(expenseOverallTotal)}</span>
              </div>
            </div>
          </div>
        )}

        {/* MID Finance Table Container */}
        <div
          className={cn(
            'rounded-xl bg-[#0D0D0D] border border-[#252525] w-full min-w-0 overflow-hidden',
            isLoading || entries.length === 0 ? 'p-3.5 md:p-4' : 'p-2 md:p-0'
          )}
        >
          {isLoading ? (
            <div className="flex h-40 w-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-lg bg-black border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[180px]">
              <IndianRupee className="h-7 w-7 text-[#00E5F0] mb-2" />
              <h3 className="text-sm font-semibold text-white">No MID finance entries yet</h3>
              <button
                onClick={handleOpenAdd}
                className="mt-4 flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Entry</span>
              </button>
            </div>
          ) : (
            <>
              {/* Desktop & Tablet Full-Width Table */}
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full min-w-[740px] lg:min-w-full table-fixed text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-black text-[#BDBDBD] uppercase tracking-wider font-semibold text-[11px] border-b border-[#252525]">
                      <th className="py-2.5 px-2.5 w-12 text-center">S.No</th>
                      <th className="py-2.5 px-3 w-[104px] lg:w-[116px] whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-3 w-[155px] lg:w-[20%]">Company Name</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 w-[104px] lg:w-[11%] whitespace-nowrap">Type</th>
                      <th className="py-2.5 px-3 w-[112px] lg:w-[13%] text-right whitespace-nowrap">Amount</th>
                      <th className="py-2.5 px-2.5 w-[100px] text-center whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#252525] text-white">
                    {entries.map((entry, idx) => {
                      const displayPerson = entry.person === 'Deepak' ? 'Incoming' : entry.person === 'Elumugam' ? 'Outgoing' : (entry.person || 'Incoming');
                      const displayCompanyName = resolveFinanceCompanyName(entry, displayPerson);
                      return (
                        <tr key={entry.id} className="transition-colors hover:bg-black/60 align-middle">
                          <td className="py-2.5 px-2.5 text-center text-[#BDBDBD]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                            {formatDateString(entry.date)}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-xs text-white break-words">
                            {displayCompanyName}
                          </td>
                          <td className="py-2.5 px-3 text-[#BDBDBD] break-words">
                            {entry.description || '--'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                            <span className={cn(
                              "inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                              displayPerson === 'Incoming'
                                ? "bg-emerald-500/15 text-emerald-400"
                                : displayPerson === 'Outgoing'
                                ? "bg-rose-500/15 text-rose-400"
                                : "bg-[#00E5F0]/15 text-[#00E5F0]"
                            )}>
                              {displayPerson}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-xs text-[#00E5F0] whitespace-nowrap">
                            {formatCurrency(Number(entry.amount))}
                          </td>
                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              {enableOutgoingCompanyName && (
                                <button
                                  onClick={() => setViewingEntry(entry)}
                                  className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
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
                                    className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                                    aria-label="Edit entry"
                                    title="Edit entry"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>

                                  {/* Delete Button */}
                                  <button
                                    onClick={() => setDeletingEntry(entry)}
                                    className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 transition-colors cursor-pointer"
                                    aria-label="Delete entry"
                                    title="Delete entry"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] font-medium text-[#BDBDBD] uppercase tracking-wider">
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
              <div className="block md:hidden w-full min-w-0 space-y-2 max-h-[65vh] overflow-y-auto">
                {entries.map((entry) => {
                  const displayPerson = entry.person === 'Deepak' ? 'Incoming' : entry.person === 'Elumugam' ? 'Outgoing' : (entry.person || 'Incoming');
                  const displayCompanyName = resolveFinanceCompanyName(entry, displayPerson);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl bg-black p-3 space-y-1.5 border border-[#252525] text-xs hover:border-[#00E5F0] transition-colors"
                    >
                      {/* 1. Date (DD/MM) & Action Buttons */}
                      <div className="flex items-center justify-between text-[11px] text-[#BDBDBD]">
                        <span className="inline-block rounded bg-[#0D0D0D] border border-[#252525] px-2 py-0.5 text-[10px] text-[#00E5F0] font-mono">
                          {formatMobileDateString(entry.date)}
                        </span>
                        <div className="flex items-center gap-1">
                          {/* View Button */}
                          <button
                            onClick={() => setViewingEntry(entry)}
                            className="rounded p-1 bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] cursor-pointer"
                            title="View entry details"
                          >
                            <Eye className="h-3 w-3" />
                          </button>

                          {(!entry.created_by || entry.created_by === user?.id || isAdmin) && (
                            <>
                              <button
                                onClick={() => handleOpenEdit(entry)}
                                className="rounded p-1 bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] cursor-pointer"
                                title="Edit entry"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => setDeletingEntry(entry)}
                                className="rounded p-1 bg-[#0D0D0D] border border-[#252525] text-red-400 cursor-pointer"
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
                        <div className="font-semibold text-xs text-white break-words">
                          {displayCompanyName}
                        </div>
                      )}

                      {/* 3. Amount */}
                      <div className="text-sm font-semibold text-[#00E5F0]">
                        {formatCurrency(Number(entry.amount))}
                      </div>

                      {/* 4. Type & Description */}
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#BDBDBD] pt-1 border-t border-[#252525]">
                        <span className={cn(
                          "inline-block shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                          displayPerson === 'Incoming'
                            ? "bg-emerald-500/15 text-emerald-400"
                            : displayPerson === 'Outgoing'
                            ? "bg-rose-500/15 text-rose-400"
                            : "bg-[#00E5F0]/15 text-[#00E5F0]"
                        )}>
                          {displayPerson}
                        </span>
                        {entry.description && (
                          <span className="text-[10px] text-[#BDBDBD] truncate min-w-0 flex-1 text-right">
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
            <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
                <h3 className="text-sm font-semibold text-white">MID Finance Details</h3>
                <button
                  onClick={() => setViewingEntry(null)}
                  className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-white">
                <div className="p-2.5 rounded-lg bg-black border border-[#252525] flex items-center justify-between">
                  <span className="text-[#BDBDBD] uppercase tracking-wider text-[10px]">Date</span>
                  <span className="text-xs font-medium text-white">{formatDateString(viewingEntry.date)}</span>
                </div>

                {resolveFinanceCompanyName(
                  viewingEntry,
                  viewingEntry.person === 'Deepak'
                    ? 'Incoming'
                    : viewingEntry.person === 'Elumugam'
                      ? 'Outgoing'
                      : viewingEntry.person || 'Incoming'
                ) !== '—' && (
                  <div className="p-2.5 rounded-lg bg-black border border-[#252525] flex items-center justify-between">
                    <span className="text-[#BDBDBD] uppercase tracking-wider text-[10px]">Company Name</span>
                    <span className="text-xs font-semibold text-[#00E5F0] truncate max-w-[200px]">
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

                <div className="p-2.5 rounded-lg bg-black border border-[#252525] flex items-center justify-between">
                  <span className="text-[#BDBDBD] uppercase tracking-wider text-[10px]">Type</span>
                  <span className="text-xs font-medium text-white">
                    {viewingEntry.person === 'Deepak' ? 'Incoming' : viewingEntry.person === 'Elumugam' ? 'Outgoing' : (viewingEntry.person || 'Incoming')}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg bg-black border border-[#252525] space-y-1">
                  <span className="text-[#BDBDBD] uppercase tracking-wider text-[10px] block">Description</span>
                  <p className="text-xs text-white whitespace-pre-wrap leading-relaxed">
                    {viewingEntry.description?.trim() || 'No description provided.'}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-black border border-[#00E5F0]/40 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-white">Total Amount</span>
                  <span className="text-sm font-semibold text-[#00E5F0]">{formatCurrency(Number(viewingEntry.amount))}</span>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-[#252525]">
                <button
                  onClick={() => setViewingEntry(null)}
                  className="rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-4 py-1.5 text-xs font-medium cursor-pointer transition-colors"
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
              className="absolute inset-0 bg-black/75"
              onClick={() => {
                if (createMutation.isPending || updateMutation.isPending) return;
                setAddModalOpen(false);
                setEditingEntry(null);
              }}
            />
            <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
                <h3 className="text-sm font-semibold text-white">
                  {editingEntry ? 'Edit MID Finance Entry' : 'Add MID Finance Entry'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (createMutation.isPending || updateMutation.isPending) return;
                    setAddModalOpen(false);
                    setEditingEntry(null);
                  }}
                  className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleFormSubmit} className="space-y-3 text-xs">
                {/* 1. Type (Toggle Button) */}
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Type *
                  </label>
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-black border border-[#252525] p-1">
                    <button
                      type="button"
                      id="mid-finance-type-incoming"
                      onClick={() => {
                        if (companyError) setCompanyError(null);
                        setFormData({ ...formData, person: 'Incoming' });
                      }}
                      className={cn(
                        'w-full py-2 px-3 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer',
                        formData.person === 'Incoming'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/40'
                          : 'text-[#BDBDBD] hover:text-white'
                      )}
                    >
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          formData.person === 'Incoming' ? 'bg-emerald-400' : 'bg-[#BDBDBD]/40'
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
                        'w-full py-2 px-3 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer',
                        formData.person === 'Outgoing'
                          ? 'bg-rose-500/15 text-rose-400 border border-rose-500/40'
                          : 'text-[#BDBDBD] hover:text-white'
                      )}
                    >
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          formData.person === 'Outgoing' ? 'bg-rose-400' : 'bg-[#BDBDBD]/40'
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
                      className="mb-1 block text-[#BDBDBD] font-medium"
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
                        'w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none',
                        companyError && 'border-rose-500/70'
                      )}
                    />
                    {companyError && (
                      <p className="mt-1 text-[11px] text-rose-400">{companyError}</p>
                    )}
                  </div>
                )}

                {/* 3. Date */}
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Date *
                  </label>
                  <input
                    type="date"
                    id="mid-finance-date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                {/* 4. Description */}
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Description
                  </label>
                  <input
                    type="text"
                    id="mid-finance-description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Short explanation of entry (optional)"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>

                {/* 5. Amount Inputs */}
                {formData.person === 'Outgoing' ? (
                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-[#BDBDBD] font-medium">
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
                        className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                    <div className="rounded-lg bg-black p-2.5 flex items-center justify-between text-xs font-semibold text-[#00E5F0] border border-[#252525]">
                      <span className="uppercase tracking-wider text-[11px] text-[#BDBDBD]">Total</span>
                      <span className="text-sm">{formatCurrency(parseFloat(formData.outgoingAmount || formData.amount) || 0)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-[#BDBDBD] font-medium">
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
                        className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                    <div className="rounded-lg bg-black p-2.5 flex items-center justify-between text-xs font-semibold text-[#00E5F0] border border-[#252525]">
                      <span className="uppercase tracking-wider text-[11px] text-[#BDBDBD]">Total</span>
                      <span className="text-sm">{formatCurrency(parseFloat(formData.incomingAmount || formData.amount) || 0)}</span>
                    </div>
                  </div>
                )}

                {/* Buttons */}
                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddModalOpen(false);
                      setEditingEntry(null);
                    }}
                    className="flex-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-2 text-xs font-medium cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="flex-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    {createMutation.isPending || updateMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mx-auto" />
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
              className="absolute inset-0 bg-black/75"
              onClick={() => !isExporting && setExportModalOpen(false)}
            />
            <div className="relative w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
                <h3 className="text-sm font-semibold text-white">Export MID Finance Data</h3>
                {!isExporting && (
                  <button
                    onClick={() => setExportModalOpen(false)}
                    className="text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>

              {/* Selection Mode: Date Range vs All Data */}
              <div className="space-y-2.5">
                <label className="block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">
                  Select Export Range
                </label>

                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-black border border-[#252525] p-1">
                  <button
                    type="button"
                    onClick={() => setExportMode('range')}
                    className={cn(
                      'py-1.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer text-center',
                      exportMode === 'range'
                        ? 'bg-[#00E5F0] text-black'
                        : 'text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    Select Date Range
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportMode('all')}
                    className={cn(
                      'py-1.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer text-center',
                      exportMode === 'all'
                        ? 'bg-[#00E5F0] text-black'
                        : 'text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    All Data
                  </button>
                </div>

                {/* Date Inputs when Date Range Mode selected */}
                {exportMode === 'range' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#BDBDBD]">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={exportStartDate}
                        onChange={(e) => setExportStartDate(e.target.value)}
                        className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#BDBDBD]">
                        End Date
                      </label>
                      <input
                        type="date"
                        value={exportEndDate}
                        onChange={(e) => setExportEndDate(e.target.value)}
                        className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <p className="text-xs text-[#BDBDBD] pt-1 border-t border-[#252525]">
                Select export format:
              </p>

              <div className="space-y-2">
                {/* PDF Option */}
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleExportPdf}
                  className={cn(
                    'w-full flex items-center justify-between p-3 rounded-lg bg-black border border-[#252525] text-left transition-colors cursor-pointer hover:border-[#00E5F0]',
                    isExporting === 'pdf' && 'opacity-75 cursor-wait'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-red-400" />
                    <div>
                      <h4 className="text-xs font-semibold text-white">PDF Document</h4>
                      <p className="text-[10px] text-[#BDBDBD]">Formatted PDF report (.pdf)</p>
                    </div>
                  </div>
                  {isExporting === 'pdf' ? (
                    <span className="text-xs font-medium text-[#00E5F0] flex items-center gap-1">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating...
                    </span>
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[#BDBDBD]" />
                  )}
                </button>

                {/* JPG Option */}
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleExportJpg}
                  className={cn(
                    'w-full flex items-center justify-between p-3 rounded-lg bg-black border border-[#252525] text-left transition-colors cursor-pointer hover:border-[#00E5F0]',
                    isExporting === 'jpg' && 'opacity-75 cursor-wait'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <ImageIcon className="h-4 w-4 text-[#00E5F0]" />
                    <div>
                      <h4 className="text-xs font-semibold text-white">JPG Image</h4>
                      <p className="text-[10px] text-[#BDBDBD]">High-resolution image (.jpg)</p>
                    </div>
                  </div>
                  {isExporting === 'jpg' ? (
                    <span className="text-xs font-medium text-[#00E5F0] flex items-center gap-1">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating...
                    </span>
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[#BDBDBD]" />
                  )}
                </button>

                {/* DOCX Option */}
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleExportDocx}
                  className={cn(
                    'w-full flex items-center justify-between p-3 rounded-lg bg-black border border-[#252525] text-left transition-colors cursor-pointer hover:border-[#00E5F0]',
                    isExporting === 'docx' && 'opacity-75 cursor-wait'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                    <div>
                      <h4 className="text-xs font-semibold text-white">Document (DOCX)</h4>
                      <p className="text-[10px] text-[#BDBDBD]">Editable Word document (.docx)</p>
                    </div>
                  </div>
                  {isExporting === 'docx' ? (
                    <span className="text-xs font-medium text-[#00E5F0] flex items-center gap-1">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating...
                    </span>
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[#BDBDBD]" />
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
