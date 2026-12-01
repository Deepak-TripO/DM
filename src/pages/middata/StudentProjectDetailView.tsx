import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type StudentProjectEntry,
  type StudentProjectInput,
  updateStudentProjectEntry,
  updateStudentProjectBudget,
  getStudentProjectPayments,
  createStudentProjectPayment,
  updateStudentProjectPayment,
  deleteStudentProjectPayment,
  type StudentProjectPaymentSchedule,
  getStudentProjectDocuments,
  uploadStudentProjectDocument,
  deleteStudentProjectDocument,
  type StudentProjectDocument,
  getStudentProjectInvoices,
  uploadStudentProjectInvoice,
  deleteStudentProjectInvoice,
  type StudentProjectInvoice,
} from '@/services/studentProjectService';
import { formatDate, formatBytes } from '@/utils';
import { getMidDataInvoicesForProject } from '@/services/midDataInvoiceService';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ProjectGeneratedInvoicesList } from './ProjectGeneratedInvoicesList';
import { StudentProjectModal } from './StudentProjectModal';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  CreditCard,
  FileText,
  FileSpreadsheet,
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
  Sparkles,
  Phone,
  GraduationCap,
  MapPin,
} from 'lucide-react';
import { toast } from 'sonner';

const PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Net Banking',
  'Other',
] as const;

interface StudentProjectDetailViewProps {
  entry: StudentProjectEntry;
  taskId: string;
  onBack: () => void;
  onEntryUpdated: (updated: StudentProjectEntry) => void;
}

type DetailTab = 'overview' | 'payments' | 'documents' | 'invoices';

function formatCurrency(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(val);
}

function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Student Project folder detail view following the exact MID DATA Project detail pattern.
 */
