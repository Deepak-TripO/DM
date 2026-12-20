import { useState, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type MidFinanceProject,
  updateMidFinanceProjectTotalAmount,
  updateMidFinanceProjectDetails,
  isValidMidProjectMobileNumber,
  getMidFinancePaymentSchedules,
  createMidFinancePaymentSchedule,
  updateMidFinancePaymentSchedule,
  deleteMidFinancePaymentSchedule,
  type MidFinancePaymentSchedule,
  getMidFinanceDocuments,
  uploadMidFinanceDocument,
  deleteMidFinanceDocument,
  type MidFinanceDocument,
  getMidFinanceInvoices,
  uploadMidFinanceInvoice,
  deleteMidFinanceInvoice,
  type MidFinanceInvoice,
  getMidFinanceProjectExpenses,
  createMidFinanceProjectExpense,
  updateMidFinanceProjectExpense,
  deleteMidFinanceProjectExpense,
  type MidFinanceProjectExpense,
} from '@/services/midFinanceProjectService';
import { getMidDataInvoicesForProject } from '@/services/midDataInvoiceService';
import {
  calculateProjectInvoiceSummary,
  calculateProjectExpensesTotal,
  calculateProjectProfit,
} from './projectInvoiceCalculations';
import {
  syncProjectExpenseToMidDataFinance,
  removeProjectExpenseFromMidDataFinance,
} from '@/services/midDataExpenseFinanceService';
import { useAuth } from '@/features/auth/AuthProvider';
import { formatDate, formatBytes } from '@/utils';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ProjectGeneratedInvoicesList } from './ProjectGeneratedInvoicesList';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  CreditCard,
  FileText,
  FileSpreadsheet,
  Receipt,
  Plus,
  Pencil,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  X,
  Layers,
  MapPin,
  Phone,
  ImagePlus,
} from 'lucide-react';
import { toast } from 'sonner';

const MID_PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Net Banking',
  'Other',
] as const;

interface MidDataProjectDetailViewProps {
  project: MidFinanceProject;
  taskId: string;
  statusControl: ReactNode;
  statusBadge: ReactNode;
  onBack: () => void;
}

type DetailTab = 'overview' | 'payments' | 'documents' | 'invoices' | 'expenses';

/**
 * Isolated MID DATA -> Project detail view displaying project status controls inside the
 * opened folder and automatically listing Admin-generated invoices belonging to this project.
 */
