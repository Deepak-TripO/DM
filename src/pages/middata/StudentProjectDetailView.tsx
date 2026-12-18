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
    <div className="space-y-4">
      {/* Top Breadcrumb & Folder Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[#252525]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] cursor-pointer transition-colors"
            title="Back to Student Projects"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#00E5F0]/15 text-[#00E5F0] border border-[#00E5F0]/30 font-semibold text-xs">
              {(entry.student_name || 'SP').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-medium text-[#00E5F0] uppercase tracking-wider">
                  {entry.project_domain}
                </span>
                <span className="text-[10px] text-[#BDBDBD]">
                  &middot; Created {entry.created_at ? formatDate(entry.created_at) : '—'}
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                {entry.project_title}
              </h1>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setEditEntryModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit Entry</span>
          </button>
        </div>
      </div>

      {/* Single Main Section Box: A. Student Details + B. Project Requirements */}
      <div className="rounded-xl bg-[#0D0D0D] p-4 space-y-4 border border-[#252525]">
        {/* A. Student Details */}
        <div className="space-y-2.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00E5F0] border-b border-[#252525] pb-1.5">
            Student Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Name
              </p>
              <p className="text-xs font-semibold text-white break-words">
                {entry.student_name}
              </p>
            </div>

            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Mobile Number
              </p>
              <a
                href={`tel:${entry.mobile_number}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:underline break-all"
              >
                <Phone className="h-3 w-3 shrink-0" />
                <span>{entry.mobile_number}</span>
              </a>
            </div>

            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                College Name
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-white break-words">
                <GraduationCap className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                <span>{entry.college_name}</span>
              </p>
            </div>

            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Studying Year
              </p>
              <p className="text-xs font-medium text-white">
                {entry.studying_year}
              </p>
            </div>

            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Location
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-white break-words">
                <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>{entry.location}</span>
              </p>
            </div>
          </div>
        </div>

        {/* B. Project Requirements */}
        <div className="space-y-2.5 pt-2 border-t border-[#252525]">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00E5F0] border-b border-[#252525] pb-1.5">
            Project Requirements
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Project Domain
              </p>
              <p className="text-xs font-semibold text-[#00E5F0] break-words">
                {entry.project_domain}
              </p>
            </div>

            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Project Title
              </p>
              <p className="text-xs font-semibold text-white break-words">
                {entry.project_title}
              </p>
            </div>

            <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Budget
              </p>
              <p className="text-xs font-semibold text-emerald-400">
                {formatCurrency(parseFloat(budgetAmount) || entry.budget)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Financial Summary Dashboard (4 KPI Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <div className="flex items-center justify-between text-[10px] font-medium text-[#BDBDBD] uppercase tracking-wider">
            <span className="truncate">Project Budget</span>
            <button
              type="button"
              onClick={() => setIsEditingBudget(true)}
              className="text-[#00E5F0] hover:underline text-[10px] font-medium cursor-pointer shrink-0 ml-1"
            >
              Edit
            </button>
          </div>
          <p className="text-sm sm:text-base font-semibold text-[#00E5F0] truncate">
            {formatCurrency(parseFloat(budgetAmount) || entry.budget)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <p className="text-[10px] font-medium text-[#BDBDBD] uppercase tracking-wider truncate">
            Total Scheduled
          </p>
          <p className="text-sm sm:text-base font-semibold text-white truncate">
            {formatCurrency(totalScheduledAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <p className="text-[10px] font-medium text-emerald-400 uppercase tracking-wider truncate">
            Total Paid
          </p>
          <p className="text-sm sm:text-base font-semibold text-emerald-400 truncate">
            {formatCurrency(totalPaidAmount)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] p-3 space-y-0.5 border border-[#252525]">
          <p className="text-[10px] font-medium text-amber-400 uppercase tracking-wider truncate">
            Remaining
          </p>
          <p className="text-sm sm:text-base font-semibold text-amber-400 truncate">
            {formatCurrency(remainingAmount)}
          </p>
        </div>
      </div>

      {/* Inline Budget Editor */}
      {isEditingBudget && (
        <form
          onSubmit={handleSaveBudget}
          className="rounded-xl bg-[#0D0D0D] p-3.5 flex flex-col sm:flex-row items-center gap-2.5 border border-[#00E5F0]/50"
        >
          <div className="flex-1 w-full">
            <label className="block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider mb-1">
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
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-1.5 text-xs font-semibold text-white focus:border-[#00E5F0] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto self-end">
            <button
              type="submit"
              disabled={updateBudgetMutation.isPending}
              className="flex-1 sm:flex-initial rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors"
            >
              {updateBudgetMutation.isPending ? 'Saving...' : 'Save Budget'}
            </button>
            <button
              type="button"
              onClick={() => {
                setBudgetAmount(String(entry.budget));
                setIsEditingBudget(false);
              }}
              className="flex-1 sm:flex-initial rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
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
          <span>Invoices ({invoices.length + generatedInvoices.length})</span>
        </button>
      </div>

      {/* PAYMENT SCHEDULE */}
      {(activeTab === 'overview' || activeTab === 'payments') && (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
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
            <div className="overflow-x-auto rounded-lg border border-[#252525]">
              <table className="w-full text-left text-xs border-collapse min-w-[650px]">
                <thead>
                  <tr className="bg-black text-[#BDBDBD] uppercase tracking-wider font-semibold text-[11px] border-b border-[#252525]">
                    <th className="py-2.5 px-3">Title / Milestone</th>
                    <th className="py-2.5 px-3">Scheduled Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Payment Method</th>
                    <th className="py-2.5 px-3">Notes</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-center w-20">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252525] text-white">
                  {payments.map((p) => (
                    <tr key={p.id} className="transition-colors hover:bg-black/60">
                      <td className="py-2.5 px-3 font-medium text-xs text-white">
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
                      <td className="py-2.5 px-3 text-[#BDBDBD] max-w-xs truncate">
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

      {/* DOCUMENTS & INVOICES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(activeTab === 'overview' || activeTab === 'documents') && (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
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
                No documents uploaded yet. Click Upload to attach abstracts or briefs.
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

        {(activeTab === 'overview' || activeTab === 'invoices') && (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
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

            {taskId && (
              <ProjectGeneratedInvoicesList
                taskId={taskId}
                projectType="student_project"
                projectId={entry.id}
                projectLabel={entry.project_title}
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
                  placeholder="e.g. Advance Payment"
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
                      {PAYMENT_METHODS.map((method) => (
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
                        placeholder="e.g. Demand Draft, Wire"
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
                  disabled={
                    paymentMutation.isPending || !paymentForm.title.trim() || !paymentForm.amount
                  }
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

      {/* Invoice Modal */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => !invoiceMutation.isPending && setInvoiceModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">
                Upload Student Invoice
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
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 transition-colors cursor-pointer"
          aria-label="Add Schedule"
          title="Add Schedule"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