export function StudentProjectDetailView({
  entry,
  taskId,
  onBack,
  onEntryUpdated,
}: StudentProjectDetailViewProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [editEntryModalOpen, setEditEntryModalOpen] = useState(false);

  // Budget Edit State
  const [budgetAmount, setBudgetAmount] = useState(String(entry.budget || ''));
  const [isEditingBudget, setIsEditingBudget] = useState(false);

  useEffect(() => {
    setBudgetAmount(String(entry.budget || ''));
  }, [entry.budget]);

  // Queries
  const { data: payments = [], isLoading: loadingPayments } = useQuery({
    queryKey: ['midDataSpPayments', entry.id],
    queryFn: () => getStudentProjectPayments(entry.id),
  });

  const { data: documents = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['midDataSpDocs', entry.id],
    queryFn: () => getStudentProjectDocuments(entry.id),
  });

  const { data: invoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ['midDataSpInvoices', entry.id],
    queryFn: () => getStudentProjectInvoices(entry.id),
  });

  const { data: generatedInvoices = [], isLoading: loadingGeneratedInvoices } = useQuery({
    queryKey: ['midDataInvoices', taskId, 'student_project', entry.id],
    queryFn: () => getMidDataInvoicesForProject(taskId, 'student_project', entry.id),
    enabled: Boolean(taskId && entry.id),
  });

  // Financial Calculations
  const { totalScheduledAmount, totalPaidAmount, remainingAmount } = useMemo(() => {
    let scheduled = 0;
    let paid = 0;

    payments.forEach((p) => {
      const amt = Number(p.amount) || 0;
      scheduled += amt;
      if (p.status === 'Paid') {
        paid += amt;
      }
    });

    const projectBudget = parseFloat(budgetAmount) || entry.budget || 0;
    const remaining = Math.max(0, projectBudget - paid);

    return {
      totalScheduledAmount: scheduled,
      totalPaidAmount: paid,
      remainingAmount: remaining,
    };
  }, [payments, budgetAmount, entry.budget]);

  // Edit Student Project Entry Details Mutation
  const editEntryMutation = useMutation({
    mutationFn: (values: StudentProjectInput) =>
      updateStudentProjectEntry(taskId, entry.id, values),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['midDataStudentProjects', taskId] });
      if (updated) {
        onEntryUpdated(updated);
      }
      setEditEntryModalOpen(false);
      toast.success('Student project details updated');
    },
    onError: () => toast.error('Failed to update student project details'),
  });

  // Update Budget Mutation
  const updateBudgetMutation = useMutation({
    mutationFn: (newBudget: number) => updateStudentProjectBudget(taskId, entry.id, newBudget),
    onSuccess: (_, newBudget) => {
      queryClient.invalidateQueries({ queryKey: ['midDataStudentProjects', taskId] });
      onEntryUpdated({ ...entry, budget: newBudget });
      setIsEditingBudget(false);
      toast.success(`Project budget updated to ${formatCurrency(newBudget)}`);
    },
    onError: () => toast.error('Failed to update project budget'),
  });

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(budgetAmount);
    if (isNaN(val) || val < 0) {
      toast.error('Please enter a valid non-negative amount');
      return;
    }
    updateBudgetMutation.mutate(val);
  };

  // Payment Schedule State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<StudentProjectPaymentSchedule | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<StudentProjectPaymentSchedule | null>(null);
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
      if (isNaN(amt) || amt < 0) throw new Error('Please enter a valid amount.');
      if (paymentForm.status === 'Paid') {
        if (!paymentForm.payment_method) throw new Error('Please select a payment method.');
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
        await updateStudentProjectPayment(editingPayment.id, {
          title: paymentForm.title.trim(),
          date: paymentForm.date,
          amount: amt,
          status: paymentForm.status,
          payment_method: methodVal,
          payment_method_custom: customVal,
          notes: paymentForm.notes.trim() || undefined,
        });
      } else {
        await createStudentProjectPayment({
          student_project_id: entry.id,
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
      queryClient.invalidateQueries({ queryKey: ['midDataSpPayments', entry.id] });
      setPaymentModalOpen(false);
      setEditingPayment(null);
      toast.success(editingPayment ? 'Payment schedule updated' : 'Payment schedule added');
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to save payment schedule';
      toast.error(message);
    },
  });

  const deletePaymentMutation = useMutation({
    mutationFn: (id: string) => deleteStudentProjectPayment(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataSpPayments', entry.id] });
      setDeletingPayment(null);
      toast.success('Payment schedule deleted');
    },
    onError: () => toast.error('Failed to delete payment schedule'),
  });

  // Document State
  const [deletingDoc, setDeletingDoc] = useState<StudentProjectDocument | null>(null);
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
      await uploadStudentProjectDocument(entry.id, file);
      queryClient.invalidateQueries({ queryKey: ['midDataSpDocs', entry.id] });
      toast.success(`Document "${file.name}" uploaded successfully`);
    } catch {
      toast.error('Failed to upload document');
    } finally {
      setIsUploadingDoc(false);
      e.target.value = '';
    }
  };

  const deleteDocMutation = useMutation({
    mutationFn: (id: string) => deleteStudentProjectDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataSpDocs', entry.id] });
      setDeletingDoc(null);
      toast.success('Document deleted');
    },
    onError: () => toast.error('Failed to delete document'),
  });

  // Invoice State
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState<StudentProjectInvoice | null>(null);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceForm, setInvoiceForm] = useState({
    invoice_date: new Date().toISOString().split('T')[0],
    amount: '',
  });

  const invoiceMutation = useMutation({
    mutationFn: async () => {
      if (!invoiceFile) throw new Error('Please select an invoice file');
      return uploadStudentProjectInvoice(entry.id, invoiceFile, {
        invoice_date: invoiceForm.invoice_date,
        amount: parseFloat(invoiceForm.amount) || 0,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataSpInvoices', entry.id] });
      setInvoiceModalOpen(false);
      setInvoiceFile(null);
      setInvoiceForm({ invoice_date: new Date().toISOString().split('T')[0], amount: '' });
      toast.success('Invoice uploaded successfully');
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Failed to upload invoice';
      toast.error(message);
    },
  });

  const deleteInvoiceMutation = useMutation({
    mutationFn: (id: string) => deleteStudentProjectInvoice(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataSpInvoices', entry.id] });
      setDeletingInvoice(null);
      toast.success('Invoice deleted');
    },
    onError: () => toast.error('Failed to delete invoice'),
  });

  const handleOpenAddSchedule = () => {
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

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Folder Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--color-border-light)]/40">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            title="Back to Student Projects"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl neu-circle bg-[#E0F2FE] text-[#0EA5E9] font-black text-sm">
              {(entry.student_name || 'SP').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] sm:text-[11px] font-bold text-[#0EA5E9] uppercase tracking-wider">
                  {entry.project_domain}
                </span>
                <span className="text-[9px] sm:text-[10px] font-semibold text-[var(--color-text-tertiary)]">
                  &middot; Created {entry.created_at ? formatDate(entry.created_at) : '—'}
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-black text-[var(--color-text-primary)] tracking-tight truncate">
                {entry.project_title}
              </h1>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setEditEntryModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl neu-btn px-3 py-1.5 text-xs font-bold text-[var(--color-text-primary)] hover:text-[#0EA5E9] cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-[#0EA5E9]" />
            <span>Edit Entry</span>
          </button>
          <div className="flex items-center gap-2 rounded-xl neu-card px-3 py-1.5 text-xs font-bold border border-[#0EA5E9]/30 bg-[#E0F2FE]/20 text-[#0EA5E9]">
            <Sparkles className="h-3.5 w-3.5 text-[#0EA5E9]" />
            <span className="text-[11px]">Student Project Active</span>
          </div>
        </div>
      </div>

      {/* Single Main Section Box: A. Student Details + B. Project Requirements */}
      <div className="rounded-3xl neu-card p-5 space-y-5 border border-[#0EA5E9]/20">
        {/* A. Student Details */}
        <div className="space-y-3">
          <h2 className="text-xs font-black uppercase tracking-wider text-[#0EA5E9] border-b border-[var(--color-border-light)]/40 pb-2">
            Student Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Name
              </p>
              <p className="text-xs font-black text-[var(--color-text-primary)] break-words">
                {entry.student_name}
              </p>
            </div>

            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Mobile Number
              </p>
              <a
                href={`tel:${entry.mobile_number}`}
                className="inline-flex items-center gap-1 text-xs font-black text-emerald-500 hover:underline break-all"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span>{entry.mobile_number}</span>
              </a>
            </div>

            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                College Name
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-primary)] break-words">
                <GraduationCap className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                <span>{entry.college_name}</span>
              </p>
            </div>

            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Studying Year
              </p>
              <p className="text-xs font-bold text-[var(--color-text-primary)]">
                {entry.studying_year}
              </p>
            </div>

            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Location
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-primary)] break-words">
                <MapPin className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span>{entry.location}</span>
              </p>
            </div>
          </div>
        </div>

        {/* B. Project Requirements */}
        <div className="space-y-3 pt-1 border-t border-[var(--color-border-light)]/40">
          <h2 className="text-xs font-black uppercase tracking-wider text-[#8B5CF6] border-b border-[var(--color-border-light)]/40 pb-2">
            Project Requirements
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Project Domain
              </p>
              <p className="text-xs font-black text-[#0EA5E9] break-words">
                {entry.project_domain}
              </p>
            </div>

            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Project Title
              </p>
              <p className="text-xs font-black text-[var(--color-text-primary)] break-words">
                {entry.project_title}
              </p>
            </div>

            <div className="rounded-2xl neu-pressed p-3 space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)]">
                Budget
              </p>
              <p className="text-xs font-black text-emerald-600">
                {formatCurrency(parseFloat(budgetAmount) || entry.budget)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Financial Summary Dashboard (4 KPI Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5">
        <div className="rounded-xl sm:rounded-2xl neu-card p-2.5 sm:p-4 space-y-0.5 sm:space-y-1 border border-[#8B5CF6]/20">
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-extrabold text-[var(--color-text-secondary)] uppercase tracking-tight sm:tracking-wider">
            <span className="truncate">Project Budget</span>
            <button
              type="button"
              onClick={() => setIsEditingBudget(true)}
              className="text-[#8B5CF6] hover:underline text-[9px] sm:text-[10px] font-bold cursor-pointer shrink-0 ml-1"
            >
              Edit
            </button>
          </div>
          <p className="text-xs sm:text-base lg:text-lg font-black text-[#8B5CF6] truncate">
            {formatCurrency(parseFloat(budgetAmount) || entry.budget)}
          </p>
        </div>

        <div className="rounded-xl sm:rounded-2xl neu-card p-2.5 sm:p-4 space-y-0.5 sm:space-y-1">
          <p className="text-[10px] sm:text-[11px] font-extrabold text-[var(--color-text-secondary)] uppercase tracking-tight sm:tracking-wider truncate">
            Total Scheduled
          </p>
          <p className="text-xs sm:text-base lg:text-lg font-black text-[var(--color-text-primary)] truncate">
            {formatCurrency(totalScheduledAmount)}
          </p>
        </div>

        <div className="rounded-xl sm:rounded-2xl neu-card p-2.5 sm:p-4 space-y-0.5 sm:space-y-1 border border-emerald-500/20">
          <p className="text-[10px] sm:text-[11px] font-extrabold text-emerald-600 uppercase tracking-tight sm:tracking-wider truncate">
            Total Paid
          </p>
          <p className="text-xs sm:text-base lg:text-lg font-black text-emerald-600 truncate">
            {formatCurrency(totalPaidAmount)}
          </p>
        </div>

        <div className="rounded-xl sm:rounded-2xl neu-card p-2.5 sm:p-4 space-y-0.5 sm:space-y-1 border border-amber-500/20">
          <p className="text-[10px] sm:text-[11px] font-extrabold text-amber-600 uppercase tracking-tight sm:tracking-wider truncate">
            Remaining
          </p>
          <p className="text-xs sm:text-base lg:text-lg font-black text-amber-600 truncate">
            {formatCurrency(remainingAmount)}
          </p>
        </div>
      </div>

      {/* Inline Budget Editor */}
      {isEditingBudget && (
        <form
          onSubmit={handleSaveBudget}
          className="rounded-2xl neu-card p-4 flex flex-col sm:flex-row items-center gap-3 border border-[#8B5CF6]/40 bg-[#F3E8FF]/10 animate-in fade-in duration-150"
        >
          <div className="flex-1 w-full">
            <label className="block text-[11px] font-extrabold text-[var(--color-text-secondary)] uppercase tracking-wider mb-1">
              Update Student Project Budget (₹)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              placeholder="0.00"
              required
              autoFocus
              className="w-full rounded-xl neu-input px-3 py-2 text-sm font-black text-[var(--color-text-primary)]"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto self-end">
            <button
              type="submit"
              disabled={updateBudgetMutation.isPending}
              className="flex-1 sm:flex-initial rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white shadow-md disabled:opacity-60 cursor-pointer"
            >
              {updateBudgetMutation.isPending ? 'Saving...' : 'Save Budget'}
            </button>
            <button
              type="button"
              onClick={() => {
                setBudgetAmount(String(entry.budget));
                setIsEditingBudget(false);
              }}
              className="flex-1 sm:flex-initial rounded-xl neu-btn px-3 py-2 text-xs font-bold text-[var(--color-text-primary)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Navigation Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={cn(
            'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            activeTab === 'overview'
              ? 'neu-pressed text-[#8B5CF6] font-extrabold border border-[#8B5CF6]/30 bg-[#F3E8FF]/20 shadow-xs'
              : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          )}
        >
          <Layers className="h-4 w-4" />
          <span>Financial Entry Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={cn(
            'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            activeTab === 'payments'
              ? 'neu-pressed text-[#8B5CF6] font-extrabold border border-[#8B5CF6]/30 bg-[#F3E8FF]/20 shadow-xs'
              : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          )}
        >
          <CreditCard className="h-4 w-4" />
          <span>Payment Schedule ({payments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('documents')}
          className={cn(
            'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            activeTab === 'documents'
              ? 'neu-pressed text-[#8B5CF6] font-extrabold border border-[#8B5CF6]/30 bg-[#F3E8FF]/20 shadow-xs'
              : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          )}
        >
          <FileText className="h-4 w-4" />
          <span>Documents ({documents.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('invoices')}
          className={cn(
            'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            activeTab === 'invoices'
              ? 'neu-pressed text-[#8B5CF6] font-extrabold border border-[#8B5CF6]/30 bg-[#F3E8FF]/20 shadow-xs'
              : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          )}
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span>Invoices ({invoices.length + generatedInvoices.length})</span>
        </button>
      </div>

      {/* PAYMENT SCHEDULE */}
      {(activeTab === 'overview' || activeTab === 'payments') && (
        <div className="rounded-3xl neu-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl neu-circle text-[#8B5CF6]">
                <CreditCard className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[var(--color-text-primary)]">
                  Payment Schedule
                </h3>
                <p className="hidden sm:block text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  Scheduled milestones, due dates &amp; collection statuses
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenAddSchedule}
              className="hidden sm:flex items-center gap-1.5 rounded-xl neu-btn-primary px-3 py-1.5 text-xs font-bold text-white shadow-md hover:scale-[1.02] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Schedule</span>
            </button>
          </div>

          {loadingPayments ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
            </div>
          ) : payments.length === 0 ? (
            <div className="rounded-2xl neu-pressed p-8 text-center text-xs font-semibold text-[var(--color-text-secondary)]">
              No payment schedule milestones added yet. Click &ldquo;Add Schedule&rdquo; to plan project payments.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--color-border-light)]/40">
              <table className="w-full text-left text-xs font-medium border-collapse min-w-[650px]">
                <thead>
                  <tr className="bg-[var(--color-surface-secondary)]/50 text-[var(--color-text-tertiary)] uppercase tracking-wider font-extrabold text-[11px] border-b border-[var(--color-border-light)]/60">
                    <th className="py-3 px-4">Title / Milestone</th>
                    <th className="py-3 px-4">Scheduled Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Payment Method</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center w-20">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-light)]/30 text-[var(--color-text-primary)]">
                  {payments.map((p) => (
                    <tr key={p.id} className="transition-colors hover:bg-[#8B5CF6]/5">
                      <td className="py-3 px-4 font-bold text-sm text-[var(--color-text-primary)]">
                        {p.title}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[var(--color-text-secondary)] font-semibold">
                        {formatDate(p.date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider',
                            p.status === 'Paid'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : p.status === 'Overdue'
                              ? 'bg-red-500/10 text-red-600'
                              : 'bg-amber-500/10 text-amber-600'
                          )}
                        >
                          {p.status === 'Paid' && <CheckCircle2 className="h-3 w-3" />}
                          {p.status === 'Overdue' && <AlertCircle className="h-3 w-3" />}
                          {p.status === 'Pending' && <Clock className="h-3 w-3" />}
                          <span>{p.status}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {p.status === 'Paid' && (p.payment_method || p.payment_method_custom) ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider bg-[#8B5CF6]/10 text-[#8B5CF6]">
                            {p.payment_method === 'Other' && p.payment_method_custom
                              ? p.payment_method_custom
                              : p.payment_method || 'Paid'}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-tertiary)] font-bold">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)] max-w-xs truncate">
                        {p.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-sm text-[var(--color-text-primary)] whitespace-nowrap">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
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
                            className="rounded-lg p-1.5 neu-btn text-green-600 hover:bg-green-500/10 transition-colors cursor-pointer"
                            title="Edit schedule"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingPayment(p)}
                            className="rounded-lg p-1.5 neu-btn text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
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

      {/* DOCUMENTS & INVOICES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(activeTab === 'overview' || activeTab === 'documents') && (
          <div className="rounded-3xl neu-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl neu-circle text-blue-500">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--color-text-primary)]">
                    Project Documents
                  </h3>
                  <p className="hidden sm:block text-[11px] font-semibold text-[var(--color-text-secondary)]">
                    Abstracts, project briefs &amp; files
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-1.5 rounded-xl neu-btn px-3 py-1.5 text-xs font-bold text-[#8B5CF6] hover:bg-[#8B5CF6]/10 transition-all cursor-pointer shadow-sm">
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
              <div className="flex h-28 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-2xl neu-pressed p-6 text-center text-xs font-semibold text-[var(--color-text-secondary)]">
                No documents uploaded yet. Click Upload to attach abstracts or briefs.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between p-3 rounded-2xl neu-card hover:neu-pressed transition-all text-xs"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
                      <FileText className="h-4 w-4 text-[#8B5CF6] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-extrabold text-[var(--color-text-primary)]">
                          {doc.name}
                        </p>
                        <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)]">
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
                          className="p-1.5 rounded-lg neu-btn text-blue-500 hover:bg-blue-500/10 cursor-pointer"
                          title="Download document"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletingDoc(doc)}
                        className="p-1.5 rounded-lg neu-btn text-red-500 hover:bg-red-500/10 cursor-pointer"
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

        {(activeTab === 'overview' || activeTab === 'invoices') && (
          <div className="rounded-3xl neu-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl neu-circle text-emerald-600">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--color-text-primary)]">
                    Invoices
                  </h3>
                  <p className="hidden sm:block text-[11px] font-semibold text-[var(--color-text-secondary)]">
                    Student billing invoices &amp; receipts
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="flex items-center gap-1.5 rounded-xl neu-btn px-3 py-1.5 text-xs font-bold text-emerald-600 hover:bg-emerald-500/10 transition-all cursor-pointer shadow-sm"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Invoice</span>
              </button>
            </div>

            {taskId && (
              <ProjectGeneratedInvoicesList
                taskId={taskId}
                projectType="student_project"
                projectId={entry.id}
                projectLabel={entry.project_title}
              />
            )}

            {loadingInvoices || loadingGeneratedInvoices ? (
              <div className="flex h-28 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
              </div>
            ) : invoices.length === 0 && generatedInvoices.length === 0 ? (
              <div className="rounded-2xl neu-pressed p-6 text-center text-xs font-semibold text-[var(--color-text-secondary)]">
                No invoices recorded yet. Save an invoice in Admin → Invoice or click Add Invoice.
              </div>
            ) : invoices.length > 0 ? (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between p-3 rounded-2xl neu-card hover:neu-pressed transition-all text-xs"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
                      <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-[var(--color-text-primary)] truncate">
                            {inv.invoice_number || inv.name}
                          </span>
                          {inv.amount ? (
                            <span className="text-[11px] font-black text-emerald-600">
                              {formatCurrency(inv.amount)}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)] truncate">
                          {inv.name} &middot; {formatDate(inv.invoice_date || inv.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      {inv.file_data && (
                        <button
                          type="button"
                          onClick={() => downloadDataUrl(inv.file_data!, inv.name)}
                          className="p-1.5 rounded-lg neu-btn text-emerald-600 hover:bg-emerald-500/10 cursor-pointer"
                          title="Download invoice"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletingInvoice(inv)}
                        className="p-1.5 rounded-lg neu-btn text-red-500 hover:bg-red-500/10 cursor-pointer"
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

      {/* Edit Student Project Entry Modal */}
      <StudentProjectModal
        open={editEntryModalOpen}
        onClose={() => setEditEntryModalOpen(false)}
        onSave={(values) => editEntryMutation.mutateAsync(values).then(() => undefined)}
        initialData={entry}
        isSubmitting={editEntryMutation.isPending}
      />

      {/* Payment Schedule Modal */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => !paymentMutation.isPending && setPaymentModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-3xl neu-modal p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
              <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">
                {editingPayment ? 'Edit Payment Schedule' : 'Add Payment Schedule'}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                paymentMutation.mutate();
              }}
              className="space-y-3.5 text-xs font-bold"
            >
              <div>
                <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Payment Title / Milestone *
                </label>
                <input
                  type="text"
                  value={paymentForm.title}
                  onChange={(e) => setPaymentForm({ ...paymentForm, title: e.target.value })}
                  placeholder="e.g. Advance Payment"
                  required
                  autoFocus
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Scheduled Date *
                  </label>
                  <input
                    type="date"
                    value={paymentForm.date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    required
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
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
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm font-black text-[var(--color-text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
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
                  className="w-full rounded-xl neu-input px-3 py-2.5 text-sm text-[var(--color-text-primary)] font-bold"
                >
                  <option value="Pending">Pending</option>
                  <option value="Paid">Paid</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </div>

              {paymentForm.status === 'Paid' && (
                <div className="space-y-3 p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 animate-in fade-in duration-150">
                  <div>
                    <label className="mb-1 block text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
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
                      className="w-full rounded-xl neu-input px-3 py-2.5 text-sm text-[var(--color-text-primary)] font-bold"
                    >
                      <option value="">Select Payment Method...</option>
                      {PAYMENT_METHODS.map((method) => (
                        <option key={method} value={method}>
                          {method}
                        </option>
                      ))}
                    </select>
                  </div>

                  {paymentForm.payment_method === 'Other' && (
                    <div className="animate-in fade-in duration-150">
                      <label className="mb-1 block text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                        Specify Payment Method *
                      </label>
                      <input
                        type="text"
                        value={paymentForm.payment_method_custom}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, payment_method_custom: e.target.value })
                        }
                        placeholder="e.g. Demand Draft, Wire"
                        required
                        className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Notes
                </label>
                <input
                  type="text"
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  placeholder="Optional notes or remarks"
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="flex-1 rounded-xl neu-btn px-4 py-2 text-xs font-bold text-[var(--color-text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    paymentMutation.isPending || !paymentForm.title.trim() || !paymentForm.amount
                  }
                  className="flex-1 rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white shadow-md disabled:opacity-60 flex items-center justify-center gap-1"
                >
                  {paymentMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Save Schedule'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => !invoiceMutation.isPending && setInvoiceModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-3xl neu-modal p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
              <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">
                Upload Student Invoice
              </h3>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                invoiceMutation.mutate();
              }}
              className="space-y-3.5 text-xs font-bold"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Invoice Date
                  </label>
                  <input
                    type="date"
                    value={invoiceForm.invoice_date}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, invoice_date: e.target.value })
                    }
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={invoiceForm.amount}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm font-black text-[var(--color-text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Select Invoice File (PDF, Image, Doc) *
                </label>
                <input
                  type="file"
                  required
                  onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl neu-input p-2 text-xs text-[var(--color-text-primary)] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#8B5CF6]/10 file:text-[#8B5CF6]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(false)}
                  className="flex-1 rounded-xl neu-btn px-4 py-2 text-xs font-bold text-[var(--color-text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={invoiceMutation.isPending || !invoiceFile}
                  className="flex-1 rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white shadow-md disabled:opacity-60 flex items-center justify-center gap-1"
                >
                  {invoiceMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Upload Invoice'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Dialogs */}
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

      {/* Mobile Floating Action Button (FAB) */}
      <div className="sm:hidden fixed bottom-20 right-4 z-40">
        <button
          type="button"
          onClick={handleOpenAddSchedule}
          className="flex h-12 w-12 items-center justify-center rounded-2xl neu-btn-primary text-white shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer"
          aria-label="Add Schedule"
          title="Add Schedule"
        >
          <Plus className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
}
