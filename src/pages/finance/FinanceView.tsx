import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getFinanceEntries,
  createFinanceEntry,
  updateFinanceEntry,
  deleteFinanceEntry,
  getFinanceCategories,
  addFinanceCategory,
  deleteFinanceCategory,
  getFinanceItems,
  addFinanceItem,
  deleteFinanceItem,
  subscribeToFinanceChange,
  FINANCE_PERSON_ROLES,
  calculateFinanceExpenseSummary,
} from '@/services/financeService';
import type { FinanceEntry } from '@/services/financeService';
import { getActiveTasks } from '@/services/taskService';
import type { TaskItem } from '@/services/taskService';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAdmin } from '@/hooks/useAdmin';
import { useFinanceAccess } from '@/hooks/useFinanceAccess';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Header } from '@/components/Header';
import { useAppLayout } from '@/layouts/AppLayout';
import { cn } from '@/lib/utils';
import {
  exportToPdf,
  exportToJpg,
  exportToDocx,
} from '@/utils/exportService';
import {
  Plus,
  Lock,
  Search,
  Filter,
  Pencil,
  Trash2,
  ArrowLeft,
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
  Mail,
  ArrowRightLeft,
} from 'lucide-react';
import { toast } from 'sonner';

const FinanceEmailTemplateModal = lazy(() =>
  import('./FinanceEmailTemplateModal').then((m) => ({
    default: m.FinanceEmailTemplateModal,
  }))
);

interface FinanceViewProps {
  task?: TaskItem;
}