export function MidDataProjectDetailView({
  project,
  taskId,
  statusControl,
  statusBadge,
  onBack,
}: MidDataProjectDetailViewProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');

  // Total Amount State & Mutation
  const [savedTotalOverride, setSavedTotalOverride] = useState<{
    projectId: string;
    amount: number;
  } | null>(null);
  const [projectTotalAmount, setProjectTotalAmount] = useState(String(project.total_amount ?? ''));
  const [isEditingTotal, setIsEditingTotal] = useState(false);

  // Edit Project Details Modal State & Mutation
  const [editProjectModalOpen, setEditProjectModalOpen] = useState(false);
  const [editProjectForm, setEditProjectForm] = useState({
    company_name: project.company_name || '',
    project_name: project.project_name || '',
    address: project.address || '',
    mobile_number: project.mobile_number || '',
  });
  const [editLogoValue, setEditLogoValue] = useState<string | null | undefined>(
    project.company_logo
  );
  const [editLogoPreview, setEditLogoPreview] = useState<string | null>(
    project.company_logo || null
  );
  const [editFormErrors, setEditFormErrors] = useState<{
    company_name?: string;
    project_name?: string;
    address?: string;
    mobile_number?: string;
  }>({});
  const editProjectLockRef = useRef(false);

  const handleOpenEditProjectModal = () => {
    setEditProjectForm({
      company_name: project.company_name || '',
      project_name: project.project_name || '',
      address: project.address || '',
      mobile_number: project.mobile_number || '',
    });
    setEditLogoValue(project.company_logo);
    setEditLogoPreview(project.company_logo || null);
    setEditFormErrors({});
    setEditProjectModalOpen(true);
  };

  const handleCloseEditProjectModal = () => {
    if (updateProjectDetailsMutation.isPending) return;
    setEditProjectModalOpen(false);
    setEditFormErrors({});
  };

  const handleEditLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a valid image file (PNG, JPG, SVG, WebP)');
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size must be less than 5MB');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setEditLogoValue(result);
      setEditLogoPreview(result);
    };
    reader.readAsDataURL(file);
  };

  const updateProjectDetailsMutation = useMutation({
    mutationFn: () =>
      updateMidFinanceProjectDetails(project.id, {
        company_name: editProjectForm.company_name,
        project_name: editProjectForm.project_name,
        address: editProjectForm.address,
        mobile_number: editProjectForm.mobile_number,
        company_logo: editLogoValue,
      }),
    onSuccess: (updatedProject) => {
      queryClient.setQueryData(['midFinanceProject', project.id], updatedProject);
      queryClient.setQueriesData<MidFinanceProject[]>(
        { queryKey: ['midFinanceProjects'] },
        (old) =>
          Array.isArray(old)
            ? old.map((p) => (p.id === updatedProject.id ? updatedProject : p))
            : old
      );
      queryClient.invalidateQueries({ queryKey: ['midFinanceProject', project.id] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      setEditProjectModalOpen(false);
      setEditFormErrors({});
      toast.success('Project details updated');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to update project details');
    },
    onSettled: () => {
      editProjectLockRef.current = false;
    },
  });

  const handleEditProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editProjectLockRef.current || updateProjectDetailsMutation.isPending) return;

    const nextErrors: {
      company_name?: string;
      project_name?: string;
      address?: string;
      mobile_number?: string;
    } = {};

    if (!editProjectForm.company_name.trim()) {
      nextErrors.company_name = 'Company Name is required.';
    }
    if (!editProjectForm.project_name.trim()) {
      nextErrors.project_name = 'Project Name is required.';
    }
    if (!editProjectForm.address.trim()) {
      nextErrors.address = 'Address is required.';
    }
    if (!editProjectForm.mobile_number.trim()) {
      nextErrors.mobile_number = 'Mobile Number is required.';
    } else if (!isValidMidProjectMobileNumber(editProjectForm.mobile_number)) {
      nextErrors.mobile_number = 'Please enter a valid 10–15 digit mobile number.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setEditFormErrors(nextErrors);
      toast.error('Please fill in all required project fields');
      return;
    }

    setEditFormErrors({});
    editProjectLockRef.current = true;
    updateProjectDetailsMutation.mutate();
  };

  const effectiveProjectTotal = Math.max(
    0,
    savedTotalOverride?.projectId === project.id
      ? savedTotalOverride.amount
      : Number(project.total_amount) || 0
  );

  // Queries
  const { data: payments = [], isLoading: loadingPayments } = useQuery({
    queryKey: ['midFinancePayments', project.id],
    queryFn: () => getMidFinancePaymentSchedules(project.id),
  });

  const { data: documents = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['midFinanceDocs', project.id],
    queryFn: () => getMidFinanceDocuments(project.id),
  });

  const { data: invoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ['midFinanceInvoices', project.id],
    queryFn: () => getMidFinanceInvoices(project.id),
  });

  const { data: generatedInvoices = [], isLoading: loadingGeneratedInvoices } = useQuery({
    queryKey: ['midDataInvoices', taskId, 'project', project.id],
    queryFn: () => getMidDataInvoicesForProject(taskId, 'project', project.id),
    enabled: Boolean(taskId && project.id),
  });

  const { data: expenses = [], isLoading: loadingExpenses } = useQuery({
    queryKey: ['midFinanceExpenses', project.id],
    queryFn: () => getMidFinanceProjectExpenses(project.id),
  });

  // Financial Calculations (Total Paid, Remaining, Expenses, and Profit derived strictly from this project's saved records)
  const {
    profitAmount,
    totalPaidAmount,
    remainingAmount,
    totalExpensesAmount,
  } = useMemo(() => {
    const invoiceSummary = calculateProjectInvoiceSummary({
      projectId: project.id,
      totalProjectAmount: effectiveProjectTotal,
      generatedInvoices,
      uploadedInvoices: invoices,
    });

    const expenseTotal = calculateProjectExpensesTotal(project.id, expenses);
    const profit = calculateProjectProfit(invoiceSummary.totalPaidAmount, expenseTotal);

    return {
      profitAmount: profit,
      totalPaidAmount: invoiceSummary.totalPaidAmount,
      remainingAmount: invoiceSummary.remainingAmount,
      totalExpensesAmount: expenseTotal,
    };
  }, [expenses, project.id, effectiveProjectTotal, generatedInvoices, invoices]);

  // Update Total Amount Mutation
  const updateTotalAmountMutation = useMutation({
    mutationFn: (newAmount: number) =>
      updateMidFinanceProjectTotalAmount(project.id, newAmount),
    onSuccess: (_, newAmount) => {
      setSavedTotalOverride({ projectId: project.id, amount: newAmount });
      setProjectTotalAmount(String(newAmount));
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceProject', project.id] });
      setIsEditingTotal(false);
      toast.success(`Total project amount updated to ${formatCurrency(newAmount)}`);
    },
    onError: () => toast.error('Failed to update total project amount'),
  });

  const handleSaveTotalAmount = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(projectTotalAmount);
    if (isNaN(val) || val < 0) {
      toast.error('Please enter a valid non-negative amount');
      return;
    }
    updateTotalAmountMutation.mutate(val);
  };

  // Payment Schedule Modals & State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<MidFinancePaymentSchedule | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<MidFinancePaymentSchedule | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    title: '',
    date: new Date().toISOString().split('T')[0],
    amount: '',
    status: 'Pending' as 'Pending' | 'Paid' | 'Overdue',
    payment_method: '',
    payment_method_custom: '',
    notes: '',
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      const amt = parseFloat(paymentForm.amount);
      if (isNaN(amt) || amt < 0) {
        throw new Error('Please enter a valid amount.');
      }
      if (paymentForm.status === 'Paid') {
        if (!paymentForm.payment_method) {
          throw new Error('Please select a payment method.');
        }
        if (paymentForm.payment_method === 'Other' && !paymentForm.payment_method_custom.trim()) {
          throw new Error('Please specify the payment method.');
        }
      }

      const methodVal = paymentForm.status === 'Paid' ? paymentForm.payment_method : undefined;
      const customVal =
        paymentForm.status === 'Paid' && paymentForm.payment_method === 'Other'
          ? paymentForm.payment_method_custom.trim()
          : undefined;

      if (editingPayment) {
        await updateMidFinancePaymentSchedule(editingPayment.id, {
          title: paymentForm.title.trim(),
          date: paymentForm.date,
          amount: amt,
          status: paymentForm.status,
          payment_method: methodVal,
          payment_method_custom: customVal,
          notes: paymentForm.notes.trim() || undefined,
        });
      } else {
        await createMidFinancePaymentSchedule({
          project_id: project.id,
          title: paymentForm.title.trim(),
          date: paymentForm.date,
          amount: amt,
          status: paymentForm.status,
          payment_method: methodVal,
          payment_method_custom: customVal,
          notes: paymentForm.notes.trim() || undefined,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinancePayments', project.id] });
      setPaymentModalOpen(false);
      setEditingPayment(null);
      toast.success(editingPayment ? 'Payment schedule updated' : 'Payment schedule added');
    },
    onError: (err: unknown) =>
      toast.error(err instanceof Error ? err.message : 'Failed to save payment schedule'),
  });

  const deletePaymentMutation = useMutation({
    mutationFn: (id: string) => deleteMidFinancePaymentSchedule(id, project.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinancePayments', project.id] });
      setDeletingPayment(null);
      toast.success('Payment schedule deleted');
    },
    onError: () => toast.error('Failed to delete payment schedule'),
  });

  // Document Upload State & Modals
  const [deletingDoc, setDeletingDoc] = useState<MidFinanceDocument | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      toast.error('File size must be less than 25MB');
      return;
    }

    setIsUploadingDoc(true);
    try {
      await uploadMidFinanceDocument(project.id, file);
      queryClient.invalidateQueries({ queryKey: ['midFinanceDocs', project.id] });
      toast.success(`Document "${file.name}" uploaded successfully`);
    } catch {
      toast.error('Failed to upload document');
    } finally {
      setIsUploadingDoc(false);
      e.target.value = '';
    }
  };

  const deleteDocMutation = useMutation({
    mutationFn: (id: string) => deleteMidFinanceDocument(id, project.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceDocs', project.id] });
      setDeletingDoc(null);
      toast.success('Document deleted');
    },
    onError: () => toast.error('Failed to delete document'),
  });

  // Uploaded Invoice State & Modals
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState<MidFinanceInvoice | null>(null);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceForm, setInvoiceForm] = useState({
    invoice_date: new Date().toISOString().split('T')[0],
    amount: '',
  });

  const invoiceMutation = useMutation({
    mutationFn: async () => {
      if (!invoiceFile) throw new Error('Please select an invoice file');
      return uploadMidFinanceInvoice(project.id, invoiceFile, {
        invoice_date: invoiceForm.invoice_date,
        amount: parseFloat(invoiceForm.amount) || 0,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceInvoices', project.id] });
      setInvoiceModalOpen(false);
      setInvoiceFile(null);
      setInvoiceForm({
        invoice_date: new Date().toISOString().split('T')[0],
        amount: '',
      });
      toast.success('Invoice uploaded successfully');
    },
    onError: (err: unknown) =>
      toast.error(err instanceof Error ? err.message : 'Failed to upload invoice'),
  });

  const deleteInvoiceMutation = useMutation({
    mutationFn: (id: string) => deleteMidFinanceInvoice(id, project.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceInvoices', project.id] });
      setDeletingInvoice(null);
      toast.success('Invoice deleted');
    },
    onError: () => toast.error('Failed to delete invoice'),
  });

  // Expense Breakdown State & Modals
  const expenseSaveLockRef = useRef(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<MidFinanceProjectExpense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<MidFinanceProjectExpense | null>(null);
  const [expenseReceiptFile, setExpenseReceiptFile] = useState<File | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    description: '',
    date: new Date().toISOString().split('T')[0],
    amount: '',
  });

  const expenseMutation = useMutation({
    mutationFn: async () => {
      const trimmedTitle = expenseForm.title.trim();
      if (!trimmedTitle) {
        throw new Error('Expense Title is required.');
      }
      if (!expenseForm.date) {
        throw new Error('Expense Date is required.');
      }
      const amt = parseFloat(expenseForm.amount);
      if (isNaN(amt) || amt < 0) {
        throw new Error('Please enter a valid amount.');
      }
      if (editingExpense) {
        await updateMidFinanceProjectExpense(
          editingExpense.id,
          {
            title: trimmedTitle,
            category: editingExpense.category || 'General',
            description: expenseForm.description.trim() || undefined,
            date: expenseForm.date,
            amount: amt,
          },
          expenseReceiptFile || undefined
        );
        try {
          await syncProjectExpenseToMidDataFinance(
            taskId,
            {
              id: editingExpense.id,
              title: trimmedTitle,
              date: expenseForm.date,
              amount: amt,
            },
            project.company_name,
            user?.id
          );
        } catch {
          // Keep saved project expense intact if remote finance sync fails
        }
      } else {
        const savedExpense = await createMidFinanceProjectExpense(
          {
            project_id: project.id,
            title: trimmedTitle,
            category: 'General',
            description: expenseForm.description.trim() || undefined,
            date: expenseForm.date,
            amount: amt,
          },
          expenseReceiptFile || undefined
        );
        try {
          await syncProjectExpenseToMidDataFinance(
            taskId,
            savedExpense,
            project.company_name,
            user?.id
          );
        } catch {
          // Keep saved project expense intact if remote finance sync fails
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceExpenses', project.id] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setExpenseModalOpen(false);
      setEditingExpense(null);
      setExpenseReceiptFile(null);
      toast.success(editingExpense ? 'Expense updated' : 'Expense recorded');
    },
    onError: (err: unknown) =>
      toast.error(err instanceof Error ? err.message : 'Failed to save expense'),
    onSettled: () => {
      expenseSaveLockRef.current = false;
    },
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteMidFinanceProjectExpense(id, project.id);
      try {
        await removeProjectExpenseFromMidDataFinance(taskId, id);
      } catch {
        // Keep expense deletion intact
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceExpenses', project.id] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setDeletingExpense(null);
      toast.success('Expense deleted');
    },
    onError: () => toast.error('Failed to delete expense'),
  });

  const downloadDataUrl = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);

  const [mobileActionMenuOpen, setMobileActionMenuOpen] = useState(false);

  const handleOpenAddSchedule = () => {
    setMobileActionMenuOpen(false);
    setEditingPayment(null);
    setPaymentForm({
      title: '',
      date: new Date().toISOString().split('T')[0],
      amount: '',
      status: 'Pending',
      payment_method: '',
      payment_method_custom: '',
      notes: '',
    });
    setPaymentModalOpen(true);
  };

  const handleOpenAddExpense = () => {
    setMobileActionMenuOpen(false);
    setEditingExpense(null);
    setExpenseReceiptFile(null);
    setExpenseForm({
      title: '',
      description: '',
      date: new Date().toISOString().split('T')[0],
      amount: '',
    });
    setExpenseModalOpen(true);
  };

  const totalInvoicesCount = invoices.length + generatedInvoices.length;

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Top Breadcrumb, Project Info & Opened-Folder Status Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[#252525]">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] cursor-pointer shrink-0 transition-colors mt-0.5 sm:mt-0"
            title="Back to Projects"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            {project.company_logo ? (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white p-1 border border-[#252525] shrink-0 overflow-hidden">
                <img
                  src={project.company_logo}
                  alt={project.company_name}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#00E5F0]/15 text-[#00E5F0] border border-[#00E5F0]/30 font-semibold text-xs shrink-0">
                {project.company_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-[#00E5F0] uppercase tracking-wider">
                  {project.company_name}
                </span>
                <span className="text-[10px] text-[#BDBDBD]">
                  &middot; Created {formatDate(project.created_at)}
                </span>
                {statusBadge}
              </div>
              <h1 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                {project.project_name}
              </h1>
              {(project.address || project.mobile_number) && (
                <div className="flex flex-wrap items-center gap-3 mt-0.5 text-[11px] text-[#BDBDBD]">
                  {project.address && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-[#00E5F0]" />
                      <span>{project.address}</span>
                    </span>
                  )}
                  {project.mobile_number && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-emerald-400" />
                      <span>{project.mobile_number}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Opened Folder Edit & Status Controls (only visible inside opened folder) */}
        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleOpenEditProjectModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit</span>
          </button>
          {statusControl}
        </div>
      </div>

      {/* Financial Summary Dashboard (5 KPI Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <div className="flex items-center justify-between text-[10px] font-medium text-[#BDBDBD] uppercase tracking-wider">
            <span className="truncate">Project Total</span>
            <button
              type="button"
              onClick={() => {
                setProjectTotalAmount(String(effectiveProjectTotal));
                setIsEditingTotal(true);
              }}
              className="text-[#00E5F0] hover:underline text-[10px] font-medium cursor-pointer shrink-0 ml-1"
            >
              Edit
            </button>
          </div>
          <p
            className="text-sm sm:text-base font-semibold text-[#00E5F0] truncate"
            title={formatCurrency(effectiveProjectTotal)}
          >
            {formatCurrency(effectiveProjectTotal)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <p className="text-[10px] font-medium text-[#BDBDBD] uppercase tracking-wider truncate">
            Profit
          </p>
          <p
            className="text-sm sm:text-base font-semibold text-[#FF69B4] truncate"
            title={formatCurrency(profitAmount)}
          >
            {formatCurrency(profitAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <p className="text-[10px] font-medium text-emerald-400 uppercase tracking-wider truncate">
            Total Paid
          </p>
          <p
            className="text-sm sm:text-base font-semibold text-emerald-400 truncate"
            title={formatCurrency(totalPaidAmount)}
          >
            {formatCurrency(totalPaidAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <p className="text-[10px] font-medium text-amber-400 uppercase tracking-wider truncate">
            Remaining
          </p>
          <p
            className="text-sm sm:text-base font-semibold text-amber-400 truncate"
            title={formatCurrency(remainingAmount)}
          >
            {formatCurrency(remainingAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525] col-span-2 lg:col-span-1">
          <p className="text-[10px] font-medium text-red-400 uppercase tracking-wider truncate">
            Total Expenses
          </p>
          <p
            className="text-sm sm:text-base font-semibold text-red-400 truncate"
            title={formatCurrency(totalExpensesAmount)}
          >
            {formatCurrency(totalExpensesAmount)}
          </p>
        </div>
      </div>

      {/* Edit Total Amount Form */}
      {isEditingTotal && (
        <form
          onSubmit={handleSaveTotalAmount}
          className="rounded-xl bg-[#0D0D0D] p-3.5 flex flex-col sm:flex-row items-center gap-2.5 border border-[#00E5F0]/50"
        >
          <div className="flex-1 w-full">
            <label className="block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider mb-1">
              Update Total Project Amount (₹)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={projectTotalAmount}
              onChange={(e) => setProjectTotalAmount(e.target.value)}
              placeholder="0.00"
              required
              autoFocus
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-1.5 text-xs font-semibold text-white focus:border-[#00E5F0] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto self-end">
            <button
              type="submit"
              disabled={updateTotalAmountMutation.isPending}
              className="flex-1 sm:flex-initial rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors"
            >
              {updateTotalAmountMutation.isPending ? 'Saving...' : 'Save Amount'}
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectTotalAmount(String(effectiveProjectTotal));
                setIsEditingTotal(false);
              }}
              className="flex-1 sm:flex-initial rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Navigation Pills / Sections Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border',
            activeTab === 'overview'
              ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
              : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]/50'
          )}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Financial Entry Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border',
            activeTab === 'payments'
              ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
              : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]/50'
          )}
        >
          <CreditCard className="h-3.5 w-3.5" />
          <span>Payment Schedule ({payments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('documents')}
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border',
            activeTab === 'documents'
              ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
              : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]/50'
          )}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Documents ({documents.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('invoices')}
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border',
            activeTab === 'invoices'
              ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
              : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]/50'
          )}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span>Invoices ({totalInvoicesCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('expenses')}
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border',
            activeTab === 'expenses'
              ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
              : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]/50'
          )}
        >
          <Receipt className="h-3.5 w-3.5" />
          <span>Expense Breakdown ({expenses.length})</span>
        </button>
      </div>

      {/* SECTION B: PAYMENT SCHEDULE */}
      {(activeTab === 'overview' || activeTab === 'payments') && (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-2.5 sm:p-4 space-y-3 w-full min-w-0">
          <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
            <h3 className="text-sm font-semibold text-white">
              Payment Schedule
            </h3>

            <button
              type="button"
              onClick={handleOpenAddSchedule}
              className="hidden sm:flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Schedule</span>
            </button>
          </div>

          {loadingPayments ? (
            <div className="flex h-28 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
            </div>
          ) : payments.length === 0 ? (
            <div className="rounded-lg bg-black border border-[#252525] p-6 text-center text-xs text-[#BDBDBD]">
              No payment schedule milestones added yet. Click &ldquo;Add Schedule&rdquo; to plan project payments.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#252525] w-full">
              <table className="w-full min-w-[720px] lg:min-w-full table-fixed text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-black text-[#BDBDBD] uppercase tracking-wider font-semibold text-[11px] border-b border-[#252525]">
                    <th className="py-2.5 px-3 w-[155px] lg:w-[20%]">Title / Milestone</th>
                    <th className="py-2.5 px-3 w-[104px] lg:w-[118px] whitespace-nowrap">Scheduled Date</th>
                    <th className="py-2.5 px-3 w-[100px] lg:w-[11%] whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 w-[120px] lg:w-[13%] whitespace-nowrap">Payment Method</th>
                    <th className="py-2.5 px-3">Notes</th>
                    <th className="py-2.5 px-3 w-[108px] lg:w-[12%] text-right whitespace-nowrap">Amount</th>
                    <th className="py-2.5 px-2.5 text-center w-20 whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252525] text-white">
                  {payments.map((p) => (
                    <tr key={p.id} className="transition-colors hover:bg-black/60 align-middle">
                      <td className="py-2.5 px-3 font-medium text-xs text-white break-words">
                        {p.title}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                        {formatDate(p.date)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                            p.status === 'Paid'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : p.status === 'Overdue'
                                ? 'bg-red-500/15 text-red-400'
                                : 'bg-amber-500/15 text-amber-400'
                          )}
                        >
                          {p.status === 'Paid' && <CheckCircle2 className="h-3 w-3" />}
                          {p.status === 'Overdue' && <AlertCircle className="h-3 w-3" />}
                          {p.status === 'Pending' && <Clock className="h-3 w-3" />}
                          <span>{p.status}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {p.status === 'Paid' && (p.payment_method || p.payment_method_custom) ? (
                          <span className="inline-flex items-center rounded px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider bg-[#00E5F0]/15 text-[#00E5F0]">
                            {p.payment_method === 'Other' && p.payment_method_custom
                              ? p.payment_method_custom
                              : p.payment_method || 'Paid'}
                          </span>
                        ) : (
                          <span className="text-[#BDBDBD]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD] break-words">
                        {p.notes || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-xs text-white whitespace-nowrap">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPayment(p);
                              setPaymentForm({
                                title: p.title,
                                date: p.date,
                                amount: String(p.amount),
                                status: p.status,
                                payment_method: p.payment_method || '',
                                payment_method_custom: p.payment_method_custom || '',
                                notes: p.notes || '',
                              });
                              setPaymentModalOpen(true);
                            }}
                            className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                            title="Edit schedule"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingPayment(p)}
                            className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 transition-colors cursor-pointer"
                            title="Delete schedule"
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
      )}

      {/* SECTION C & D: DOCUMENTS & INVOICES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 w-full min-w-0">
        {/* SECTION C: UPLOAD DOCUMENTS */}
        {(activeTab === 'overview' || activeTab === 'documents') && (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-2.5 sm:p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">
                Project Documents
              </h3>

              <label className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer">
                {isUploadingDoc ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Upload</span>
                <input
                  type="file"
                  onChange={handleDocumentUpload}
                  disabled={isUploadingDoc}
                  className="hidden"
                />
              </label>
            </div>

            {loadingDocs ? (
              <div className="flex h-24 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-lg bg-black border border-[#252525] p-5 text-center text-xs text-[#BDBDBD]">
                No documents uploaded yet. Click Upload to attach agreements or briefs.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-black border border-[#252525] text-xs"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#00E5F0] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-white">
                          {doc.name}
                        </p>
                        <p className="text-[10px] text-[#BDBDBD]">
                          {doc.file_size ? formatBytes(doc.file_size) : ''} &middot;{' '}
                          {formatDate(doc.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      {doc.file_data && (
                        <button
                          type="button"
                          onClick={() => downloadDataUrl(doc.file_data!, doc.name)}
                          className="p-1.5 rounded bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                          title="Download document"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletingDoc(doc)}
                        className="p-1.5 rounded bg-[#0D0D0D] border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                        title="Delete document"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION D: PROJECT INVOICES (Admin-generated for this project + uploaded invoices) */}
        {(activeTab === 'overview' || activeTab === 'invoices') && (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-2.5 sm:p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">
                Invoices
              </h3>

              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Invoice</span>
              </button>
            </div>

            {/* Project Invoice Summary (Total Project, Total Paid, Remaining) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-lg bg-black border border-[#252525] px-3 py-2 space-y-0.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                  Total Project Amount
                </p>
                <p className="text-xs font-semibold text-[#00E5F0]">
                  {formatCurrency(effectiveProjectTotal)}
                </p>
              </div>
              <div className="rounded-lg bg-black border border-[#252525] px-3 py-2 space-y-0.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-400">
                  Total Paid Amount
                </p>
                <p className="text-xs font-semibold text-emerald-400">
                  {formatCurrency(totalPaidAmount)}
                </p>
              </div>
              <div className="rounded-lg bg-black border border-[#252525] px-3 py-2 space-y-0.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-amber-400">
                  Remaining Amount
                </p>
                <p className="text-xs font-semibold text-amber-400">
                  {formatCurrency(remainingAmount)}
                </p>
              </div>
            </div>

            {taskId && (
              <ProjectGeneratedInvoicesList
                taskId={taskId}
                projectType="project"
                projectId={project.id}
                projectLabel={project.project_name}
              />
            )}

            {loadingInvoices || loadingGeneratedInvoices ? (
              <div className="flex h-24 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
              </div>
            ) : invoices.length === 0 && generatedInvoices.length === 0 ? (
              <div className="rounded-lg bg-black border border-[#252525] p-5 text-center text-xs text-[#BDBDBD]">
                No invoices recorded yet. Save an invoice in Admin → Invoice or click Add Invoice.
              </div>
            ) : invoices.length > 0 ? (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-black border border-[#252525] text-xs"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-white truncate">
                            {inv.invoice_number || inv.name}
                          </span>
                          {inv.amount ? (
                            <span className="text-[11px] font-semibold text-emerald-400">
                              {formatCurrency(inv.amount)}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[10px] text-[#BDBDBD] truncate">
                          {inv.name} &middot; {formatDate(inv.invoice_date || inv.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      {inv.file_data && (
                        <button
                          type="button"
                          onClick={() => downloadDataUrl(inv.file_data!, inv.name)}
                          className="p-1.5 rounded bg-[#0D0D0D] border border-[#252525] text-emerald-400 hover:border-emerald-500/40 cursor-pointer"
                          title="Download invoice"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletingInvoice(inv)}
                        className="p-1.5 rounded bg-[#0D0D0D] border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                        title="Delete invoice"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* SECTION E: EXPENSE BREAKDOWN */}
      {(activeTab === 'overview' || activeTab === 'expenses') && (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-2.5 sm:p-4 space-y-3 w-full min-w-0">
          <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
            <h3 className="text-sm font-semibold text-white">
              Expense Breakdown
            </h3>

            <button
              type="button"
              onClick={handleOpenAddExpense}
              className="hidden sm:flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Expense</span>
            </button>
          </div>

          {loadingExpenses ? (
            <div className="flex h-28 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
            </div>
          ) : expenses.length === 0 ? (
            <div className="rounded-lg bg-black border border-[#252525] p-6 text-center text-xs text-[#BDBDBD]">
              No expenses recorded for this project yet. Click &ldquo;Add Expense&rdquo; to track project expenditures.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#252525] w-full">
              <table className="w-full min-w-[680px] lg:min-w-full table-fixed text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-black text-[#BDBDBD] uppercase tracking-wider font-semibold text-[11px] border-b border-[#252525]">
                    <th className="py-2.5 px-3 w-[165px] lg:w-[22%]">Title / Item</th>
                    <th className="py-2.5 px-3 w-[104px] lg:w-[118px] whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-3">Notes</th>
                    <th className="py-2.5 px-3 w-[125px] lg:w-[14%] whitespace-nowrap">Receipt</th>
                    <th className="py-2.5 px-3 w-[108px] lg:w-[12%] text-right whitespace-nowrap">Amount</th>
                    <th className="py-2.5 px-2.5 text-center w-20 whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252525] text-white">
                  {expenses.map((e) => (
                    <tr key={e.id} className="transition-colors hover:bg-black/60 align-middle">
                      <td className="py-2.5 px-3 font-medium text-xs text-white break-words">
                        {e.title}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                        {formatDate(e.date)}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD] break-words">
                        {e.description || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {e.receipt_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              downloadDataUrl(e.receipt_url!, e.receipt_name || 'receipt.png')
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            <span className="truncate max-w-[100px]">
                              {e.receipt_name || 'Receipt'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#BDBDBD]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-xs text-red-400 whitespace-nowrap">
                        {formatCurrency(e.amount)}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpense(e);
                              setExpenseReceiptFile(null);
                              setExpenseForm({
                                title: e.title,
                                description: e.description || '',
                                date: e.date,
                                amount: String(e.amount),
                              });
                              setExpenseModalOpen(true);
                            }}
                            className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] transition-colors cursor-pointer"
                            title="Edit expense"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingExpense(e)}
                            className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 transition-colors cursor-pointer"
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
      )}

      {/* Payment Schedule Modal (Add / Edit) */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => !paymentMutation.isPending && setPaymentModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">
                {editingPayment ? 'Edit Payment Schedule' : 'Add Payment Schedule'}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                paymentMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Payment Title / Milestone *
                </label>
                <input
                  type="text"
                  value={paymentForm.title}
                  onChange={(e) => setPaymentForm({ ...paymentForm, title: e.target.value })}
                  placeholder="e.g. 50% Advance Payment"
                  required
                  autoFocus
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Scheduled Date *
                  </label>
                  <input
                    type="date"
                    value={paymentForm.date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    required
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    placeholder="0.00"
                    required
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Payment Status *
                </label>
                <select
                  value={paymentForm.status}
                  onChange={(e) => {
                    const newStatus = e.target.value as 'Pending' | 'Paid' | 'Overdue';
                    setPaymentForm({
                      ...paymentForm,
                      status: newStatus,
                      payment_method: newStatus === 'Paid' ? paymentForm.payment_method : '',
                      payment_method_custom:
                        newStatus === 'Paid' ? paymentForm.payment_method_custom : '',
                    });
                  }}
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white font-medium focus:border-[#00E5F0] focus:outline-none"
                >
                  <option value="Pending">Pending</option>
                  <option value="Paid">Paid</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </div>

              {paymentForm.status === 'Paid' && (
                <div className="space-y-2.5 p-3 rounded-lg bg-black border border-emerald-500/30">
                  <div>
                    <label className="mb-1 block text-emerald-400 font-medium">
                      Payment Method *
                    </label>
                    <select
                      value={paymentForm.payment_method}
                      onChange={(e) => {
                        const newMethod = e.target.value;
                        setPaymentForm({
                          ...paymentForm,
                          payment_method: newMethod,
                          payment_method_custom:
                            newMethod === 'Other' ? paymentForm.payment_method_custom : '',
                        });
                      }}
                      required
                      className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2 text-xs text-white font-medium focus:border-[#00E5F0] focus:outline-none"
                    >
                      <option value="">Select Payment Method...</option>
                      {MID_PAYMENT_METHODS.map((method) => (
                        <option key={method} value={method}>
                          {method}
                        </option>
                      ))}
                    </select>
                  </div>

                  {paymentForm.payment_method === 'Other' && (
                    <div>
                      <label className="mb-1 block text-emerald-400 font-medium">
                        Specify Payment Method *
                      </label>
                      <input
                        type="text"
                        value={paymentForm.payment_method_custom}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, payment_method_custom: e.target.value })
                        }
                        placeholder="e.g. Demand Draft, Crypto, Wire"
                        required
                        className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Notes
                </label>
                <input
                  type="text"
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  placeholder="Optional notes or remarks"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="flex-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-2 text-xs font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paymentMutation.isPending || !paymentForm.title.trim() || !paymentForm.amount}
                  className="flex-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-60 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  {paymentMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    'Save Schedule'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Invoice Modal */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => !invoiceMutation.isPending && setInvoiceModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">
                Upload Project Invoice
              </h3>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                invoiceMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Invoice Date
                  </label>
                  <input
                    type="date"
                    value={invoiceForm.invoice_date}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, invoice_date: e.target.value })
                    }
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={invoiceForm.amount}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Select Invoice File (PDF, Image, Doc) *
                </label>
                <input
                  type="file"
                  required
                  onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg bg-black border border-[#252525] p-1.5 text-xs text-white file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-[#00E5F0]/15 file:text-[#00E5F0]"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(false)}
                  className="flex-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-2 text-xs font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={invoiceMutation.isPending || !invoiceFile}
                  className="flex-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-60 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  {invoiceMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    'Upload Invoice'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expense Breakdown Modal */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => !expenseMutation.isPending && setExpenseModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">
                {editingExpense ? 'Edit Project Expense' : 'Add Project Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (expenseSaveLockRef.current || expenseMutation.isPending) return;
                expenseSaveLockRef.current = true;
                expenseMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Expense Title *
                </label>
                <input
                  type="text"
                  value={expenseForm.title}
                  onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                  placeholder="e.g. Domain Registration & SSL"
                  required
                  autoFocus
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    required
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#BDBDBD] font-medium">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    placeholder="0.00"
                    required
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Description / Notes
                </label>
                <input
                  type="text"
                  value={expenseForm.description}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, description: e.target.value })
                  }
                  placeholder="Short note or vendor details"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Receipt Upload (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setExpenseReceiptFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg bg-black border border-[#252525] p-1.5 text-xs text-white file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-red-500/15 file:text-red-400"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="flex-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-2 text-xs font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    expenseMutation.isPending || !expenseForm.title.trim() || !expenseForm.amount
                  }
                  className="flex-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-60 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  {expenseMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    'Save Expense'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Project Details Modal */}
      {editProjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={handleCloseEditProjectModal}
          />
          <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-white">Edit Project Details</h3>
                <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                  Update the saved project folder details
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseEditProjectModal}
                disabled={updateProjectDetailsMutation.isPending}
                className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer disabled:opacity-50"
                aria-label="Close edit project dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditProjectSubmit} noValidate className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Company Name *
                </label>
                <input
                  type="text"
                  value={editProjectForm.company_name}
                  onChange={(e) => {
                    setEditProjectForm((prev) => ({ ...prev, company_name: e.target.value }));
                    if (editFormErrors.company_name) {
                      setEditFormErrors((prev) => ({ ...prev, company_name: undefined }));
                    }
                  }}
                  placeholder="e.g. Acme Tech Solutions"
                  autoFocus
                  className={cn(
                    'w-full rounded-lg bg-black border px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none',
                    editFormErrors.company_name ? 'border-red-500' : 'border-[#252525]'
                  )}
                />
                {editFormErrors.company_name && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {editFormErrors.company_name}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Project Name *
                </label>
                <input
                  type="text"
                  value={editProjectForm.project_name}
                  onChange={(e) => {
                    setEditProjectForm((prev) => ({ ...prev, project_name: e.target.value }));
                    if (editFormErrors.project_name) {
                      setEditFormErrors((prev) => ({ ...prev, project_name: undefined }));
                    }
                  }}
                  placeholder="e.g. E-Commerce Mobile App"
                  className={cn(
                    'w-full rounded-lg bg-black border px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none',
                    editFormErrors.project_name ? 'border-red-500' : 'border-[#252525]'
                  )}
                />
                {editFormErrors.project_name && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {editFormErrors.project_name}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Address *
                </label>
                <input
                  type="text"
                  value={editProjectForm.address}
                  onChange={(e) => {
                    setEditProjectForm((prev) => ({ ...prev, address: e.target.value }));
                    if (editFormErrors.address) {
                      setEditFormErrors((prev) => ({ ...prev, address: undefined }));
                    }
                  }}
                  placeholder="e.g. 123 Tech Park, Chennai"
                  className={cn(
                    'w-full rounded-lg bg-black border px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none',
                    editFormErrors.address ? 'border-red-500' : 'border-[#252525]'
                  )}
                />
                {editFormErrors.address && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {editFormErrors.address}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  value={editProjectForm.mobile_number}
                  onChange={(e) => {
                    setEditProjectForm((prev) => ({ ...prev, mobile_number: e.target.value }));
                    if (editFormErrors.mobile_number) {
                      setEditFormErrors((prev) => ({ ...prev, mobile_number: undefined }));
                    }
                  }}
                  placeholder="e.g. +91 9876543210"
                  className={cn(
                    'w-full rounded-lg bg-black border px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none',
                    editFormErrors.mobile_number ? 'border-red-500' : 'border-[#252525]'
                  )}
                />
                {editFormErrors.mobile_number && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {editFormErrors.mobile_number}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Company Logo (Optional)
                </label>
                {editLogoPreview ? (
                  <div className="flex items-center gap-3 rounded-lg bg-black border border-[#252525] p-2.5">
                    <img
                      src={editLogoPreview}
                      alt="Company logo preview"
                      className="h-10 w-10 rounded-md object-contain bg-white p-0.5 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-medium text-white truncate">
                        Logo attached
                      </p>
                      <label className="text-[10px] text-[#00E5F0] hover:underline cursor-pointer">
                        Replace image
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleEditLogoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditLogoValue(null);
                        setEditLogoPreview(null);
                      }}
                      className="p-1 rounded text-[#BDBDBD] hover:text-red-400 cursor-pointer"
                      title="Remove logo"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 rounded-lg bg-black border border-dashed border-[#252525] hover:border-[#00E5F0] p-3 text-xs text-[#BDBDBD] hover:text-[#00E5F0] cursor-pointer transition-colors">
                    <ImagePlus className="h-4 w-4 shrink-0" />
                    <span>Upload company logo (PNG, JPG, SVG, WebP)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleEditLogoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleCloseEditProjectModal}
                  disabled={updateProjectDetailsMutation.isPending}
                  className="flex-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-2 text-xs font-medium cursor-pointer transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateProjectDetailsMutation.isPending}
                  className="flex-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-60 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  {updateProjectDetailsMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirms */}
      <ConfirmDialog
        open={!!deletingPayment}
        onClose={() => setDeletingPayment(null)}
        onConfirm={() => deletingPayment && deletePaymentMutation.mutate(deletingPayment.id)}
        title="Delete payment schedule?"
        description={`Are you sure you want to remove milestone "${deletingPayment?.title}" (${formatCurrency(Number(deletingPayment?.amount || 0))})?`}
        confirmLabel="Delete"
        loading={deletePaymentMutation.isPending}
      />

      <ConfirmDialog
        open={!!deletingDoc}
        onClose={() => setDeletingDoc(null)}
        onConfirm={() => deletingDoc && deleteDocMutation.mutate(deletingDoc.id)}
        title="Delete document?"
        description={`Are you sure you want to delete "${deletingDoc?.name}"?`}
        confirmLabel="Delete"
        loading={deleteDocMutation.isPending}
      />

      <ConfirmDialog
        open={!!deletingInvoice}
        onClose={() => setDeletingInvoice(null)}
        onConfirm={() => deletingInvoice && deleteInvoiceMutation.mutate(deletingInvoice.id)}
        title="Delete invoice?"
        description={`Are you sure you want to delete invoice "${deletingInvoice?.invoice_number || deletingInvoice?.name}"?`}
        confirmLabel="Delete"
        loading={deleteInvoiceMutation.isPending}
      />

      <ConfirmDialog
        open={!!deletingExpense}
        onClose={() => setDeletingExpense(null)}
        onConfirm={() => deletingExpense && deleteExpenseMutation.mutate(deletingExpense.id)}
        title="Delete expense?"
        description={`Are you sure you want to delete "${deletingExpense?.title}" (${formatCurrency(Number(deletingExpense?.amount || 0))})?`}
        confirmLabel="Delete"
        loading={deleteExpenseMutation.isPending}
      />

      {/* Mobile Floating Action Button (FAB) */}
      <div className="sm:hidden fixed bottom-20 right-4 z-40">
        <div className="relative">
          {mobileActionMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40 bg-black/60"
                onClick={() => setMobileActionMenuOpen(false)}
              />
              <div className="absolute bottom-full right-0 mb-2.5 w-44 z-50 rounded-xl bg-[#0D0D0D] border border-[#252525] p-1">
                <button
                  type="button"
                  onClick={handleOpenAddSchedule}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-white hover:bg-[#00E5F0]/10 hover:text-[#00E5F0] transition-colors cursor-pointer"
                >
                  <CreditCard className="h-3.5 w-3.5 text-[#00E5F0]" />
                  <span>Add Schedule</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenAddExpense}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-white hover:bg-red-500/10 hover:text-red-400 transition-colors cursor-pointer"
                >
                  <Receipt className="h-3.5 w-3.5 text-red-400" />
                  <span>Add Expense</span>
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileActionMenuOpen((prev) => !prev)}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 transition-colors cursor-pointer"
            aria-label="Add Schedule or Expense"
            title="Add Schedule or Expense"
          >
            <Plus
              className={cn(
                'h-5 w-5 transition-transform duration-200',
                mobileActionMenuOpen && 'rotate-45'
              )}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
