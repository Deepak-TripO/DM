import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  INVOICE_PAYMENT_METHODS,
  DEFAULT_TEMPLATE_DEFAULTS,
  DEFAULT_TEMPLATE_LOGO_SENTINEL,
  getDefaultInvoiceTemplate,
  getMidDataInvoiceTemplate,
  saveMidDataInvoiceTemplate,
  getMidDataInvoices,
  createMidDataInvoice,
  updateMidDataInvoice,
  deleteMidDataInvoice,
  type InvoicePaymentMethod,
  type MidDataInvoiceItem,
  type MidDataInvoiceProjectSnapshot,
  type MidDataInvoiceProjectType,
  type MidDataInvoiceRecord,
  type MidDataInvoiceTemplate,
} from '@/services/midDataInvoiceService';
import suppliedInvoiceTemplateImg from '@/assets/mid-data-invoice-template.jpg';
import {
  getStudentProjectEntries,
  type StudentProjectEntry,
} from '@/services/studentProjectService';
import {
  getMidFinanceProjects,
  normalizeProjectStatus,
  type MidFinanceProject,
} from '@/services/midFinanceProjectService';
import { useAuth } from '@/features/auth/AuthProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  InvoiceDocument,
  exportInvoiceToPdf,
  printInvoiceSheet,
  type InvoiceDocumentData,
} from './InvoiceDocument';
import { cn } from '@/lib/utils';
import {
  ShieldCheck,
  FileText,
  ArrowLeft,
  ArrowRight,
  Plus,
  LayoutTemplate,
  Calendar,
  GraduationCap,
  FolderKanban,
  CreditCard,
  Save,
  Printer,
  Download,
  Eye,
  Pencil,
  Trash2,
  Upload,
  X,
  Loader2,
  Building2,
  CheckCircle2,
  Mail,
  Globe,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataAdminSectionProps {
  taskId: string;
  resetSignal?: number;
}

interface EntryItemRow {
  item_name: string;
  amount: string;
}

interface EntryItemError {
  item_name?: string;
  amount?: string;
}

interface EntryFormErrors {
  date?: string;
  project_type?: string;
  project_id?: string;
  items?: EntryItemError[];
  payment_method?: string;
  payment_method_custom?: string;
}

interface TemplateFormErrors {
  company_name?: string;
  company_address?: string;
  company_email?: string;
  company_website?: string;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function isValidWebsiteUrl(website: string): boolean {
  const trimmed = website.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname.includes('.') && !parsed.hostname.startsWith('.') && !parsed.hostname.endsWith('.');
  } catch {
    return false;
  }
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function buildProjectSnapshot(
  projectType: MidDataInvoiceProjectType,
  studentProjects: StudentProjectEntry[],
  projects: MidFinanceProject[],
  projectId: string
): MidDataInvoiceProjectSnapshot | null {
  if (projectType === 'student_project') {
    const sp = studentProjects.find((item) => item.id === projectId);
    if (!sp) return null;
    return {
      project_type: 'student_project',
      project_id: sp.id,
      primary_name: sp.student_name,
      secondary_name: sp.project_title,
      college_name: sp.college_name,
      studying_year: sp.studying_year,
      location: sp.location,
      mobile_number: sp.mobile_number,
      project_domain: sp.project_domain,
    };
  }

  const proj = projects.find((item) => item.id === projectId);
  if (!proj) return null;
  return {
    project_type: 'project',
    project_id: proj.id,
    primary_name: proj.company_name,
    secondary_name: proj.project_name,
    location: proj.address || undefined,
    mobile_number: proj.mobile_number || undefined,
  };
}

/**
 * MID DATA -> Admin -> Invoice management workspace (Entry + Template customization + Saved Invoices).
 */
export function MidDataAdminSection({ taskId, resetSignal }: MidDataAdminSectionProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const adminView = searchParams.get('adminView') === 'invoice' ? 'invoice' : 'menu';
  const invoiceTab = searchParams.get('invoiceTab') === 'template' ? 'template' : 'entry';

  const prevResetSignalRef = useRef(resetSignal ?? 0);
  const saveInvoiceLockRef = useRef(false);
  const entryFormRef = useRef<HTMLDivElement>(null);
  const modalInvoiceRef = useRef<HTMLDivElement>(null);
  const templatePreviewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const currentSignal = resetSignal ?? 0;
    if (currentSignal > 0 && currentSignal !== prevResetSignalRef.current) {
      prevResetSignalRef.current = currentSignal;
      setSearchParams((prev) => {
        if (!prev.has('adminView') && !prev.has('invoiceTab')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('adminView');
        next.delete('invoiceTab');
        return next;
      });
    } else {
      prevResetSignalRef.current = currentSignal;
    }
  }, [resetSignal, setSearchParams]);

  const openInvoiceSection = (tab: 'entry' | 'template' = 'entry') => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('adminView', 'invoice');
      next.set('invoiceTab', tab);
      return next;
    });
  };

  const backToAdminMenu = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('adminView');
      next.delete('invoiceTab');
      return next;
    });
  };

  // Queries: Stored projects (kept strictly separate), Invoice Template, Saved Invoices
  const { data: studentProjects = [], isLoading: loadingStudentProjects } = useQuery({
    queryKey: ['midDataStudentProjects', taskId, ''],
    queryFn: () => getStudentProjectEntries(taskId),
  });

  const { data: regularProjects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ['midFinanceProjects', taskId, ''],
    queryFn: () => getMidFinanceProjects(taskId),
  });

  const { data: savedTemplate, isLoading: loadingTemplate } = useQuery({
    queryKey: ['midDataInvoiceTemplate', taskId],
    queryFn: () => getMidDataInvoiceTemplate(taskId),
  });

  const { data: savedInvoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ['midDataInvoices', taskId],
    queryFn: () => getMidDataInvoices(taskId),
  });

  const activeTemplate = useMemo(
    () => savedTemplate || getDefaultInvoiceTemplate(taskId),
    [savedTemplate, taskId]
  );

  // Entry Form State
  const [editingInvoice, setEditingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [entryDate, setEntryDate] = useState(getTodayDateString());
  const [projectType, setProjectType] = useState<MidDataInvoiceProjectType>('student_project');
  const [description, setDescription] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [items, setItems] = useState<EntryItemRow[]>([{ item_name: '', amount: '' }]);
  const [paymentMethod, setPaymentMethod] = useState<InvoicePaymentMethod>('UPI');
  const [paymentMethodCustom, setPaymentMethodCustom] = useState('');
  const [entryErrors, setEntryErrors] = useState<EntryFormErrors>({});
  const [previewInvoiceData, setPreviewInvoiceData] = useState<InvoiceDocumentData | null>(null);

  // Template Form State
  const [companyName, setCompanyName] = useState(activeTemplate.company_name);
  const [companyLogo, setCompanyLogo] = useState<string | null>(activeTemplate.company_logo || null);
  const [companyAddress, setCompanyAddress] = useState(activeTemplate.company_address);
  const [companyEmail, setCompanyEmail] = useState(
    activeTemplate.company_email ?? DEFAULT_TEMPLATE_DEFAULTS.company_email
  );
  const [companyWebsite, setCompanyWebsite] = useState(
    activeTemplate.company_website ?? DEFAULT_TEMPLATE_DEFAULTS.company_website
  );
  const [termsAndConditions, setTermsAndConditions] = useState(
    activeTemplate.terms_and_conditions
  );
  const [templateErrors, setTemplateErrors] = useState<TemplateFormErrors>({});

  useEffect(() => {
    if (savedTemplate) {
      setCompanyName(savedTemplate.company_name);
      setCompanyLogo(savedTemplate.company_logo || null);
      setCompanyAddress(savedTemplate.company_address);
      setCompanyEmail(savedTemplate.company_email ?? DEFAULT_TEMPLATE_DEFAULTS.company_email);
      setCompanyWebsite(savedTemplate.company_website ?? DEFAULT_TEMPLATE_DEFAULTS.company_website);
      setTermsAndConditions(savedTemplate.terms_and_conditions);
    }
  }, [savedTemplate]);

  // Modal & Export State
  const [viewingInvoice, setViewingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const activeRegularProjects = useMemo(
    () =>
      regularProjects.filter(
        (proj) => normalizeProjectStatus(proj.status) === 'Active'
      ),
    [regularProjects]
  );

  const effectiveSelectedProjectId =
    projectType === 'project' &&
    selectedProjectId &&
    !loadingProjects &&
    editingInvoice?.project_id !== selectedProjectId &&
    !activeRegularProjects.some((proj) => proj.id === selectedProjectId)
      ? ''
      : selectedProjectId;

  const selectedSnapshot = useMemo(() => {
    const built = buildProjectSnapshot(
      projectType,
      studentProjects,
      regularProjects,
      effectiveSelectedProjectId
    );
    if (built) return built;
    if (
      editingInvoice &&
      editingInvoice.project_type === projectType &&
      editingInvoice.project_id === effectiveSelectedProjectId
    ) {
      return editingInvoice.project_snapshot;
    }
    return null;
  }, [projectType, studentProjects, regularProjects, effectiveSelectedProjectId, editingInvoice]);

  const resetInvoiceEntryForm = () => {
    setEditingInvoice(null);
    setEntryDate(getTodayDateString());
    setProjectType('student_project');
    setDescription('');
    setSelectedProjectId('');
    setItems([{ item_name: '', amount: '' }]);
    setPaymentMethod('UPI');
    setPaymentMethodCustom('');
    setEntryErrors({});
  };

  const handleStartEditInvoice = (inv: MidDataInvoiceRecord) => {
    setEditingInvoice(inv);
    setEntryDate(inv.invoice_date || getTodayDateString());
    setProjectType(inv.project_type);
    setDescription(inv.description ?? inv.project_snapshot?.finance_description ?? '');
    setSelectedProjectId(inv.project_id);
    setItems(
      inv.items && inv.items.length > 0
        ? inv.items.map((it) => ({ item_name: it.item_name, amount: String(it.amount) }))
        : [{ item_name: inv.item_name || '', amount: String(inv.amount || '') }]
    );
    setPaymentMethod(inv.payment_method);
    setPaymentMethodCustom(inv.payment_method_custom || '');
    setEntryErrors({});
    entryFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Mutations
  const createInvoiceMutation = useMutation({
    mutationFn: async (normalizedItems: MidDataInvoiceItem[]) => {
      if (!selectedSnapshot || !effectiveSelectedProjectId) {
        throw new Error('Please select a stored project record.');
      }
      const payload = {
        invoice_date: entryDate,
        project_type: projectType,
        project_id: effectiveSelectedProjectId,
        project_snapshot: selectedSnapshot,
        items: normalizedItems,
        description,
        payment_method: paymentMethod,
        payment_method_custom: paymentMethod === 'Other' ? paymentMethodCustom : undefined,
        template_snapshot: activeTemplate,
      };
      if (editingInvoice) {
        const updated = await updateMidDataInvoice(taskId, editingInvoice.id, payload, user?.id);
        return { action: 'updated' as const, record: updated };
      }
      const created = await createMidDataInvoice(taskId, payload, user?.id);
      return { action: 'created' as const, record: created };
    },
    onSuccess: ({ action, record }) => {
      queryClient.invalidateQueries({ queryKey: ['midDataInvoices'] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      toast.success(
        action === 'updated'
          ? `Invoice ${record.invoice_number} updated`
          : `Invoice ${record.invoice_number} saved and generated`
      );
      setPreviewInvoiceData(null);
      setViewingInvoice(record);
      resetInvoiceEntryForm();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save invoice');
    },
    onSettled: () => {
      saveInvoiceLockRef.current = false;
    },
  });

  const saveTemplateMutation = useMutation({
    mutationFn: () =>
      saveMidDataInvoiceTemplate(
        taskId,
        {
          company_name: companyName,
          company_logo: companyLogo,
          company_address: companyAddress,
          company_email: companyEmail,
          company_website: companyWebsite,
          terms_and_conditions: termsAndConditions,
        },
        user?.id
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData(['midDataInvoiceTemplate', taskId], saved);
      queryClient.invalidateQueries({ queryKey: ['midDataInvoiceTemplate', taskId] });
      toast.success('Invoice template saved successfully');
    },
    onError: () => {
      toast.error('Failed to save invoice template');
    },
  });

  const deleteInvoiceMutation = useMutation({
    mutationFn: (invoiceId: string) => deleteMidDataInvoice(taskId, invoiceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataInvoices'] });
      setDeletingInvoice(null);
      toast.success('Invoice deleted');
    },
    onError: () => toast.error('Failed to delete invoice'),
  });

  const handleProjectTypeChange = (nextType: MidDataInvoiceProjectType) => {
    setProjectType(nextType);
    setSelectedProjectId('');
    setItems((prev) =>
      prev.map((row, idx) => (idx === 0 ? { ...row, item_name: '' } : row))
    );
    setEntryErrors((prev) => ({
      ...prev,
      project_type: undefined,
      project_id: undefined,
      items: undefined,
    }));
  };

  const handleSelectProjectChange = (nextId: string) => {
    setSelectedProjectId(nextId);
    setEntryErrors((prev) => ({
      ...prev,
      project_id: undefined,
      items: undefined,
    }));

    if (projectType === 'project') {
      const chosenProject = activeRegularProjects.find((proj) => proj.id === nextId);
      const autoItemName = chosenProject ? chosenProject.project_name : '';
      setItems((prev) =>
        prev.map((row, idx) => (idx === 0 ? { ...row, item_name: autoItemName } : row))
      );
    }
  };

  const validateEntryForm = (): MidDataInvoiceItem[] | null => {
    const nextErrors: EntryFormErrors = {};
    if (!entryDate) nextErrors.date = 'Date is required.';
    if (!projectType) nextErrors.project_type = 'Project Type is required.';
    if (!effectiveSelectedProjectId || !selectedSnapshot) {
      nextErrors.project_id = `Please select a stored ${
        projectType === 'student_project' ? 'Student Project' : 'Project'
      }.`;
    }

    const itemErrors: EntryItemError[] = items.map((row) => {
      const err: EntryItemError = {};
      if (!row.item_name.trim()) err.item_name = 'Item Name is required.';
      const parsedAmt = parseFloat(row.amount);
      if (!row.amount.trim() || Number.isNaN(parsedAmt) || parsedAmt <= 0) {
        err.amount = 'Please enter a valid positive amount.';
      }
      return err;
    });
    if (itemErrors.some((err) => err.item_name || err.amount)) {
      nextErrors.items = itemErrors;
    }

    if (!paymentMethod) nextErrors.payment_method = 'Payment Method is required.';
    if (paymentMethod === 'Other' && !paymentMethodCustom.trim()) {
      nextErrors.payment_method_custom = 'Please enter the payment method.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setEntryErrors(nextErrors);
      toast.error('Please fill in all required invoice fields');
      return null;
    }

    setEntryErrors({});
    return items.map((row) => ({
      item_name: row.item_name.trim(),
      amount: parseFloat(row.amount),
    }));
  };

  const triggerSaveInvoice = () => {
    if (saveInvoiceLockRef.current || createInvoiceMutation.isPending) return;
    const normalizedItems = validateEntryForm();
    if (!normalizedItems) return;

    saveInvoiceLockRef.current = true;
    createInvoiceMutation.mutate(normalizedItems);
  };

  const handleSaveInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSaveInvoice();
  };

  const handlePreviewInvoice = () => {
    const normalizedItems = validateEntryForm();
    if (!normalizedItems || !selectedSnapshot) return;

    const totalAmount = normalizedItems.reduce((sum, item) => sum + item.amount, 0);
    setPreviewInvoiceData({
      invoice_number: editingInvoice ? editingInvoice.invoice_number : 'PREVIEW',
      invoice_date: entryDate,
      items: normalizedItems,
      item_name: normalizedItems[0]?.item_name,
      amount: totalAmount,
      payment_method: paymentMethod,
      payment_method_custom: paymentMethod === 'Other' ? paymentMethodCustom.trim() : undefined,
      project_snapshot: selectedSnapshot,
      template: activeTemplate,
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a valid image file (PNG, JPG, SVG, WebP)');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Logo image must be less than 3MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCompanyLogo(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveTemplateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: TemplateFormErrors = {};
    if (!companyName.trim()) nextErrors.company_name = 'Company Name is required.';
    if (!companyAddress.trim()) nextErrors.company_address = 'Company Address is required.';
    if (!companyEmail.trim()) {
      nextErrors.company_email = 'Email is required.';
    } else if (!isValidEmail(companyEmail)) {
      nextErrors.company_email = 'Please enter a valid email address.';
    }
    if (!companyWebsite.trim()) {
      nextErrors.company_website = 'Website URL is required.';
    } else if (!isValidWebsiteUrl(companyWebsite)) {
      nextErrors.company_website = 'Please enter a valid website URL (e.g. www.company.com).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setTemplateErrors(nextErrors);
      toast.error('Please fix the invalid or missing template fields');
      return;
    }

    setTemplateErrors({});
    saveTemplateMutation.mutate();
  };

  const handleExportPdf = async () => {
    if (!modalInvoiceRef.current || !viewingInvoice || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportInvoiceToPdf(modalInvoiceRef.current, viewingInvoice.invoice_number);
      toast.success(`Exported ${viewingInvoice.invoice_number}.pdf`);
    } catch {
      toast.error('Failed to export PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = async () => {
    if (!modalInvoiceRef.current || !viewingInvoice || isPrinting) return;
    setIsPrinting(true);
    try {
      await printInvoiceSheet(modalInvoiceRef.current, viewingInvoice.invoice_number);
    } catch {
      toast.error('Failed to open print dialog');
    } finally {
      setIsPrinting(false);
    }
  };

  const livePreviewTemplate: MidDataInvoiceTemplate = {
    task_id: taskId,
    company_name: companyName || 'Company Name',
    company_logo: companyLogo,
    company_address: companyAddress,
    company_email: companyEmail,
    company_website: companyWebsite,
    terms_and_conditions: termsAndConditions,
    updated_at: activeTemplate.updated_at,
  };

  // =====================================
  // VIEW 1: ADMIN LANDING (contains Invoice option)
  // =====================================
  if (adminView === 'menu') {
    return (
      <div className="space-y-6 animate-in fade-in duration-150">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--color-text-primary)]">
            Admin
          </h1>
          <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">
            MID DATA administrative tools and billing management
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => openInvoiceSection('entry')}
            className="group flex flex-col justify-between rounded-3xl neu-card p-6 text-left transition-all hover:scale-[1.01] hover:neu-pressed cursor-pointer border border-transparent hover:border-[#0B438C]/30 shadow-md"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-circle bg-[#E8F0FE] text-[#0B438C]">
                <FileText className="h-6 w-6" />
              </div>
              <span className="rounded-full bg-[#0B438C]/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#0B438C]">
                {savedInvoices.length} Saved
              </span>
            </div>

            <div className="space-y-1 mb-4">
              <h2 className="text-lg font-black text-[var(--color-text-primary)]">Invoice</h2>
              <p className="text-xs font-semibold text-[var(--color-text-secondary)]">
                Create invoices from stored Student Project or Project records and customize your invoice template.
              </p>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[var(--color-border-light)]/40 text-xs font-bold text-[#0B438C]">
              <span>Open Invoice</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        </div>
      </div>
    );
  }

  // =====================================
  // VIEW 2: ADMIN -> INVOICE (Entry & Template)
  // =====================================
  const currentProjectList =
    projectType === 'student_project' ? studentProjects : activeRegularProjects;
  const loadingCurrentProjects =
    projectType === 'student_project' ? loadingStudentProjects : loadingProjects;

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Breadcrumb Header + Two Main Options (Entry & Template) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--color-border-light)]/40">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={backToAdminMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            title="Back to Admin"
            aria-label="Back to Admin"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0B438C]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Admin / Invoice</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--color-text-primary)]">
              Invoice
            </h1>
          </div>
        </div>

        {/* Two Main Options: Entry and Template */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => openInvoiceSection('entry')}
            className={cn(
              'flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition-all cursor-pointer',
              invoiceTab === 'entry'
                ? 'neu-btn-primary text-white shadow-md'
                : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            )}
          >
            <Plus className="h-4 w-4" />
            <span>Entry</span>
          </button>

          <button
            type="button"
            onClick={() => openInvoiceSection('template')}
            className={cn(
              'flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition-all cursor-pointer',
              invoiceTab === 'template'
                ? 'neu-btn-primary text-white shadow-md'
                : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            )}
          >
            <LayoutTemplate className="h-4 w-4" />
            <span>Template</span>
          </button>
        </div>
      </div>

      {/* INVOICE -> ENTRY */}
      {invoiceTab === 'entry' && (
        <div className="space-y-6">
          <div
            ref={entryFormRef}
            className="rounded-3xl neu-card p-5 sm:p-6 border border-[#0B438C]/15 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--color-border-light)]/40 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-circle text-[#0B438C]">
                  <FileText className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm sm:text-base font-black text-[var(--color-text-primary)]">
                      {editingInvoice ? `Edit Invoice (${editingInvoice.invoice_number})` : 'Invoice Entry'}
                    </h2>
                    {editingInvoice && (
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-600">
                        Editing
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                    Generate an invoice from a stored Student Project or Project record
                  </p>
                </div>
              </div>

              {editingInvoice && (
                <button
                  type="button"
                  onClick={resetInvoiceEntryForm}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center gap-1 rounded-xl neu-btn px-3 py-1.5 text-[11px] font-extrabold text-[var(--color-text-secondary)] hover:text-red-500 cursor-pointer disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancel Edit</span>
                </button>
              )}
            </div>

            <form onSubmit={handleSaveInvoiceSubmit} className="space-y-4 text-xs font-bold" noValidate>
              {/* 1. Date */}
              <div>
                <label
                  htmlFor="mid-data-invoice-date"
                  className="mb-1.5 flex items-center gap-1.5 text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  <Calendar className="h-3.5 w-3.5 text-[#0B438C]" />
                  <span>1. Date *</span>
                </label>
                <input
                  id="mid-data-invoice-date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => {
                    setEntryDate(e.target.value);
                    setEntryErrors((prev) => ({ ...prev, date: undefined }));
                  }}
                  className="w-full sm:max-w-xs rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] focus:outline-none"
                />
                {entryErrors.date && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">{entryErrors.date}</p>
                )}
              </div>

              {/* 2. Project Type */}
              <div>
                <span className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                  2. Project Type *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:max-w-lg">
                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('student_project')}
                    className={cn(
                      'flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-extrabold transition-all cursor-pointer text-left border',
                      projectType === 'student_project'
                        ? 'neu-pressed border-[#0EA5E9] text-[#0284C7] bg-[#E0F2FE]/30'
                        : 'neu-btn border-transparent text-[var(--color-text-secondary)]'
                    )}
                  >
                    <GraduationCap className="h-4.5 w-4.5 shrink-0" />
                    <span>Student Project</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('project')}
                    className={cn(
                      'flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-extrabold transition-all cursor-pointer text-left border',
                      projectType === 'project'
                        ? 'neu-pressed border-[#8B5CF6] text-[#8B5CF6] bg-[#F3E8FF]/30'
                        : 'neu-btn border-transparent text-[var(--color-text-secondary)]'
                    )}
                  >
                    <FolderKanban className="h-4.5 w-4.5 shrink-0" />
                    <span>Project</span>
                  </button>
                </div>
                {entryErrors.project_type && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">{entryErrors.project_type}</p>
                )}
              </div>

              {/* Description (3rd row — internal MID DATA -> Finance storage only) */}
              <div>
                <label
                  htmlFor="mid-data-invoice-description"
                  className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  <span>Description</span>
                  <span className="text-[10px] font-semibold normal-case tracking-normal text-[var(--color-text-tertiary)]">
                    Internal use only · Stored in Finance
                  </span>
                </label>
                <textarea
                  id="mid-data-invoice-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter purpose or details of the invoice (stored in MID DATA Finance only)"
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none resize-y"
                />
              </div>

              {/* 3. Select Stored Project */}
              <div>
                <label
                  htmlFor="mid-data-stored-project"
                  className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  3. Select Stored {projectType === 'student_project' ? 'Student Project' : 'Project'} *
                </label>
                {loadingCurrentProjects ? (
                  <div className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)] py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#0B438C]" />
                    <span>Loading stored records...</span>
                  </div>
                ) : (
                  <select
                    id="mid-data-stored-project"
                    value={effectiveSelectedProjectId}
                    onChange={(e) => handleSelectProjectChange(e.target.value)}
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm font-semibold text-[var(--color-text-primary)] focus:outline-none"
                  >
                    <option value="">
                      {currentProjectList.length === 0
                        ? projectType === 'student_project'
                          ? 'No saved Student Project records found'
                          : regularProjects.length === 0
                            ? 'No saved Project records found'
                            : 'No active Project records found'
                        : `Select a ${
                            projectType === 'student_project' ? 'Student Project' : 'Project'
                          }...`}
                    </option>
                    {projectType === 'student_project'
                      ? studentProjects.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.student_name} — {sp.project_title} ({sp.college_name} · {formatInr(sp.budget)})
                          </option>
                        ))
                      : activeRegularProjects.map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.company_name} — {proj.project_name} ({formatInr(proj.total_amount)})
                          </option>
                        ))}
                  </select>
                )}
                {entryErrors.project_id && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">{entryErrors.project_id}</p>
                )}

                {selectedSnapshot && (
                  <div className="mt-2 rounded-2xl neu-pressed p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-text-secondary)]">
                    <div>
                      <span className="font-black text-[var(--color-text-primary)]">
                        {selectedSnapshot.primary_name}
                      </span>
                      {selectedSnapshot.secondary_name && (
                        <span> &middot; {selectedSnapshot.secondary_name}</span>
                      )}
                      {selectedSnapshot.college_name && (
                        <span> &middot; {selectedSnapshot.college_name}</span>
                      )}
                    </div>
                    {selectedSnapshot.mobile_number && (
                      <span className="font-bold text-emerald-600">{selectedSnapshot.mobile_number}</span>
                    )}
                  </div>
                )}
              </div>

              {/* 4. Item Name & 5. Amount */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)] uppercase tracking-wider">
                    4. Item Name &amp; 5. Amount (₹) *
                  </span>
                  <div className="flex items-center gap-3">
                    {items.length > 1 && (
                      <span className="text-[11px] font-black text-[#0B438C]">
                        Total:{' '}
                        {formatInr(
                          items.reduce((sum, row) => sum + (parseFloat(row.amount) || 0), 0)
                        )}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => [...prev, { item_name: '', amount: '' }])
                      }
                      className="flex items-center gap-1 rounded-xl neu-btn px-3 py-1.5 text-[11px] font-extrabold text-[#0B438C] hover:scale-[1.02] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Item</span>
                    </button>
                  </div>
                </div>

                {items.map((row, idx) => {
                  const rowError = entryErrors.items?.[idx];
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3 items-start"
                    >
                      <div>
                        <label
                          htmlFor={`mid-data-invoice-item-${idx}`}
                          className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                        >
                          {items.length > 1 ? `Item ${idx + 1} Name *` : '4. Item Name *'}
                        </label>
                        <input
                          id={`mid-data-invoice-item-${idx}`}
                          type="text"
                          value={row.item_name}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setItems((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, item_name: nextVal } : item
                              )
                            );
                            setEntryErrors((prev) => {
                              if (!prev.items) return prev;
                              const nextItemErrs = prev.items.map((err, i) =>
                                i === idx ? { ...err, item_name: undefined } : err
                              );
                              return { ...prev, items: nextItemErrs };
                            });
                          }}
                          placeholder="e.g. Website Development Services"
                          className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                        />
                        {rowError?.item_name && (
                          <p className="mt-1 text-[11px] font-bold text-red-500">
                            {rowError.item_name}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`mid-data-invoice-amount-${idx}`}
                          className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                        >
                          {items.length > 1 ? `Amount (₹) *` : '5. Amount (₹) *'}
                        </label>
                        <input
                          id={`mid-data-invoice-amount-${idx}`}
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={row.amount}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setItems((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, amount: nextVal } : item
                              )
                            );
                            setEntryErrors((prev) => {
                              if (!prev.items) return prev;
                              const nextItemErrs = prev.items.map((err, i) =>
                                i === idx ? { ...err, amount: undefined } : err
                              );
                              return { ...prev, items: nextItemErrs };
                            });
                          }}
                          placeholder="0.00"
                          className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm font-black text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                        />
                        {rowError?.amount && (
                          <p className="mt-1 text-[11px] font-bold text-red-500">
                            {rowError.amount}
                          </p>
                        )}
                      </div>

                      {items.length > 1 && (
                        <div className="sm:pt-6">
                          <button
                            type="button"
                            onClick={() => {
                              setItems((prev) => prev.filter((_, i) => i !== idx));
                              setEntryErrors((prev) => ({ ...prev, items: undefined }));
                            }}
                            aria-label={`Remove item ${idx + 1}`}
                            className="rounded-xl neu-btn p-2.5 text-red-500 hover:bg-red-500/10 cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 6. Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="mid-data-payment-method"
                    className="mb-1.5 flex items-center gap-1.5 text-[var(--color-text-secondary)] uppercase tracking-wider"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-[#0B438C]" />
                    <span>6. Payment Method *</span>
                  </label>
                  <select
                    id="mid-data-payment-method"
                    value={paymentMethod}
                    onChange={(e) => {
                      const nextMethod = e.target.value as InvoicePaymentMethod;
                      setPaymentMethod(nextMethod);
                      if (nextMethod !== 'Other') {
                        setPaymentMethodCustom('');
                      }
                      setEntryErrors((prev) => ({
                        ...prev,
                        payment_method: undefined,
                        payment_method_custom: undefined,
                      }));
                    }}
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm font-bold text-[var(--color-text-primary)] focus:outline-none"
                  >
                    {INVOICE_PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                  {entryErrors.payment_method && (
                    <p className="mt-1 text-[11px] font-bold text-red-500">
                      {entryErrors.payment_method}
                    </p>
                  )}
                </div>

                {paymentMethod === 'Other' && (
                  <div>
                    <label
                      htmlFor="mid-data-payment-method-custom"
                      className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                    >
                      Specify Payment Method *
                    </label>
                    <input
                      id="mid-data-payment-method-custom"
                      type="text"
                      value={paymentMethodCustom}
                      onChange={(e) => {
                        setPaymentMethodCustom(e.target.value);
                        setEntryErrors((prev) => ({
                          ...prev,
                          payment_method_custom: undefined,
                        }));
                      }}
                      placeholder="e.g. Demand Draft"
                      className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                    />
                    {entryErrors.payment_method_custom && (
                      <p className="mt-1 text-[11px] font-bold text-red-500">
                        {entryErrors.payment_method_custom}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 7. Preview & Save Invoice */}
              <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handlePreviewInvoice}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center justify-center gap-2 rounded-2xl neu-btn px-5 py-3 text-xs font-extrabold text-[#0B438C] hover:scale-[1.01] disabled:opacity-60 cursor-pointer"
                >
                  <Eye className="h-4 w-4" />
                  <span>Preview</span>
                </button>

                <button
                  type="submit"
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center justify-center gap-2 rounded-2xl neu-btn-primary px-6 py-3 text-xs font-extrabold text-white shadow-md hover:scale-[1.01] disabled:opacity-60 cursor-pointer"
                >
                  {createInvoiceMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{editingInvoice ? 'Updating Invoice...' : 'Saving Invoice...'}</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>{editingInvoice ? 'Update Invoice' : 'Save Invoice'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Saved Generated Invoices List */}
          <div className="rounded-3xl neu-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[var(--color-text-primary)]">
                  Saved Invoices ({savedInvoices.length})
                </h2>
                <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  View, print, or export generated invoices
                </p>
              </div>
            </div>

            {loadingInvoices ? (
              <div className="flex h-32 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#0B438C]" />
              </div>
            ) : savedInvoices.length === 0 ? (
              <div className="rounded-2xl neu-pressed p-8 text-center text-xs font-semibold text-[var(--color-text-secondary)]">
                No invoices generated yet. Fill the Entry form above and click Save Invoice.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[var(--color-border-light)]/40">
                <table className="w-full text-left text-xs border-collapse min-w-[720px]">
                  <thead>
                    <tr className="bg-[var(--color-surface-secondary)]/60 text-[11px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)] border-b border-[var(--color-border-light)]/50">
                      <th className="py-3 px-4">Invoice No.</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Project Type</th>
                      <th className="py-3 px-4">Stored Project</th>
                      <th className="py-3 px-4">Item Name</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-light)]/30">
                    {savedInvoices.map((inv) => {
                      const paymentLabel =
                        inv.payment_method === 'Other' && inv.payment_method_custom
                          ? inv.payment_method_custom
                          : inv.payment_method;
                      return (
                        <tr key={inv.id} className="hover:bg-[#0B438C]/5 transition-colors">
                          <td className="py-3 px-4 font-extrabold text-[#0B438C] whitespace-nowrap">
                            {inv.invoice_number}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[var(--color-text-secondary)] whitespace-nowrap">
                            {inv.invoice_date}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider',
                                inv.project_type === 'student_project'
                                  ? 'bg-[#E0F2FE] text-[#0284C7]'
                                  : 'bg-[#F3E8FF] text-[#8B5CF6]'
                              )}
                            >
                              {inv.project_type === 'student_project' ? 'Student Project' : 'Project'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-bold text-[var(--color-text-primary)] max-w-[180px] truncate">
                            {inv.project_snapshot?.primary_name}
                            {inv.project_snapshot?.secondary_name
                              ? ` · ${inv.project_snapshot.secondary_name}`
                              : ''}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[var(--color-text-primary)] max-w-[200px] truncate">
                            {inv.item_name}
                            {inv.items && inv.items.length > 1 && (
                              <span className="ml-1.5 inline-flex items-center rounded-full bg-[#0B438C]/10 px-1.5 py-0.5 text-[10px] font-black text-[#0B438C]">
                                {inv.items.length} items
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-emerald-600 whitespace-nowrap">
                            {paymentLabel}
                          </td>
                          <td className="py-3 px-4 text-right font-black text-[var(--color-text-primary)] whitespace-nowrap">
                            {formatInr(inv.amount)}
                          </td>
                          <td className="py-2.5 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingInvoice(inv)}
                                className="rounded-lg p-1.5 neu-btn text-[#0B438C] hover:bg-[#0B438C]/10 cursor-pointer"
                                title="View / Print / Export Invoice"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditInvoice(inv)}
                                className="rounded-lg p-1.5 neu-btn text-emerald-600 hover:bg-emerald-500/10 cursor-pointer"
                                title="Edit Invoice"
                                aria-label={`Edit invoice ${inv.invoice_number}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingInvoice(inv)}
                                className="rounded-lg p-1.5 neu-btn text-red-500 hover:bg-red-500/10 cursor-pointer"
                                title="Delete Invoice"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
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
        </div>
      )}

      {/* INVOICE -> TEMPLATE */}
      {invoiceTab === 'template' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Editable Template Fields */}
          <div className="xl:col-span-5 rounded-3xl neu-card p-5 sm:p-6 border border-[#0B438C]/15 space-y-5">
            <div className="flex items-center gap-2.5 border-b border-[var(--color-border-light)]/40 pb-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-circle text-[#0B438C]">
                <Building2 className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black text-[var(--color-text-primary)]">
                  Invoice Template Settings
                </h2>
                <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  Customize company details and terms used for newly generated invoices
                </p>
              </div>
            </div>

            {loadingTemplate ? (
              <div className="flex h-40 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#0B438C]" />
              </div>
            ) : (
              <form onSubmit={handleSaveTemplateSubmit} className="space-y-4 text-xs font-bold" noValidate>
                {/* A. Company Name */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-company-name"
                    className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                  >
                    Company Name *
                  </label>
                  <input
                    id="mid-data-tpl-company-name"
                    type="text"
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      setTemplateErrors((prev) => ({ ...prev, company_name: undefined }));
                    }}
                    placeholder="e.g. MID Technology Private Limited"
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] focus:outline-none"
                  />
                  {templateErrors.company_name && (
                    <p className="mt-1 text-[11px] font-bold text-red-500">
                      {templateErrors.company_name}
                    </p>
                  )}
                </div>

                {/* B. Company Logo */}
                <div>
                  <span className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                    Company Logo
                  </span>
                  {companyLogo === DEFAULT_TEMPLATE_LOGO_SENTINEL ? (
                    <div className="flex items-center gap-3 p-3 rounded-2xl neu-pressed">
                      <div className="h-16 w-24 rounded-xl bg-white border border-[var(--color-border-light)]/50 shrink-0 overflow-hidden relative">
                        <img
                          src={suppliedInvoiceTemplateImg}
                          alt="Default Template Logo"
                          style={{ width: '360px', maxWidth: 'none', marginLeft: '-14px', marginTop: '-26px' }}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-xs font-extrabold text-[var(--color-text-primary)]">
                          Using template logo
                        </p>
                        <label className="inline-block text-[11px] font-bold text-[#0B438C] hover:underline cursor-pointer">
                          Replace logo
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCompanyLogo(null)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="Remove logo"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : companyLogo ? (
                    <div className="flex items-center gap-3 p-3 rounded-2xl neu-pressed">
                      <div className="h-16 w-24 rounded-xl bg-white p-1.5 border border-[var(--color-border-light)]/50 flex items-center justify-center shrink-0">
                        <img
                          src={companyLogo}
                          alt="Company Logo Preview"
                          className="max-h-full max-w-full w-auto h-auto object-contain"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-xs font-extrabold text-[var(--color-text-primary)]">
                          Custom logo selected
                        </p>
                        <div className="flex items-center gap-3">
                          <label className="inline-block text-[11px] font-bold text-[#0B438C] hover:underline cursor-pointer">
                            Replace logo
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleLogoUpload}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setCompanyLogo(DEFAULT_TEMPLATE_LOGO_SENTINEL)}
                            className="text-[11px] font-bold text-[var(--color-text-secondary)] hover:underline cursor-pointer"
                          >
                            Use template logo
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCompanyLogo(null)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="Remove logo"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="flex flex-col items-center justify-center p-4 rounded-2xl neu-pressed border-2 border-dashed border-[var(--color-border-light)]/60 cursor-pointer hover:border-[#0B438C]/50 transition-colors">
                        <Upload className="h-6 w-6 text-[#0B438C] mb-1.5" />
                        <span className="text-xs font-bold text-[var(--color-text-primary)]">
                          Upload Company Logo
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
                          PNG, JPG, SVG or WebP (max 3MB)
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setCompanyLogo(DEFAULT_TEMPLATE_LOGO_SENTINEL)}
                        className="text-[11px] font-bold text-[#0B438C] hover:underline cursor-pointer"
                      >
                        Restore original template logo
                      </button>
                    </div>
                  )}
                </div>

                {/* C. Company Address */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-address"
                    className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                  >
                    Company Address *
                  </label>
                  <textarea
                    id="mid-data-tpl-address"
                    rows={3}
                    value={companyAddress}
                    onChange={(e) => {
                      setCompanyAddress(e.target.value);
                      setTemplateErrors((prev) => ({ ...prev, company_address: undefined }));
                    }}
                    placeholder="Street, City, State - Postal Code, Country"
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] focus:outline-none resize-y"
                  />
                  {templateErrors.company_address && (
                    <p className="mt-1 text-[11px] font-bold text-red-500">
                      {templateErrors.company_address}
                    </p>
                  )}
                </div>

                {/* D. Company Email */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-email"
                    className="mb-1.5 flex items-center gap-1.5 text-[var(--color-text-secondary)] uppercase tracking-wider"
                  >
                    <Mail className="h-3.5 w-3.5 text-[#0B438C]" />
                    <span>Email *</span>
                  </label>
                  <input
                    id="mid-data-tpl-email"
                    type="email"
                    value={companyEmail}
                    onChange={(e) => {
                      setCompanyEmail(e.target.value);
                      setTemplateErrors((prev) => ({ ...prev, company_email: undefined }));
                    }}
                    placeholder="e.g. info@midtechnology.com"
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] focus:outline-none"
                  />
                  {templateErrors.company_email && (
                    <p className="mt-1 text-[11px] font-bold text-red-500">
                      {templateErrors.company_email}
                    </p>
                  )}
                </div>

                {/* E. Company Website */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-website"
                    className="mb-1.5 flex items-center gap-1.5 text-[var(--color-text-secondary)] uppercase tracking-wider"
                  >
                    <Globe className="h-3.5 w-3.5 text-[#0B438C]" />
                    <span>Website *</span>
                  </label>
                  <input
                    id="mid-data-tpl-website"
                    type="text"
                    value={companyWebsite}
                    onChange={(e) => {
                      setCompanyWebsite(e.target.value);
                      setTemplateErrors((prev) => ({ ...prev, company_website: undefined }));
                    }}
                    placeholder="e.g. www.midtechnology.com"
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] focus:outline-none"
                  />
                  {templateErrors.company_website && (
                    <p className="mt-1 text-[11px] font-bold text-red-500">
                      {templateErrors.company_website}
                    </p>
                  )}
                </div>

                {/* F. Terms and Conditions */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-terms"
                    className="mb-1.5 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                  >
                    Terms and Conditions
                  </label>
                  <textarea
                    id="mid-data-tpl-terms"
                    rows={4}
                    value={termsAndConditions}
                    onChange={(e) => setTermsAndConditions(e.target.value)}
                    placeholder="Enter each term on a new line..."
                    className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] focus:outline-none resize-y"
                  />
                </div>

                {/* E. Save Template */}
                <div className="pt-2 flex items-center justify-between gap-3">
                  {activeTemplate.updated_at ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Saved
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={saveTemplateMutation.isPending}
                    className="flex items-center gap-2 rounded-2xl neu-btn-primary px-5 py-2.5 text-xs font-extrabold text-white shadow-md hover:scale-[1.01] disabled:opacity-60 cursor-pointer"
                  >
                    {saveTemplateMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" />
                        <span>Save Template</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right: Live Template Preview */}
          <div className="xl:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-text-secondary)]">
                Invoice Template Preview
              </h3>
              <span className="text-[11px] font-semibold text-[var(--color-text-tertiary)]">
                Updates live as you edit
              </span>
            </div>

            <InvoiceDocument
              ref={templatePreviewRef}
              data={{
                invoice_number: 'MID-INV-2026-001',
                invoice_date: '2026-05-26',
                item_name: 'Website Development Services',
                amount: 80000,
                payment_method: 'UPI',
                project_snapshot: {
                  project_type: 'project',
                  project_id: 'preview',
                  primary_name: 'TripO',
                  location: '45, Business Avenue,\nChennai, Tamil Nadu – 600001, India',
                  mobile_number: '+91 63799 82317',
                },
                template: livePreviewTemplate,
                isTemplatePreview: true,
              }}
            />
          </div>
        </div>
      )}

      {/* Pre-save Invoice Preview Modal */}
      {previewInvoiceData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setPreviewInvoiceData(null)}
          />
          <div className="relative z-10 flex flex-col w-full max-w-4xl max-h-[92vh] rounded-3xl neu-modal overflow-hidden shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--color-border-light)]/40 bg-[var(--neu-bg)]">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-black text-[var(--color-text-primary)]">
                    Invoice Preview
                  </h3>
                  <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-600">
                    Not Saved Yet
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  {previewInvoiceData.project_snapshot?.primary_name} &middot;{' '}
                  {formatInr(previewInvoiceData.amount ?? 0)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceData(null)}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center gap-1.5 rounded-xl neu-btn px-3.5 py-2 text-xs font-extrabold text-[var(--color-text-primary)] hover:text-[#0B438C] cursor-pointer disabled:opacity-60"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Edit</span>
                </button>

                <button
                  type="button"
                  onClick={triggerSaveInvoice}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center gap-1.5 rounded-xl neu-btn-primary px-4 py-2 text-xs font-extrabold text-white shadow-md cursor-pointer disabled:opacity-60"
                >
                  {createInvoiceMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{editingInvoice ? 'Updating Invoice...' : 'Saving Invoice...'}</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      <span>{editingInvoice ? 'Update Invoice' : 'Save Invoice'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewInvoiceData(null)}
                  className="p-2 rounded-xl neu-btn text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                  aria-label="Close invoice preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/80 dark:bg-slate-900/40">
              <InvoiceDocument data={previewInvoiceData} />
            </div>
          </div>
        </div>
      )}

      {/* Generated Invoice View / Print / Export Modal */}
      {viewingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setViewingInvoice(null)}
          />
          <div className="relative z-10 flex flex-col w-full max-w-4xl max-h-[92vh] rounded-3xl neu-modal overflow-hidden shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--color-border-light)]/40 bg-[var(--neu-bg)]">
              <div>
                <h3 className="text-sm sm:text-base font-black text-[var(--color-text-primary)]">
                  {viewingInvoice.invoice_number}
                </h3>
                <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  {viewingInvoice.project_snapshot?.primary_name} &middot; {formatInr(viewingInvoice.amount)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={isPrinting}
                  className="flex items-center gap-1.5 rounded-xl neu-btn px-3.5 py-2 text-xs font-extrabold text-[var(--color-text-primary)] hover:text-[#0B438C] cursor-pointer disabled:opacity-60"
                >
                  {isPrinting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Printer className="h-3.5 w-3.5 text-[#0B438C]" />
                  )}
                  <span>Print</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExportingPdf}
                  className="flex items-center gap-1.5 rounded-xl neu-btn-primary px-3.5 py-2 text-xs font-extrabold text-white shadow-md cursor-pointer disabled:opacity-60"
                >
                  {isExportingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Export PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewingInvoice(null)}
                  className="p-2 rounded-xl neu-btn text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                  aria-label="Close invoice viewer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/80 dark:bg-slate-900/40">
              <InvoiceDocument
                ref={modalInvoiceRef}
                data={{
                  invoice_number: viewingInvoice.invoice_number,
                  invoice_date: viewingInvoice.invoice_date,
                  items: viewingInvoice.items,
                  item_name: viewingInvoice.item_name,
                  amount: viewingInvoice.amount,
                  payment_method: viewingInvoice.payment_method,
                  payment_method_custom: viewingInvoice.payment_method_custom,
                  project_snapshot: viewingInvoice.project_snapshot,
                  template: viewingInvoice.template_snapshot || activeTemplate,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Delete Saved Invoice Confirmation */}
      <ConfirmDialog
        open={!!deletingInvoice}
        onClose={() => setDeletingInvoice(null)}
        onConfirm={() => deletingInvoice && deleteInvoiceMutation.mutate(deletingInvoice.id)}
        title="Delete invoice?"
        description={`Are you sure you want to delete invoice "${deletingInvoice?.invoice_number}"? Original project and student records will not be affected.`}
        confirmLabel="Delete Invoice"
        loading={deleteInvoiceMutation.isPending}
      />
    </div>
  );
}