export function FinanceView({ task }: FinanceViewProps) {
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const { canAddEntry } = useFinanceAccess();
  const { sidebarOpen, toggleSidebar, hasSidebar } = useAppLayout();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [navigatingToMid, setNavigatingToMid] = useState(false);

  const handleNavigateFinanceToMid = async () => {
    if (navigatingToMid) return;
    setNavigatingToMid(true);
    try {
      const tasks = await queryClient.fetchQuery({
        queryKey: ['activeTasks'],
        queryFn: getActiveTasks,
        staleTime: 1000 * 60,
      });
      const midTask = tasks.find((t) => {
        const lower = t.name.trim().toLowerCase();
        return lower.replace(/\s+/g, '') === 'middata' || lower === 'mid data';
      });
      if (!midTask) {
        toast.error('MID DATA task is not available for your account.');
        return;
      }
      navigate(`/tasks/${midTask.id}?section=finance`);
    } catch {
      toast.error('Unable to open MID DATA Finance section.');
    } finally {
      setNavigatingToMid(false);
    }
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FinanceEntry | null>(null);
  const [viewingEntry, setViewingEntry] = useState<FinanceEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<FinanceEntry | null>(null);
  const [financeMoreOpen, setFinanceMoreOpen] = useState(false);

  // Category State & Modals
  const [addCategoryModalOpen, setAddCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [deletingCategoryName, setDeletingCategoryName] = useState<string | null>(null);

  // Item State & Modals
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [deletingItemName, setDeletingItemName] = useState<string | null>(null);

  // Query Categories
  const { data: categories = ['Software', 'Document', 'ID Card', 'Seal', 'PAN'] } = useQuery({
    queryKey: ['financeCategories'],
    queryFn: getFinanceCategories,
    staleTime: 1000 * 60 * 5,
  });

  // Form State
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    item: '',
    category: 'Software',
    description: '',
    person: 'Deepak',
    amount: '',
    elumugamAmount: '',
    deepakAmount: '',
    midAmount: '',
  });

  // Query Items for selected Form Category
  const { data: categoryItems = [] } = useQuery({
    queryKey: ['financeItems', formData.category],
    queryFn: () => getFinanceItems(formData.category),
    enabled: !!formData.category,
    staleTime: 1000 * 60 * 5,
  });

  // Auto-set default item when items load or category changes
  useEffect(() => {
    if (categoryItems.length > 0) {
      if (!formData.item || !categoryItems.includes(formData.item)) {
        setFormData((prev) => ({ ...prev, item: categoryItems[0] }));
      }
    } else {
      setFormData((prev) => ({ ...prev, item: '' }));
    }
  }, [formData.category, categoryItems]);

  useEffect(() => {
    const unsubscribe = subscribeToFinanceChange(() => {
      queryClient.invalidateQueries({ queryKey: ['financeEntries'] });
    });
    return () => unsubscribe();
  }, [queryClient]);

  // Category Mutations
  const addCategoryMutation = useMutation({
    mutationFn: (name: string) => addFinanceCategory(name),
    onSuccess: (updatedCategories, variables) => {
      queryClient.invalidateQueries({ queryKey: ['financeCategories'] });
      setFormData((prev) => ({ ...prev, category: variables.trim() }));
      setAddCategoryModalOpen(false);
      setNewCategoryName('');
      toast.success(`Category "${variables.trim()}" added successfully`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to add category');
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (catName: string) => deleteFinanceCategory(catName),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['financeCategories'] });
      setDeletingCategoryName(null);
      if (selectedCategory === variables) {
        setSelectedCategory('All');
      }
      if (formData.category === variables) {
        setFormData((prev) => ({ ...prev, category: 'Software' }));
      }
      toast.success(`Category "${variables}" deleted successfully`);
    },
    onError: () => toast.error('Failed to delete category'),
  });

  // Item Mutations
  const addItemMutation = useMutation({
    mutationFn: (name: string) => addFinanceItem(formData.category, name),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['financeItems', formData.category] });
      setFormData((prev) => ({ ...prev, item: variables.trim() }));
      setAddItemModalOpen(false);
      setNewItemName('');
      toast.success(`Item "${variables.trim()}" added to ${formData.category}`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to add item');
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (itemName: string) => deleteFinanceItem(formData.category, itemName),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['financeItems', formData.category] });
      setDeletingItemName(null);
      toast.success(`Item "${variables}" deleted successfully`);
    },
    onError: () => toast.error('Failed to delete item'),
  });

  const taskId = task?.id || 'finance';

  // Query Finance entries from Supabase
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['financeEntries', taskId, searchQuery, selectedCategory],
    queryFn: () => getFinanceEntries(taskId, searchQuery, selectedCategory),
    staleTime: 1000 * 30,
  });

  const [expenseCardOpen, setExpenseCardOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [emailTemplateOpen, setEmailTemplateOpen] = useState(false);
  const [isExporting, setIsExporting] = useState<'pdf' | 'jpg' | 'docx' | null>(null);

  // Date Range Export State
  const [exportMode, setExportMode] = useState<'range' | 'all'>('all');
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');

  const getFilteredExportData = async () => {
    // Retrieve complete stored finance dataset for taskId from database (bypassing UI search/category filter)
    let allStoredEntries: FinanceEntry[] = [];
    try {
      allStoredEntries = await getFinanceEntries(taskId, '', 'All');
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

    // Recalculate summary totals for the exported dataset
    const summary = calculateFinanceExpenseSummary(exportEntries);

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

  // Calculate Expense amounts separately for Deepak, Elumugam, MID, and combined role subtotals
  const {
    deepakTotal: expenseDeepakTotal,
    elumugamTotal: expenseElumugamTotal,
    midTotal: expenseMidTotal,
    deepakMidTotal: expenseDeepakMidTotal,
    elumugamMidTotal: expenseElumugamMidTotal,
    overallTotal: expenseOverallTotal,
  } = useMemo(() => calculateFinanceExpenseSummary(entries), [entries]);

  // Entry Mutations
  const createMutation = useMutation({
    mutationFn: (newEntry: Omit<FinanceEntry, 'id' | 'created_at' | 'updated_at'>) =>
      createFinanceEntry(newEntry),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financeEntries'] });
      setAddModalOpen(false);
      resetForm();
      toast.success('Finance entry added successfully');
    },
    onError: () => toast.error('Failed to add finance entry'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<FinanceEntry> }) =>
      updateFinanceEntry(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financeEntries'] });
      setEditingEntry(null);
      resetForm();
      toast.success('Finance entry updated successfully');
    },
    onError: () => toast.error('Failed to update finance entry'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFinanceEntry(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financeEntries'] });
      setDeletingEntry(null);
      toast.success('Finance entry deleted successfully');
    },
    onError: () => toast.error('Failed to delete finance entry'),
  });

  const resetForm = () => {
    const defaultCat = 'Software';
    const defaultItems = categoryItems.length > 0 ? categoryItems : ['Renewal (KVM1) VPS'];
    setFormData({
      date: new Date().toISOString().split('T')[0],
      item: defaultItems[0] || 'Renewal (KVM1) VPS',
      category: defaultCat,
      description: '',
      person: 'Deepak',
      amount: '',
      elumugamAmount: '',
      deepakAmount: '',
      midAmount: '',
    });
  };

  const handleOpenAdd = () => {
    if (!canAddEntry) {
      toast.error('Finance entry access is locked by administrator.');
      return;
    }
    resetForm();
    setAddModalOpen(true);
  };

  const handleOpenEdit = (entry: FinanceEntry) => {
    setEditingEntry(entry);
    setFormData({
      date: entry.date,
      item: entry.item,
      category: entry.category || 'Software',
      description: entry.description || '',
      person: entry.person || 'Deepak',
      amount: String(entry.amount || ''),
      elumugamAmount: entry.elumugam_amount != null ? String(entry.elumugam_amount) : '',
      deepakAmount: entry.deepak_amount != null ? String(entry.deepak_amount) : '',
      midAmount: entry.mid_amount != null ? String(entry.mid_amount) : '',
    });
  };

  const isBothPersons = formData.person === 'Elumugam+Deepak' || formData.person === 'Elumugam + Deepak';
  const isMidOnly = formData.person === 'MID';
  const isDeepakMid = formData.person === 'Deepak + MID';
  const isElumugamMid = formData.person === 'Elumugam + MID';

  const handlePersonChange = (nextPerson: string) => {
    setFormData((prev) => ({
      ...prev,
      person: nextPerson,
    }));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry && !canAddEntry) {
      toast.error('Finance entry access is locked by administrator.');
      return;
    }
    if (!formData.item.trim() || !formData.person.trim()) {
      toast.error('Please fill in all required fields');
      return;
    }

    let finalTotal = 0;
    let finalElumugamAmt: number | null = null;
    let finalDeepakAmt: number | null = null;
    let finalMidAmt: number | null = null;

    if (isBothPersons) {
      if (!formData.elumugamAmount || !formData.deepakAmount) {
        toast.error('Please enter both Elumugam and Deepak amounts.');
        return;
      }
      const eVal = parseFloat(formData.elumugamAmount);
      const dVal = parseFloat(formData.deepakAmount);
      if (isNaN(eVal) || eVal < 0 || isNaN(dVal) || dVal < 0) {
        toast.error('Please enter valid non-negative amounts.');
        return;
      }
      finalElumugamAmt = eVal;
      finalDeepakAmt = dVal;
      finalTotal = eVal + dVal;
    } else if (isDeepakMid) {
      if (formData.deepakAmount === '' || formData.midAmount === '') {
        toast.error('Please enter both Deepak Amount and MID Amount.');
        return;
      }
      const dVal = parseFloat(formData.deepakAmount);
      const mVal = parseFloat(formData.midAmount);
      if (isNaN(dVal) || dVal < 0 || isNaN(mVal) || mVal < 0) {
        toast.error('Please enter valid non-negative amounts.');
        return;
      }
      finalDeepakAmt = dVal;
      finalMidAmt = mVal;
      finalElumugamAmt = null;
      finalTotal = Number((dVal + mVal).toFixed(2));
    } else if (isElumugamMid) {
      if (formData.elumugamAmount === '' || formData.midAmount === '') {
        toast.error('Please enter both Elumugam Amount and MID Amount.');
        return;
      }
      const eVal = parseFloat(formData.elumugamAmount);
      const mVal = parseFloat(formData.midAmount);
      if (isNaN(eVal) || eVal < 0 || isNaN(mVal) || mVal < 0) {
        toast.error('Please enter valid non-negative amounts.');
        return;
      }
      finalElumugamAmt = eVal;
      finalMidAmt = mVal;
      finalDeepakAmt = null;
      finalTotal = Number((eVal + mVal).toFixed(2));
    } else if (isMidOnly) {
      const rawMid = formData.midAmount !== '' ? formData.midAmount : formData.amount;
      const val = parseFloat(rawMid);
      if (rawMid.trim() === '' || isNaN(val) || val < 0) {
        toast.error('Please enter a valid non-negative MID amount.');
        return;
      }
      finalMidAmt = val;
      finalElumugamAmt = null;
      finalDeepakAmt = null;
      finalTotal = val;
    } else if (formData.person === 'Elumugam') {
      const val = parseFloat(formData.elumugamAmount || formData.amount);
      if (isNaN(val) || val < 0) {
        toast.error('Please enter a valid amount.');
        return;
      }
      finalElumugamAmt = val;
      finalTotal = val;
    } else {
      const val = parseFloat(formData.deepakAmount || formData.amount);
      if (isNaN(val) || val < 0) {
        toast.error('Please enter a valid amount.');
        return;
      }
      finalDeepakAmt = val;
      finalTotal = val;
    }

    if (editingEntry) {
      updateMutation.mutate({
        id: editingEntry.id,
        updates: {
          date: formData.date,
          item: formData.item.trim(),
          category: formData.category,
          description: formData.description.trim(),
          person: formData.person.trim(),
          amount: finalTotal,
          elumugam_amount: finalElumugamAmt,
          deepak_amount: finalDeepakAmt,
          mid_amount: finalMidAmt,
        },
      });
    } else {
      createMutation.mutate({
        task_id: taskId,
        date: formData.date,
        item: formData.item.trim(),
        category: formData.category,
        description: formData.description.trim(),
        person: formData.person.trim(),
        amount: finalTotal,
        elumugam_amount: finalElumugamAmt,
        deepak_amount: finalDeepakAmt,
        mid_amount: finalMidAmt,
        created_by: user?.id,
      });
    }
  };

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      toast.error('Category name cannot be empty');
      return;
    }
    const isDuplicate = categories.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      toast.error('Category already exists.');
      return;
    }
    addCategoryMutation.mutate(trimmed);
  };

  const handleAddItemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed) {
      toast.error('Item name cannot be empty');
      return;
    }
    const isDuplicate = categoryItems.some((i) => i.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      toast.error('Item already exists in this category.');
      return;
    }
    addItemMutation.mutate(trimmed);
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

  const numAmount = parseFloat(formData.amount) || 0;
  const isSplitPerson = formData.person === 'Elumugam + Deepak';
  const splitAmountHalf = numAmount / 2;

  return (
    <div className="flex flex-col min-h-screen w-full min-w-0">
      <Header onLogoClick={hasSidebar ? toggleSidebar : undefined} sidebarOpen={sidebarOpen} />
      <div className="flex-1 min-w-0 space-y-3.5 px-2.5 py-3 sm:px-4 sm:py-4 w-full">
      {/* Mobile-Only Header & Controls (< md) */}
      <div className="block md:hidden space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-base font-semibold tracking-tight text-[var(--color-text-primary)]">
            Finance
          </h1>

          <button
            type="button"
            onClick={handleNavigateFinanceToMid}
            disabled={navigatingToMid}
            className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            title="Switch to MID DATA Finance section"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            <span>Finance to MID</span>
          </button>
        </div>

        {/* Row 1: Search Bar (flex: 1) + More (⋮) */}
        <div className="flex items-center gap-2 w-full">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full rounded-lg neu-input py-1.5 pl-8 pr-2.5 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
            />
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setFinanceMoreOpen((prev) => !prev)}
              className="flex h-8 w-8 items-center justify-center rounded-lg neu-btn text-[var(--color-primary)] cursor-pointer"
              title="More options"
              aria-label="More options"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {financeMoreOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-40 z-50 rounded-xl neu-dropdown p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFinanceMoreOpen(false);
                    setExpenseCardOpen((prev) => !prev);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10"
                >
                  <Receipt className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  <span>Expense</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFinanceMoreOpen(false);
                    setExportModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-primary)]/10"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  <span>Export</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setFinanceMoreOpen(false);
                      setEmailTemplateOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-primary)]/10"
                  >
                    <Mail className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    <span>Email Template</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Total + Category + Add Entry */}
        <div className="flex items-center justify-between gap-1.5 w-full">
          <div className="flex items-center gap-1 rounded-lg neu-card px-2 py-1 text-xs shrink-0">
            <span className="text-[var(--color-text-secondary)] uppercase text-[10px]">Total</span>
            <span className="text-xs font-semibold text-[var(--color-primary)]">{formatCurrency(expenseOverallTotal)}</span>
          </div>

          <div className="flex items-center gap-1 neu-input rounded-lg px-1.5 py-1 shrink-0 max-w-[110px]">
            <Filter className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent py-0.5 pr-1 text-[11px] font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer truncate w-full"
            >
              <option value="All">All</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {canAddEntry ? (
            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-1 rounded-lg neu-btn-primary px-2.5 py-1 text-xs font-semibold text-black shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Entry</span>
            </button>
          ) : (
            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-1 rounded-lg neu-btn px-2.5 py-1 text-xs font-medium text-[var(--color-text-secondary)] opacity-60 cursor-not-allowed shrink-0"
              title="Finance entry access is locked by administrator"
            >
              <Lock className="h-3 w-3 text-[var(--color-text-secondary)]" />
              <span>Add Entry</span>
            </button>
          )}
        </div>
      </div>

      {/* Desktop-Only Header & Top Controls */}
      <div className="hidden md:flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">Finance</h1>

          <button
            type="button"
            onClick={handleNavigateFinanceToMid}
            disabled={navigatingToMid}
            className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            title="Switch to MID DATA Finance section"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            <span>Finance to MID</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full rounded-lg neu-input py-2 pl-8 pr-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 rounded-lg neu-card px-3 py-1.5 text-xs">
            <span className="text-[var(--color-text-secondary)] uppercase text-[11px]">Total</span>
            <span className="text-sm font-semibold text-[var(--color-primary)]">{formatCurrency(expenseOverallTotal)}</span>
          </div>

          <button
            type="button"
            onClick={() => setExpenseCardOpen((prev) => !prev)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
              expenseCardOpen
                ? 'neu-pressed text-[var(--color-primary)] border-[var(--color-primary)]'
                : 'neu-btn text-[var(--color-text-primary)]'
            )}
            title="Toggle Expense summary card"
          >
            <Receipt className="h-3.5 w-3.5 text-[var(--color-primary)]" />
            <span>Expense</span>
          </button>

          <div className="flex items-center gap-1.5 neu-input rounded-lg px-2 py-1.5">
            <Filter className="h-3.5 w-3.5 text-[var(--color-primary)]" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent py-0.5 pr-1 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
            >
              <option value="All">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {selectedCategory !== 'All' && (
              <button
                type="button"
                onClick={() => setDeletingCategoryName(selectedCategory)}
                className="p-0.5 rounded hover:bg-red-500/10 text-red-400 transition-colors cursor-pointer"
                title={`Delete ${selectedCategory} category`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {canAddEntry ? (
            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-3.5 py-2 text-xs font-semibold text-black cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Entry</span>
            </button>
          ) : (
            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-1.5 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-secondary)] opacity-60 cursor-not-allowed"
              title="Finance entry access is locked by administrator"
            >
              <Lock className="h-3.5 w-3.5 text-[var(--color-text-secondary)]" />
              <span>Add Entry</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
            title="Export Finance Data"
          >
            <Download className="h-3.5 w-3.5 text-[var(--color-primary)]" />
            <span>Export</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setEmailTemplateOpen(true)}
              className="flex items-center gap-1.5 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
              title="Email Report Template & Schedule"
            >
              <Mail className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              <span>Email Template</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Expense Summary Card */}
      {expenseCardOpen && (
        <div className="rounded-xl neu-card p-4 border border-[var(--color-primary)]/30 space-y-2.5">
          <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[var(--color-primary)]" />
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Expense Summary</h3>
            </div>
            <button
              onClick={() => setExpenseCardOpen(false)}
              className="text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="space-y-1.5 text-xs text-[var(--color-text-secondary)]">
            <div className="flex items-center justify-between p-2 rounded-lg neu-pressed">
              <span className="uppercase tracking-wider text-[11px]">Deepak Amount</span>
              <span className="text-xs font-semibold text-[var(--color-text-primary)]">{formatCurrency(expenseDeepakTotal)}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg neu-pressed">
              <span className="uppercase tracking-wider text-[11px]">Elumugam Amount</span>
              <span className="text-xs font-semibold text-[var(--color-text-primary)]">{formatCurrency(expenseElumugamTotal)}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg neu-pressed">
              <span className="uppercase tracking-wider text-[11px]">MID Amount</span>
              <span className="text-xs font-semibold text-[var(--color-text-primary)]">{formatCurrency(expenseMidTotal)}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center justify-between p-2 rounded-lg neu-pressed">
                <span className="uppercase tracking-wider text-[11px]">Deepak + MID Total</span>
                <span className="text-xs font-semibold text-[var(--color-text-primary)]">{formatCurrency(expenseDeepakMidTotal)}</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-lg neu-pressed">
                <span className="uppercase tracking-wider text-[11px]">Elumugam + MID Total</span>
                <span className="text-xs font-semibold text-[var(--color-text-primary)]">{formatCurrency(expenseElumugamMidTotal)}</span>
              </div>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-lg neu-pressed border border-[var(--color-primary)]/40 bg-[var(--color-primary)]/10">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-primary)]">Total Amount</span>
              <span className="text-sm font-semibold text-[var(--color-primary)]">{formatCurrency(expenseOverallTotal)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Finance Table Container */}
      <div
        className={cn(
          'neu-table-container w-full min-w-0',
          isLoading || entries.length === 0 ? 'p-3 md:p-4' : 'p-2.5 md:p-0'
        )}
      >
        {isLoading ? (
          <div className="flex h-40 w-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-xl neu-pressed p-8 text-center flex flex-col items-center justify-center min-h-[180px]">
            <IndianRupee className="mb-2 h-7 w-7 text-[var(--color-primary)]" />
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">No finance entries yet</h3>
            <p className="mt-1 text-xs text-[var(--color-text-secondary)] max-w-sm">
              Add your first finance entry to start tracking expenses.
            </p>
            <button
              onClick={handleOpenAdd}
              className="mt-4 flex items-center gap-1.5 rounded-lg neu-btn-primary px-3.5 py-2 text-xs font-semibold text-black cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Entry</span>
            </button>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Full-Width Table */}
            <div className="hidden md:block w-full overflow-x-auto">
              <table className="w-full min-w-[780px] lg:min-w-full table-fixed text-left text-xs neu-table border-collapse">
                <thead>
                  <tr className="text-[var(--color-text-tertiary)] uppercase tracking-wider font-semibold text-[11px] border-b border-[var(--color-border-light)]">
                    <th className="py-2.5 px-2.5 w-12 text-center">S.No</th>
                    <th className="py-2.5 px-3 w-[104px] lg:w-[118px] whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-3 w-[130px] lg:w-[16%]">Item</th>
                    <th className="py-2.5 px-3 w-[112px] lg:w-[12%]">Category</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 w-[124px] lg:w-[14%]">Person</th>
                    <th className="py-2.5 px-3 w-[108px] lg:w-[12%] text-right whitespace-nowrap">Amount</th>
                    <th className="py-2.5 px-2.5 w-[88px] text-center whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-light)] text-[var(--color-text-primary)]">
                  {entries.map((entry, idx) => (
                    <tr key={entry.id} className="transition-colors align-middle">
                      <td className="py-2.5 px-2.5 text-center text-[var(--color-text-tertiary)]">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--color-text-secondary)]">
                        {formatDateString(entry.date)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[var(--color-text-primary)] break-words">
                        {entry.item}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-block max-w-full truncate rounded-md neu-badge text-[11px] font-medium text-[var(--color-primary)]">
                          {entry.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--color-text-secondary)] break-words">
                        {entry.description || '--'}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--color-text-primary)] break-words">
                        {entry.person}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[var(--color-primary)] whitespace-nowrap">
                        {formatCurrency(Number(entry.amount))}
                      </td>
                      <td className="py-2 px-2.5 text-center whitespace-nowrap">
                        {(!entry.created_by || entry.created_by === user?.id || isAdmin) ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleOpenEdit(entry)}
                              className="rounded-lg p-1.5 neu-btn text-[#00E676] hover:bg-[#00E676]/10 transition-colors cursor-pointer"
                              aria-label="Edit entry"
                              title="Edit entry"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            <button
                              onClick={() => setDeletingEntry(entry)}
                              className="rounded-lg p-1.5 neu-btn text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                              aria-label="Delete entry"
                              title="Delete entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-[var(--color-text-tertiary)] uppercase tracking-wider">
                            View Only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile View Cards List */}
            <div className="block md:hidden w-full min-w-0 space-y-2 max-h-[60vh] overflow-y-auto">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl neu-card p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-[var(--color-text-secondary)]">
                    <span className="inline-block rounded-md neu-pressed px-2 py-0.5 text-[10px] text-[var(--color-primary)] font-mono">
                      {formatMobileDateString(entry.date)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setViewingEntry(entry)}
                        className="rounded-lg p-1 neu-btn text-[var(--color-primary)] cursor-pointer"
                        title="View entry details"
                      >
                        <Eye className="h-3 w-3" />
                      </button>

                      {(!entry.created_by || entry.created_by === user?.id || isAdmin) && (
                        <>
                          <button
                            onClick={() => handleOpenEdit(entry)}
                            className="rounded-lg p-1 neu-btn text-[#00E676] cursor-pointer"
                            title="Edit entry"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => setDeletingEntry(entry)}
                            className="rounded-lg p-1 neu-btn text-red-400 cursor-pointer"
                            title="Delete entry"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="font-semibold text-xs text-[var(--color-text-primary)] break-words">
                    {entry.item}
                  </div>

                  <div className="text-xs font-semibold text-[var(--color-primary)]">
                    {formatCurrency(Number(entry.amount))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--color-text-secondary)] pt-1 border-t border-[var(--color-border-light)]">
                    <span>{entry.person}</span>
                    {entry.category && (
                      <span className="text-[10px] text-[var(--color-text-tertiary)]">
                        {entry.category}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* View Finance Entry Details Read-Only Modal */}
      {viewingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-[var(--color-primary)]" />
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Finance Details</h3>
              </div>
              <button
                onClick={() => setViewingEntry(null)}
                className="p-1.5 rounded-lg neu-circle text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-[var(--color-text-primary)]">
              <div className="p-2.5 rounded-lg neu-pressed flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px]">Date</span>
                <span className="text-xs font-medium text-[var(--color-text-primary)]">{formatDateString(viewingEntry.date)}</span>
              </div>

              <div className="p-2.5 rounded-lg neu-pressed flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px]">Item</span>
                <span className="text-xs font-semibold text-[var(--color-primary)] truncate max-w-[200px]">{viewingEntry.item}</span>
              </div>

              <div className="p-2.5 rounded-lg neu-pressed flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px]">Category</span>
                <span className="inline-block rounded-md neu-badge text-[11px] font-medium text-[var(--color-primary)]">
                  {viewingEntry.category || 'Software'}
                </span>
              </div>

              <div className="p-2.5 rounded-lg neu-pressed space-y-1">
                <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px] block">Description</span>
                <p className="text-xs text-[var(--color-text-primary)] whitespace-pre-wrap leading-relaxed">
                  {viewingEntry.description?.trim() || 'No description provided.'}
                </p>
              </div>

              <div className="p-2.5 rounded-lg neu-pressed flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px]">Person</span>
                <span className="text-xs font-medium text-[var(--color-text-primary)]">{viewingEntry.person}</span>
              </div>

              {(viewingEntry.person === 'Deepak + MID' || viewingEntry.person === 'Elumugam + MID') && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg neu-pressed flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px]">
                      {viewingEntry.person === 'Deepak + MID' ? 'Deepak' : 'Elumugam'}
                    </span>
                    <span className="text-xs font-semibold text-[var(--color-text-primary)]">
                      {formatCurrency(
                        Number(
                          viewingEntry.person === 'Deepak + MID'
                            ? viewingEntry.deepak_amount
                            : viewingEntry.elumugam_amount
                        ) || 0
                      )}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg neu-pressed flex items-center justify-between">
                    <span className="text-[var(--color-text-secondary)] uppercase tracking-wider text-[10px]">
                      MID
                    </span>
                    <span className="text-xs font-semibold text-[var(--color-text-primary)]">
                      {formatCurrency(Number(viewingEntry.mid_amount) || 0)}
                    </span>
                  </div>
                </div>
              )}

              <div className="p-2.5 rounded-lg neu-pressed border border-[var(--color-primary)]/40 bg-[var(--color-primary)]/10 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-primary)]">Total Amount</span>
                <span className="text-sm font-semibold text-[var(--color-primary)]">{formatCurrency(Number(viewingEntry.amount))}</span>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-[var(--color-border-light)]">
              <button
                onClick={() => setViewingEntry(null)}
                className="rounded-lg neu-btn px-4 py-1.5 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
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
              setAddModalOpen(false);
              setEditingEntry(null);
            }}
          />
          <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {editingEntry ? 'Edit Finance Entry' : 'Add Finance Entry'}
            </h3>

            <form onSubmit={handleFormSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Date *
                </label>
                <input
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  required
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Category *
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAddCategoryModalOpen(true)}
                      className="flex items-center gap-1 rounded-md neu-btn px-2 py-0.5 text-[11px] font-medium text-[var(--color-primary)] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                    {formData.category && (
                      <button
                        type="button"
                        onClick={() => setDeletingCategoryName(formData.category)}
                        className="p-1 rounded-md text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Delete selected category"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)]"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Item Name *
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAddItemModalOpen(true)}
                      className="flex items-center gap-1 rounded-md neu-btn px-2 py-0.5 text-[11px] font-medium text-[var(--color-primary)] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                    {formData.item && (
                      <button
                        type="button"
                        onClick={() => setDeletingItemName(formData.item)}
                        className="p-1 rounded-md text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Delete selected item"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                {categoryItems.length > 0 ? (
                  <select
                    value={formData.item}
                    onChange={(e) => setFormData({ ...formData, item: e.target.value })}
                    required
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)]"
                  >
                    {categoryItems.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      value={formData.item}
                      onChange={(e) => setFormData({ ...formData, item: e.target.value })}
                      placeholder="Type custom item name"
                      required
                      className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Description
                </label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Short explanation of entry"
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Person Role *
                </label>
                <select
                  value={formData.person}
                  onChange={(e) => handlePersonChange(e.target.value)}
                  required
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)]"
                >
                  {FINANCE_PERSON_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                  {!FINANCE_PERSON_ROLES.includes(
                    formData.person as (typeof FINANCE_PERSON_ROLES)[number]
                  ) && (
                    <option value={formData.person}>{formData.person}</option>
                  )}
                </select>
              </div>

              {isBothPersons ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                        Elumugam Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.elumugamAmount}
                        onChange={(e) => setFormData({ ...formData, elumugamAmount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                        Deepak Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.deepakAmount}
                        onChange={(e) => setFormData({ ...formData, deepakAmount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                      />
                    </div>
                  </div>
                  <div className="rounded-lg neu-pressed p-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                    <span className="uppercase tracking-wider">Total</span>
                    <span className="text-sm">{formatCurrency((parseFloat(formData.elumugamAmount) || 0) + (parseFloat(formData.deepakAmount) || 0))}</span>
                  </div>
                </div>
              ) : isDeepakMid ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                        1. Deepak Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.deepakAmount}
                        onChange={(e) => setFormData({ ...formData, deepakAmount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                        2. MID Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.midAmount}
                        onChange={(e) => setFormData({ ...formData, midAmount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                      />
                    </div>
                  </div>
                  <div className="rounded-lg neu-pressed p-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                    <span className="uppercase tracking-wider">Total Amount</span>
                    <span className="text-sm">
                      {formatCurrency((parseFloat(formData.deepakAmount) || 0) + (parseFloat(formData.midAmount) || 0))}
                    </span>
                  </div>
                </div>
              ) : isElumugamMid ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                        1. Elumugam Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.elumugamAmount}
                        onChange={(e) => setFormData({ ...formData, elumugamAmount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                        2. MID Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.midAmount}
                        onChange={(e) => setFormData({ ...formData, midAmount: e.target.value })}
                        placeholder="0.00"
                        required
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                      />
                    </div>
                  </div>
                  <div className="rounded-lg neu-pressed p-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                    <span className="uppercase tracking-wider">Total Amount</span>
                    <span className="text-sm">
                      {formatCurrency((parseFloat(formData.elumugamAmount) || 0) + (parseFloat(formData.midAmount) || 0))}
                    </span>
                  </div>
                </div>
              ) : isMidOnly ? (
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                      MID Amount (₹) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.midAmount}
                      onChange={(e) => setFormData({ ...formData, midAmount: e.target.value })}
                      placeholder="0.00"
                      required
                      className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                    />
                  </div>
                  <div className="rounded-lg neu-pressed p-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                    <span className="uppercase tracking-wider">Total</span>
                    <span className="text-sm">{formatCurrency(parseFloat(formData.midAmount) || 0)}</span>
                  </div>
                </div>
              ) : formData.person === 'Elumugam' ? (
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                      Elumugam Amount (₹) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.elumugamAmount || formData.amount}
                      onChange={(e) => setFormData({ ...formData, elumugamAmount: e.target.value, amount: e.target.value })}
                      placeholder="0.00"
                      required
                      className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                    />
                  </div>
                  <div className="rounded-lg neu-pressed p-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                    <span className="uppercase tracking-wider">Total</span>
                    <span className="text-sm">{formatCurrency(parseFloat(formData.elumugamAmount || formData.amount) || 0)}</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                      Deepak Amount (₹) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.deepakAmount || formData.amount}
                      onChange={(e) => setFormData({ ...formData, deepakAmount: e.target.value, amount: e.target.value })}
                      placeholder="0.00"
                      required
                      className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                    />
                  </div>
                  <div className="rounded-lg neu-pressed p-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                    <span className="uppercase tracking-wider">Total</span>
                    <span className="text-sm">{formatCurrency(parseFloat(formData.deepakAmount || formData.amount) || 0)}</span>
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setAddModalOpen(false);
                    setEditingEntry(null);
                  }}
                  className="flex-1 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="flex-1 rounded-lg neu-btn-primary px-3.5 py-2 text-xs font-semibold text-black disabled:opacity-60 cursor-pointer"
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

      {/* Add Category Modal */}
      {addCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => {
              setAddCategoryModalOpen(false);
              setNewCategoryName('');
            }}
          />
          <div className="relative w-full max-w-sm rounded-xl neu-modal p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Add Category
            </h3>
            <form onSubmit={handleAddCategorySubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Category Name
                </label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Enter category name"
                  autoFocus
                  required
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAddCategoryModalOpen(false);
                    setNewCategoryName('');
                  }}
                  className="flex-1 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addCategoryMutation.isPending || !newCategoryName.trim()}
                  className="flex-1 rounded-lg neu-btn-primary px-3.5 py-2 text-xs font-semibold text-black disabled:opacity-60 cursor-pointer"
                >
                  {addCategoryMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mx-auto" />
                  ) : (
                    'Add'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {addItemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => {
              setAddItemModalOpen(false);
              setNewItemName('');
            }}
          />
          <div className="relative w-full max-w-sm rounded-xl neu-modal p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Add Item to {formData.category}
            </h3>
            <form onSubmit={handleAddItemSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Item Name
                </label>
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Enter item name"
                  autoFocus
                  required
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAddItemModalOpen(false);
                    setNewItemName('');
                  }}
                  className="flex-1 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addItemMutation.isPending || !newItemName.trim()}
                  className="flex-1 rounded-lg neu-btn-primary px-3.5 py-2 text-xs font-semibold text-black disabled:opacity-60 cursor-pointer"
                >
                  {addItemMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mx-auto" />
                  ) : (
                    'Add Item'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Category Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingCategoryName}
        onClose={() => setDeletingCategoryName(null)}
        onConfirm={() => deletingCategoryName && deleteCategoryMutation.mutate(deletingCategoryName)}
        title="Delete category?"
        description={`Are you sure you want to delete the category "${deletingCategoryName}"? Existing finance records will not be deleted.`}
        confirmLabel="Delete"
      />

      {/* Delete Item Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingItemName}
        onClose={() => setDeletingItemName(null)}
        onConfirm={() => deletingItemName && deleteItemMutation.mutate(deletingItemName)}
        title="Delete item?"
        description={`Are you sure you want to delete the item "${deletingItemName}" from ${formData.category}? Existing finance records will not be deleted.`}
        confirmLabel="Delete"
      />

      {/* Delete Entry Confirmation Modal */}
      <ConfirmDialog
        open={!!deletingEntry}
        onClose={() => setDeletingEntry(null)}
        onConfirm={() => deletingEntry && deleteMutation.mutate(deletingEntry.id)}
        title="Delete finance entry?"
        description={`Are you sure you want to delete "${deletingEntry?.item}" (${formatCurrency(Number(deletingEntry?.amount || 0))})?`}
        confirmLabel="Delete"
      />

      {/* Export Options Modal */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => !isExporting && setExportModalOpen(false)}
          />
          <div className="relative w-full max-w-sm rounded-xl neu-modal p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-[var(--color-primary)]" />
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Export Finance Data</h3>
              </div>
              {!isExporting && (
                <button
                  onClick={() => setExportModalOpen(false)}
                  className="text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                Select Export Range
              </label>

              <div className="grid grid-cols-2 gap-1.5 rounded-lg neu-pressed p-1">
                <button
                  type="button"
                  onClick={() => setExportMode('range')}
                  className={cn(
                    'py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer text-center',
                    exportMode === 'range'
                      ? 'neu-active text-[var(--color-primary)]'
                      : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                  )}
                >
                  Date Range
                </button>
                <button
                  type="button"
                  onClick={() => setExportMode('all')}
                  className={cn(
                    'py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer text-center',
                    exportMode === 'all'
                      ? 'neu-active text-[var(--color-primary)]'
                      : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                  )}
                >
                  All Data
                </button>
              </div>

              {exportMode === 'range' && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--color-text-secondary)]">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={exportStartDate}
                      onChange={(e) => setExportStartDate(e.target.value)}
                      className="w-full rounded-lg neu-input px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--color-text-secondary)]">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={exportEndDate}
                      onChange={(e) => setExportEndDate(e.target.value)}
                      className="w-full rounded-lg neu-input px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--color-border-light)]">
              <button
                type="button"
                disabled={isExporting !== null}
                onClick={handleExportPdf}
                className={cn(
                  'w-full flex items-center justify-between p-3 rounded-lg neu-btn text-left transition-colors cursor-pointer',
                  isExporting === 'pdf' && 'neu-pressed opacity-80 cursor-wait'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-red-400 shrink-0" />
                  <span className="text-xs font-medium text-[var(--color-text-primary)]">PDF Document (.pdf)</span>
                </div>
                {isExporting === 'pdf' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-primary)]" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                )}
              </button>

              <button
                type="button"
                disabled={isExporting !== null}
                onClick={handleExportJpg}
                className={cn(
                  'w-full flex items-center justify-between p-3 rounded-lg neu-btn text-left transition-colors cursor-pointer',
                  isExporting === 'jpg' && 'neu-pressed opacity-80 cursor-wait'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <ImageIcon className="h-4 w-4 text-[var(--color-primary)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--color-text-primary)]">JPG Image (.jpg)</span>
                </div>
                {isExporting === 'jpg' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-primary)]" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                )}
              </button>

              <button
                type="button"
                disabled={isExporting !== null}
                onClick={handleExportDocx}
                className={cn(
                  'w-full flex items-center justify-between p-3 rounded-lg neu-btn text-left transition-colors cursor-pointer',
                  isExporting === 'docx' && 'neu-pressed opacity-80 cursor-wait'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="h-4 w-4 text-[#00E676] shrink-0" />
                  <span className="text-xs font-medium text-[var(--color-text-primary)]">Document (DOCX)</span>
                </div>
                {isExporting === 'docx' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-primary)]" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {isAdmin && emailTemplateOpen && (
        <Suspense fallback={null}>
          <FinanceEmailTemplateModal
            open={emailTemplateOpen}
            onClose={() => setEmailTemplateOpen(false)}
            taskId={taskId}
            entries={entries}
          />
        </Suspense>
      )}
      </div>
    </div>
  );
}
