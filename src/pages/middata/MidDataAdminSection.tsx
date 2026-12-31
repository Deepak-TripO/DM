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
  buildNextInvoiceNumber,
  createMidDataInvoice,
  updateMidDataInvoice,
  deleteMidDataInvoice,
  type InvoicePaymentMethod,
  type MidDataInvoiceItem,
  type MidDataInvoiceProjectSnapshot,
  type MidDataInvoiceProjectType,
  type MidDataInvoiceRecord,
  type MidDataInvoiceStatus,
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
import {
  getMaintenanceProjects,
  type MaintenanceProjectRecord,
} from '@/services/midDataMaintenanceService';
import {
  getMidDataMetaFolders,
  type MidDataMetaFolderRecord,
} from '@/services/midDataMetaFolderService';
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
  Layers,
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
  FileEdit,
  Megaphone,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataAdminSectionProps {
  taskId: string;
  resetSignal?: number;
}

interface EntryItemRow {
  item_name: string;
  quantity: string;
  rate: string;
  amount: string;
}

interface EntryItemError {
  item_name?: string;
  quantity?: string;
  rate?: string;
  amount?: string;
}

interface EntryFormErrors {
  date?: string;
  project_type?: string;
  project_id?: string;
  manual_company_name?: string;
  manual_mobile?: string;
  manual_email?: string;
  manual_invoice_number?: string;
  manual_due_date?: string;
  manual_discount?: string;
  manual_tax_percent?: string;
  manual_amount_paid?: string;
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
  maintenanceProjects: MaintenanceProjectRecord[],
  metaFolders: MidDataMetaFolderRecord[],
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

  if (projectType === 'maintenance') {
    const mnt = maintenanceProjects.find((item) => item.id === projectId);
    if (!mnt) return null;
    const sourceProj = projects.find((item) => item.id === mnt.original_project_id);
    return {
      project_type: 'maintenance',
      project_id: mnt.id,
      maintenance_id: mnt.id,
      maintenance_code: mnt.maintenance_code,
      primary_name: mnt.company_name,
      secondary_name: undefined,
      location: mnt.address || sourceProj?.address || undefined,
      mobile_number: mnt.mobile_number || sourceProj?.mobile_number || undefined,
    };
  }

  if (projectType === 'meta') {
    const folder = metaFolders.find((item) => item.id === projectId);
    if (!folder) return null;
    return {
      project_type: 'meta',
      project_id: folder.id,
      meta_folder_id: folder.id,
      meta_project: folder.meta_project || undefined,
      primary_name: folder.company_name,
      secondary_name: folder.meta_project || folder.meta_business_name || undefined,
      location: folder.company_address || undefined,
      mobile_number: folder.mobile_number || undefined,
      company_logo_url: folder.company_logo_url || undefined,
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

  const { data: maintenanceProjects = [], isLoading: loadingMaintenanceProjects } = useQuery({
    queryKey: ['midDataMaintenanceProjects', taskId],
    queryFn: () => getMaintenanceProjects(taskId),
  });

  const { data: metaFoldersResult = { folders: [], tableMissing: false }, isLoading: loadingMetaFolders } =
    useQuery({
      queryKey: ['midDataMetaFolders', taskId],
      queryFn: () => getMidDataMetaFolders(taskId),
    });

  const metaFolders = metaFoldersResult.folders;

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
  const [items, setItems] = useState<EntryItemRow[]>([
    { item_name: '', quantity: '1', rate: '', amount: '' },
  ]);
  const [paymentMethod, setPaymentMethod] = useState<InvoicePaymentMethod>('UPI');
  const [paymentMethodCustom, setPaymentMethodCustom] = useState('');
  const [entryErrors, setEntryErrors] = useState<EntryFormErrors>({});
  const [previewInvoiceData, setPreviewInvoiceData] = useState<InvoiceDocumentData | null>(null);

  // Manual Invoice Form State
  const [manualCompanyName, setManualCompanyName] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualMobile, setManualMobile] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualInvoiceNumber, setManualInvoiceNumber] = useState('');
  const [manualDueDate, setManualDueDate] = useState('');
  const [manualInvoiceTitle, setManualInvoiceTitle] = useState('');
  const [manualDiscount, setManualDiscount] = useState('');
  const [manualTaxPercent, setManualTaxPercent] = useState('');
  const [manualPaymentTerms, setManualPaymentTerms] = useState('');
  const [manualAdditionalNotes, setManualAdditionalNotes] = useState('');
  const [manualPaymentStatus, setManualPaymentStatus] = useState<MidDataInvoiceStatus>('Paid');
  const [manualAmountPaid, setManualAmountPaid] = useState('');
  const [manualPaymentDate, setManualPaymentDate] = useState('');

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

  // Live Manual Invoice calculations
  const manualTotals = useMemo(() => {
    const subtotal = Number(
      items.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0).toFixed(2)
    );
    const discount = Math.max(0, Number((parseFloat(manualDiscount) || 0).toFixed(2)));
    const taxable = Math.max(0, Number((subtotal - discount).toFixed(2)));
    const taxPercent = Math.max(0, Number((parseFloat(manualTaxPercent) || 0).toFixed(2)));
    const taxAmount = Number(((taxable * taxPercent) / 100).toFixed(2));
    const grandTotal = Number((taxable + taxAmount).toFixed(2));
    const resolvedPaid =
      manualPaymentStatus === 'Paid'
        ? grandTotal
        : manualPaymentStatus === 'Unpaid'
          ? 0
          : Math.max(0, Math.min(grandTotal, Number((parseFloat(manualAmountPaid) || 0).toFixed(2))));
    const remainingAmount = Math.max(0, Number((grandTotal - resolvedPaid).toFixed(2)));
    return {
      subtotal,
      discount,
      taxPercent,
      taxAmount,
      grandTotal,
      paidAmount: resolvedPaid,
      remainingAmount,
    };
  }, [items, manualDiscount, manualTaxPercent, manualPaymentStatus, manualAmountPaid]);

  const selectedSnapshot = useMemo(() => {
    if (projectType === 'manual') {
      const targetId =
        editingInvoice?.project_type === 'manual' ? editingInvoice.project_id : 'manual';
      return {
        project_type: 'manual' as const,
        project_id: targetId,
        primary_name: manualCompanyName.trim(),
        location: manualAddress.trim() || undefined,
        mobile_number: manualMobile.trim() || undefined,
        email: manualEmail.trim() || undefined,
        due_date: manualDueDate.trim() || undefined,
        invoice_title: manualInvoiceTitle.trim() || undefined,
        discount: manualTotals.discount,
        tax_percent: manualTotals.taxPercent,
        tax_amount: manualTotals.taxAmount,
        subtotal: manualTotals.subtotal,
        grand_total: manualTotals.grandTotal,
        paid_amount: manualTotals.paidAmount,
        remaining_amount: manualTotals.remainingAmount,
        invoice_status: manualPaymentStatus,
        payment_terms: manualPaymentTerms.trim() || undefined,
        additional_notes: manualAdditionalNotes.trim() || undefined,
        payment_date: manualPaymentDate.trim() || undefined,
      };
    }

    const built = buildProjectSnapshot(
      projectType,
      studentProjects,
      regularProjects,
      maintenanceProjects,
      metaFolders,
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
  }, [
    projectType,
    studentProjects,
    regularProjects,
    maintenanceProjects,
    metaFolders,
    effectiveSelectedProjectId,
    editingInvoice,
    manualCompanyName,
    manualAddress,
    manualMobile,
    manualEmail,
    manualDueDate,
    manualInvoiceTitle,
    manualTotals,
    manualPaymentStatus,
    manualPaymentTerms,
    manualAdditionalNotes,
    manualPaymentDate,
  ]);

  const resetInvoiceEntryForm = () => {
    setEditingInvoice(null);
    setEntryDate(getTodayDateString());
    setProjectType('student_project');
    setDescription('');
    setSelectedProjectId('');
    setItems([{ item_name: '', quantity: '1', rate: '', amount: '' }]);
    setPaymentMethod('UPI');
    setPaymentMethodCustom('');
    setManualCompanyName('');
    setManualAddress('');
    setManualMobile('');
    setManualEmail('');
    setManualInvoiceNumber('');
    setManualDueDate('');
    setManualInvoiceTitle('');
    setManualDiscount('');
    setManualTaxPercent('');
    setManualPaymentTerms('');
    setManualAdditionalNotes('');
    setManualPaymentStatus('Paid');
    setManualAmountPaid('');
    setManualPaymentDate('');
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
        ? inv.items.map((it) => ({
            item_name: it.item_name,
            quantity: String(it.quantity ?? 1),
            rate: String(it.rate ?? it.amount ?? ''),
            amount: String(it.amount),
          }))
        : [
            {
              item_name: inv.item_name || '',
              quantity: '1',
              rate: String(inv.amount || ''),
              amount: String(inv.amount || ''),
            },
          ]
    );
    if (inv.project_type === 'manual') {
      const snap = inv.project_snapshot;
      setManualCompanyName(snap?.primary_name || '');
      setManualAddress(snap?.location || '');
      setManualMobile(snap?.mobile_number || '');
      setManualEmail(snap?.email || '');
      setManualInvoiceNumber(inv.invoice_number || '');
      setManualDueDate(snap?.due_date || '');
      setManualInvoiceTitle(snap?.invoice_title || '');
      setManualDiscount(snap?.discount ? String(snap.discount) : '');
      setManualTaxPercent(snap?.tax_percent ? String(snap.tax_percent) : '');
      setManualPaymentTerms(snap?.payment_terms || '');
      setManualAdditionalNotes(snap?.additional_notes || '');
      setManualPaymentStatus(inv.invoice_status || snap?.invoice_status || 'Paid');
      setManualAmountPaid(
        inv.paid_amount != null
          ? String(inv.paid_amount)
          : snap?.paid_amount != null
            ? String(snap.paid_amount)
            : String(inv.amount || '')
      );
      setManualPaymentDate(snap?.payment_date || '');
    }
    setPaymentMethod(inv.payment_method);
    setPaymentMethodCustom(inv.payment_method_custom || '');
    setEntryErrors({});
    entryFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Mutations
  const createInvoiceMutation = useMutation({
    mutationFn: async (normalizedItems: MidDataInvoiceItem[]) => {
      if (projectType !== 'manual' && (!selectedSnapshot || !effectiveSelectedProjectId)) {
        throw new Error('Please select a stored project record.');
      }
      if (!selectedSnapshot) {
        throw new Error('Please fill required company details.');
      }
      const targetProjectId =
        projectType === 'manual'
          ? editingInvoice?.project_type === 'manual'
            ? editingInvoice.project_id
            : 'manual'
          : effectiveSelectedProjectId;
      const payload = {
        invoice_date: entryDate,
        custom_invoice_number:
          projectType === 'manual' ? manualInvoiceNumber.trim() : undefined,
        project_type: projectType,
        project_id: targetProjectId,
        maintenance_id: projectType === 'maintenance' ? effectiveSelectedProjectId : null,
        meta_folder_id: projectType === 'meta' ? effectiveSelectedProjectId : null,
        paid_amount: projectType === 'manual' ? manualTotals.paidAmount : undefined,
        invoice_status: projectType === 'manual' ? manualPaymentStatus : undefined,
        grand_total: projectType === 'manual' ? manualTotals.grandTotal : undefined,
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
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceProjects'] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaFolders'] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaAllEntries'] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaEntries'] });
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
      queryClient.invalidateQueries({ queryKey: ['midDataMaintenanceProjects'] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaFolders'] });
      queryClient.invalidateQueries({ queryKey: ['midDataMetaEntries'] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceEntries'] });
      setDeletingInvoice(null);
      toast.success('Invoice deleted');
    },
    onError: () => toast.error('Failed to delete invoice'),
  });

  const handleProjectTypeChange = (nextType: MidDataInvoiceProjectType) => {
    setProjectType(nextType);
    setSelectedProjectId('');
    if (nextType === 'manual') {
      if (!manualInvoiceNumber.trim()) {
        setManualInvoiceNumber(buildNextInvoiceNumber(savedInvoices, entryDate));
      }
      if (!manualPaymentTerms.trim()) {
        setManualPaymentTerms(activeTemplate.terms_and_conditions || '');
      }
    } else {
      setItems((prev) =>
        prev.map((row, idx) => (idx === 0 ? { ...row, item_name: '' } : row))
      );
    }
    setEntryErrors({});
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
    } else if (projectType === 'meta') {
      const chosenMeta = metaFolders.find((f) => f.id === nextId);
      const autoItemName = chosenMeta ? chosenMeta.meta_project || chosenMeta.company_name : '';
      setItems((prev) =>
        prev.map((row, idx) =>
          idx === 0 && !row.item_name.trim() ? { ...row, item_name: autoItemName } : row
        )
      );
    }
  };

  const validateEntryForm = (): MidDataInvoiceItem[] | null => {
    const nextErrors: EntryFormErrors = {};
    if (!entryDate) nextErrors.date = 'Date is required.';
    if (!projectType) nextErrors.project_type = 'Project Type is required.';

    if (projectType === 'manual') {
      if (!manualCompanyName.trim()) {
        nextErrors.manual_company_name = 'Company Name is required.';
      }
      if (manualMobile.trim()) {
        const digits = manualMobile.replace(/\D/g, '');
        if (digits.length < 10 || digits.length > 15) {
          nextErrors.manual_mobile = 'Enter a valid 10–15 digit mobile number.';
        }
      }
      if (manualEmail.trim() && !isValidEmail(manualEmail)) {
        nextErrors.manual_email = 'Please enter a valid email address.';
      }
      const trimmedInvNo = manualInvoiceNumber.trim();
      if (!trimmedInvNo) {
        nextErrors.manual_invoice_number = 'Invoice Number is required.';
      } else {
        const dup = savedInvoices.find(
          (inv) =>
            inv.id !== editingInvoice?.id &&
            inv.invoice_number.trim().toLowerCase() === trimmedInvNo.toLowerCase()
        );
        if (dup) {
          nextErrors.manual_invoice_number = `Invoice Number "${trimmedInvNo}" is already used.`;
        }
      }
      if (manualDueDate && entryDate && manualDueDate < entryDate) {
        nextErrors.manual_due_date = 'Due Date cannot be before Invoice Date.';
      }
      if (manualDiscount.trim()) {
        const disc = parseFloat(manualDiscount);
        if (Number.isNaN(disc) || disc < 0 || disc > manualTotals.subtotal) {
          nextErrors.manual_discount = 'Discount must be between 0 and Subtotal.';
        }
      }
      if (manualTaxPercent.trim()) {
        const tax = parseFloat(manualTaxPercent);
        if (Number.isNaN(tax) || tax < 0 || tax > 100) {
          nextErrors.manual_tax_percent = 'Tax / GST (%) must be between 0 and 100.';
        }
      }
      if (manualPaymentStatus === 'Partial') {
        const paid = parseFloat(manualAmountPaid);
        if (!manualAmountPaid.trim() || Number.isNaN(paid) || paid < 0 || paid > manualTotals.grandTotal) {
          nextErrors.manual_amount_paid = 'Amount Paid must be between 0 and Grand Total.';
        }
      }

      const itemErrors: EntryItemError[] = items.map((row) => {
        const err: EntryItemError = {};
        if (!row.item_name.trim()) err.item_name = 'Description is required.';
        const parsedQty = parseFloat(row.quantity);
        if (!row.quantity.trim() || Number.isNaN(parsedQty) || parsedQty <= 0) {
          err.quantity = 'Qty > 0';
        }
        const parsedRate = parseFloat(row.rate);
        if (!row.rate.trim() || Number.isNaN(parsedRate) || parsedRate < 0) {
          err.rate = 'Valid rate required';
        }
        const parsedAmt = parseFloat(row.amount);
        if (!row.amount.trim() || Number.isNaN(parsedAmt) || parsedAmt <= 0) {
          err.amount = 'Amount > 0';
        }
        return err;
      });
      if (itemErrors.some((err) => err.item_name || err.quantity || err.rate || err.amount)) {
        nextErrors.items = itemErrors;
      }
    } else {
      if (!effectiveSelectedProjectId || !selectedSnapshot) {
        nextErrors.project_id = `Please select a stored ${
          projectType === 'student_project'
            ? 'Student Project'
            : projectType === 'maintenance'
              ? 'Maintenance Project'
              : projectType === 'meta'
                ? 'Meta Folder'
                : 'Project'
        }.`;
      }

      const itemErrors: EntryItemError[] = items.map((row) => {
        const err: EntryItemError = {};
        if (!row.item_name.trim()) err.item_name = 'Item Name is required.';
        if (projectType === 'meta' && row.rate.trim()) {
          const parsedRate = parseFloat(row.rate);
          if (Number.isNaN(parsedRate) || parsedRate < 0) {
            err.rate = 'Valid rate';
          }
        }
        const parsedAmt = parseFloat(row.amount);
        if (!row.amount.trim() || Number.isNaN(parsedAmt) || parsedAmt <= 0) {
          err.amount = 'Please enter a valid positive amount.';
        }
        return err;
      });
      if (itemErrors.some((err) => err.item_name || err.rate || err.amount)) {
        nextErrors.items = itemErrors;
      }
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
    if (projectType === 'manual') {
      return items.map((row) => ({
        item_name: row.item_name.trim(),
        quantity: parseFloat(row.quantity) || 1,
        rate: row.rate.trim() ? parseFloat(row.rate) : parseFloat(row.amount),
        amount: parseFloat(row.amount),
      }));
    }
    if (projectType === 'meta') {
      return items.map((row) => ({
        item_name: row.item_name.trim(),
        rate: row.rate.trim() ? parseFloat(row.rate) : parseFloat(row.amount),
        amount: parseFloat(row.amount),
      }));
    }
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

    const previewTotal =
      projectType === 'manual'
        ? manualTotals.grandTotal
        : normalizedItems.reduce((sum, item) => sum + item.amount, 0);
    setPreviewInvoiceData({
      invoice_number:
        projectType === 'manual'
          ? manualInvoiceNumber.trim() || 'PREVIEW'
          : editingInvoice
            ? editingInvoice.invoice_number
            : 'PREVIEW',
      invoice_date: entryDate,
      items: normalizedItems,
      item_name: normalizedItems[0]?.item_name,
      amount: previewTotal,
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
      <div className="w-full min-w-0 space-y-4">
        <h1 className="text-lg font-semibold tracking-tight text-white">
          Admin
        </h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => openInvoiceSection('entry')}
            className="group flex flex-col justify-between rounded-xl bg-[#0D0D0D] p-5 text-left transition-colors cursor-pointer border border-[#252525] hover:border-[#00E5F0]"
          >
            <div className="flex items-center justify-between gap-3 mb-3">
              <FileText className="h-5 w-5 text-[#00E5F0]" />
              <span className="rounded bg-[#00E5F0]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#00E5F0]">
                {savedInvoices.length} Saved
              </span>
            </div>

            <div className="space-y-1 mb-3">
              <h2 className="text-sm font-semibold text-white">Invoice</h2>
              <p className="text-xs text-[#BDBDBD]">
                Create invoices from stored Student Project or Project records and customize your invoice template.
              </p>
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t border-[#252525] text-xs font-medium text-[#00E5F0]">
              <span>Open Invoice</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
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
    projectType === 'student_project'
      ? studentProjects
      : projectType === 'maintenance'
        ? maintenanceProjects
        : projectType === 'meta'
          ? metaFolders
          : activeRegularProjects;
  const loadingCurrentProjects =
    projectType === 'student_project'
      ? loadingStudentProjects
      : projectType === 'maintenance'
        ? loadingMaintenanceProjects
        : projectType === 'meta'
          ? loadingMetaFolders
          : loadingProjects;

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Breadcrumb Header + Two Main Options (Entry & Template) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#252525]">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={backToAdminMenu}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] cursor-pointer transition-colors"
            title="Back to Admin"
            aria-label="Back to Admin"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#00E5F0]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Admin / Invoice</span>
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Invoice
            </h1>
          </div>
        </div>

        {/* Two Main Options: Entry and Template */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openInvoiceSection('entry')}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer border',
              invoiceTab === 'entry'
                ? 'bg-[#00E5F0] text-black border-[#00E5F0]'
                : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]'
            )}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Entry</span>
          </button>

          <button
            type="button"
            onClick={() => openInvoiceSection('template')}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer border',
              invoiceTab === 'template'
                ? 'bg-[#00E5F0] text-black border-[#00E5F0]'
                : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0]'
            )}
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>Template</span>
          </button>
        </div>
      </div>

      {/* INVOICE -> ENTRY */}
      {invoiceTab === 'entry' && (
        <div className="space-y-4">
          <div
            ref={entryFormRef}
            className="rounded-xl bg-[#0D0D0D] p-3 sm:p-4 lg:p-5 border border-[#252525] space-y-4 w-full min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252525] pb-2.5">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {editingInvoice ? `Edit Invoice (${editingInvoice.invoice_number})` : 'Invoice Entry'}
                </h2>
                {editingInvoice && (
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                    Editing
                  </span>
                )}
              </div>

              {editingInvoice && (
                <button
                  type="button"
                  onClick={resetInvoiceEntryForm}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center gap-1 rounded-lg bg-black border border-[#252525] px-2.5 py-1 text-[11px] font-medium text-[#BDBDBD] hover:text-red-400 hover:border-red-500/40 cursor-pointer disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancel Edit</span>
                </button>
              )}
            </div>

            <form onSubmit={handleSaveInvoiceSubmit} className="space-y-3 text-xs" noValidate>
              {/* 1. Date */}
              <div>
                <label
                  htmlFor="mid-data-invoice-date"
                  className="mb-1 flex items-center gap-1.5 text-[#BDBDBD] font-medium"
                >
                  <Calendar className="h-3.5 w-3.5 text-[#00E5F0]" />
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
                  className="w-full sm:max-w-xs rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
                {entryErrors.date && (
                  <p className="mt-1 text-[11px] text-red-400">{entryErrors.date}</p>
                )}
              </div>

              {/* 2. Project Type */}
              <div>
                <span className="mb-1 block text-[#BDBDBD] font-medium">
                  2. Project Type *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 sm:max-w-4xl">
                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('student_project')}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer text-left border',
                      projectType === 'student_project'
                        ? 'bg-[#00E5F0]/15 border-[#00E5F0] text-[#00E5F0]'
                        : 'bg-black border-[#252525] text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    <GraduationCap className="h-4 w-4 shrink-0" />
                    <span>Student Project</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('project')}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer text-left border',
                      projectType === 'project'
                        ? 'bg-[#00E5F0]/15 border-[#00E5F0] text-[#00E5F0]'
                        : 'bg-black border-[#252525] text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    <FolderKanban className="h-4 w-4 shrink-0" />
                    <span>Project</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('maintenance')}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer text-left border',
                      projectType === 'maintenance'
                        ? 'bg-[#00E5F0]/15 border-[#00E5F0] text-[#00E5F0]'
                        : 'bg-black border-[#252525] text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    <Layers className="h-4 w-4 shrink-0" />
                    <span>Maintenance</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('meta')}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer text-left border',
                      projectType === 'meta'
                        ? 'bg-[#00E5F0]/15 border-[#00E5F0] text-[#00E5F0]'
                        : 'bg-black border-[#252525] text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    <Megaphone className="h-4 w-4 shrink-0" />
                    <span>Meta</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleProjectTypeChange('manual')}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer text-left border',
                      projectType === 'manual'
                        ? 'bg-[#00E5F0]/15 border-[#00E5F0] text-[#00E5F0]'
                        : 'bg-black border-[#252525] text-[#BDBDBD] hover:text-white'
                    )}
                  >
                    <FileEdit className="h-4 w-4 shrink-0" />
                    <span>Manual</span>
                  </button>
                </div>
                {entryErrors.project_type && (
                  <p className="mt-1 text-[11px] text-red-400">{entryErrors.project_type}</p>
                )}
              </div>

              {/* Description (internal MID DATA -> Finance storage only) */}
              <div>
                <label
                  htmlFor="mid-data-invoice-description"
                  className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[#BDBDBD] font-medium"
                >
                  <span>Description</span>
                  <span className="text-[10px] text-[#BDBDBD]">
                    Internal use only · Stored in Finance
                  </span>
                </label>
                <textarea
                  id="mid-data-invoice-description"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter purpose or details of the invoice (stored in MID DATA Finance only)"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-y"
                />
              </div>

              {projectType === 'manual' ? (
                <div className="space-y-4">
                  {/* A. COMPANY / CLIENT INFORMATION */}
                  <div className="rounded-xl bg-black/50 border border-[#252525] p-3.5 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                      A. Company / Client Information
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor="manual-company-name"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Company Name *
                        </label>
                        <input
                          id="manual-company-name"
                          type="text"
                          value={manualCompanyName}
                          onChange={(e) => {
                            setManualCompanyName(e.target.value);
                            setEntryErrors((prev) => ({
                              ...prev,
                              manual_company_name: undefined,
                            }));
                          }}
                          placeholder="Enter company or client name"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                        />
                        {entryErrors.manual_company_name && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_company_name}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="manual-mobile-number"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Mobile Number
                        </label>
                        <input
                          id="manual-mobile-number"
                          type="tel"
                          value={manualMobile}
                          onChange={(e) => {
                            setManualMobile(e.target.value);
                            setEntryErrors((prev) => ({ ...prev, manual_mobile: undefined }));
                          }}
                          placeholder="e.g. +91 9876543210"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                        />
                        {entryErrors.manual_mobile && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_mobile}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="manual-email"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Email Address
                        </label>
                        <input
                          id="manual-email"
                          type="email"
                          value={manualEmail}
                          onChange={(e) => {
                            setManualEmail(e.target.value);
                            setEntryErrors((prev) => ({ ...prev, manual_email: undefined }));
                          }}
                          placeholder="client@company.com"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                        />
                        {entryErrors.manual_email && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="manual-address"
                        className="mb-1 block text-[#BDBDBD] font-medium"
                      >
                        Address
                      </label>
                      <textarea
                        id="manual-address"
                        rows={2}
                        value={manualAddress}
                        onChange={(e) => setManualAddress(e.target.value)}
                        placeholder="Enter client billing address"
                        className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-y"
                      />
                    </div>
                  </div>

                  {/* B. INVOICE INFORMATION */}
                  <div className="rounded-xl bg-black/50 border border-[#252525] p-3.5 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                      B. Invoice Information
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor="manual-invoice-number"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Invoice Number *
                        </label>
                        <input
                          id="manual-invoice-number"
                          type="text"
                          value={manualInvoiceNumber}
                          onChange={(e) => {
                            setManualInvoiceNumber(e.target.value);
                            setEntryErrors((prev) => ({
                              ...prev,
                              manual_invoice_number: undefined,
                            }));
                          }}
                          placeholder="e.g. MID-INV-2026-001"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-mono text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                        />
                        {entryErrors.manual_invoice_number && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_invoice_number}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="manual-due-date"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Due Date
                        </label>
                        <input
                          id="manual-due-date"
                          type="date"
                          min={entryDate || undefined}
                          value={manualDueDate}
                          onChange={(e) => {
                            setManualDueDate(e.target.value);
                            setEntryErrors((prev) => ({ ...prev, manual_due_date: undefined }));
                          }}
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                        />
                        {entryErrors.manual_due_date && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_due_date}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="manual-invoice-title"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Invoice Title / Description
                        </label>
                        <input
                          id="manual-invoice-title"
                          type="text"
                          value={manualInvoiceTitle}
                          onChange={(e) => setManualInvoiceTitle(e.target.value)}
                          placeholder="e.g. Annual Maintenance Retainer"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Service / Item Rows with Quantity, Rate & Amount */}
                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#BDBDBD] font-medium">
                          Service / Item Rows *
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => [
                              ...prev,
                              { item_name: '', quantity: '1', rate: '', amount: '' },
                            ])
                          }
                          className="flex items-center gap-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Item</span>
                        </button>
                      </div>

                      {items.map((row, idx) => {
                        const rowError = entryErrors.items?.[idx];
                        return (
                          <div
                            key={idx}
                            className="grid grid-cols-1 sm:grid-cols-[1fr_90px_130px_140px_auto] gap-2 items-start"
                          >
                            <div>
                              <label
                                htmlFor={`manual-item-desc-${idx}`}
                                className="mb-1 block text-[11px] text-[#BDBDBD]"
                              >
                                Service / Item Description *
                              </label>
                              <input
                                id={`manual-item-desc-${idx}`}
                                type="text"
                                value={row.item_name}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, item_name: nextVal } : item
                                    )
                                  );
                                }}
                                placeholder="e.g. Web Design Services"
                                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                              />
                              {rowError?.item_name && (
                                <p className="mt-1 text-[11px] text-red-400">
                                  {rowError.item_name}
                                </p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor={`manual-item-qty-${idx}`}
                                className="mb-1 block text-[11px] text-[#BDBDBD]"
                              >
                                Quantity *
                              </label>
                              <input
                                id={`manual-item-qty-${idx}`}
                                type="number"
                                step="any"
                                min="0.01"
                                value={row.quantity}
                                onChange={(e) => {
                                  const nextQty = e.target.value;
                                  setItems((prev) =>
                                    prev.map((item, i) => {
                                      if (i !== idx) return item;
                                      const q = parseFloat(nextQty);
                                      const r = parseFloat(item.rate);
                                      const calcAmt =
                                        !Number.isNaN(q) && q > 0 && !Number.isNaN(r) && r >= 0
                                          ? (q * r).toFixed(2)
                                          : item.amount;
                                      return { ...item, quantity: nextQty, amount: calcAmt };
                                    })
                                  );
                                }}
                                className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                              />
                              {rowError?.quantity && (
                                <p className="mt-1 text-[11px] text-red-400">
                                  {rowError.quantity}
                                </p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor={`manual-item-rate-${idx}`}
                                className="mb-1 block text-[11px] text-[#BDBDBD]"
                              >
                                Rate (₹) *
                              </label>
                              <input
                                id={`manual-item-rate-${idx}`}
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.rate}
                                onChange={(e) => {
                                  const nextRate = e.target.value;
                                  setItems((prev) =>
                                    prev.map((item, i) => {
                                      if (i !== idx) return item;
                                      const q = parseFloat(item.quantity);
                                      const r = parseFloat(nextRate);
                                      const calcAmt =
                                        !Number.isNaN(q) && q > 0 && !Number.isNaN(r) && r >= 0
                                          ? (q * r).toFixed(2)
                                          : item.amount;
                                      return { ...item, rate: nextRate, amount: calcAmt };
                                    })
                                  );
                                }}
                                placeholder="0.00"
                                className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                              />
                              {rowError?.rate && (
                                <p className="mt-1 text-[11px] text-red-400">{rowError.rate}</p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor={`manual-item-amount-${idx}`}
                                className="mb-1 block text-[11px] text-[#BDBDBD]"
                              >
                                Amount (₹) *
                              </label>
                              <input
                                id={`manual-item-amount-${idx}`}
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={row.amount}
                                onChange={(e) => {
                                  const nextAmt = e.target.value;
                                  setItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, amount: nextAmt } : item
                                    )
                                  );
                                }}
                                placeholder="0.00"
                                className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs font-semibold text-white focus:border-[#00E5F0] focus:outline-none"
                              />
                              {rowError?.amount && (
                                <p className="mt-1 text-[11px] text-red-400">{rowError.amount}</p>
                              )}
                            </div>

                            {items.length > 1 && (
                              <div className="sm:pt-5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setItems((prev) => prev.filter((_, i) => i !== idx));
                                    setEntryErrors((prev) => ({ ...prev, items: undefined }));
                                  }}
                                  aria-label={`Remove item ${idx + 1}`}
                                  className="rounded-lg bg-black border border-[#252525] p-2 text-red-400 hover:border-red-500/40 cursor-pointer"
                                  title="Remove item"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Discount, Tax/GST, Subtotal & Grand Total */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      <div className="rounded-lg bg-black border border-[#252525] px-3 py-2">
                        <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                          Subtotal
                        </span>
                        <span className="mt-0.5 block text-sm font-semibold text-white tabular-nums">
                          {formatInr(manualTotals.subtotal)}
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="manual-discount"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Discount (₹)
                        </label>
                        <input
                          id="manual-discount"
                          type="number"
                          step="0.01"
                          min="0"
                          value={manualDiscount}
                          onChange={(e) => {
                            setManualDiscount(e.target.value);
                            setEntryErrors((prev) => ({ ...prev, manual_discount: undefined }));
                          }}
                          placeholder="0.00"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                        />
                        {entryErrors.manual_discount && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_discount}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="manual-tax-percent"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Tax / GST (%)
                        </label>
                        <input
                          id="manual-tax-percent"
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={manualTaxPercent}
                          onChange={(e) => {
                            setManualTaxPercent(e.target.value);
                            setEntryErrors((prev) => ({
                              ...prev,
                              manual_tax_percent: undefined,
                            }));
                          }}
                          placeholder="0"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                        />
                        {manualTotals.taxAmount > 0 && (
                          <span className="mt-0.5 block text-[10px] text-[#BDBDBD]">
                            Tax: {formatInr(manualTotals.taxAmount)}
                          </span>
                        )}
                        {entryErrors.manual_tax_percent && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_tax_percent}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg bg-black border border-[#00E5F0]/40 px-3 py-2">
                        <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                          Grand Total
                        </span>
                        <span className="mt-0.5 block text-sm font-semibold text-[#00E5F0] tabular-nums">
                          {formatInr(manualTotals.grandTotal)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="manual-payment-terms"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Payment Terms
                        </label>
                        <textarea
                          id="manual-payment-terms"
                          rows={2}
                          value={manualPaymentTerms}
                          onChange={(e) => setManualPaymentTerms(e.target.value)}
                          placeholder="Payment terms (optional)"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-y"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="manual-additional-notes"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Additional Notes
                        </label>
                        <textarea
                          id="manual-additional-notes"
                          rows={2}
                          value={manualAdditionalNotes}
                          onChange={(e) => setManualAdditionalNotes(e.target.value)}
                          placeholder="Any additional notes shown on invoice (optional)"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-y"
                        />
                      </div>
                    </div>
                  </div>

                  {/* C. PAYMENT INFORMATION */}
                  <div className="rounded-xl bg-black/50 border border-[#252525] p-3.5 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00E5F0]">
                      C. Payment Information
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label
                          htmlFor="manual-payment-status"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Payment Status *
                        </label>
                        <select
                          id="manual-payment-status"
                          value={manualPaymentStatus}
                          onChange={(e) => {
                            const nextStatus = e.target.value as MidDataInvoiceStatus;
                            setManualPaymentStatus(nextStatus);
                            if (nextStatus === 'Paid') {
                              setManualAmountPaid(String(manualTotals.grandTotal));
                            } else if (nextStatus === 'Unpaid') {
                              setManualAmountPaid('0');
                            }
                            setEntryErrors((prev) => ({ ...prev, manual_amount_paid: undefined }));
                          }}
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-medium text-white focus:border-[#00E5F0] focus:outline-none"
                        >
                          <option value="Paid">Paid</option>
                          <option value="Partial">Partial</option>
                          <option value="Unpaid">Unpaid</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="manual-amount-paid"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Amount Paid (₹)
                        </label>
                        <input
                          id="manual-amount-paid"
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={manualPaymentStatus !== 'Partial'}
                          value={
                            manualPaymentStatus === 'Paid'
                              ? String(manualTotals.grandTotal)
                              : manualPaymentStatus === 'Unpaid'
                                ? '0'
                                : manualAmountPaid
                          }
                          onChange={(e) => {
                            setManualAmountPaid(e.target.value);
                            setEntryErrors((prev) => ({ ...prev, manual_amount_paid: undefined }));
                          }}
                          placeholder="0.00"
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white focus:border-[#00E5F0] focus:outline-none disabled:opacity-60"
                        />
                        {entryErrors.manual_amount_paid && (
                          <p className="mt-1 text-[11px] text-red-400">
                            {entryErrors.manual_amount_paid}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg bg-black border border-[#252525] px-3 py-2">
                        <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                          Remaining Amount
                        </span>
                        <span className="mt-0.5 block text-sm font-semibold text-amber-300 tabular-nums">
                          {formatInr(manualTotals.remainingAmount)}
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="manual-payment-date"
                          className="mb-1 block text-[#BDBDBD] font-medium"
                        >
                          Payment Date
                        </label>
                        <input
                          id="manual-payment-date"
                          type="date"
                          value={manualPaymentDate}
                          onChange={(e) => setManualPaymentDate(e.target.value)}
                          className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* 3. Select Stored Project / Meta Folder */}
                  <div>
                    <label
                      htmlFor="mid-data-stored-project"
                      className="mb-1 block text-[#BDBDBD] font-medium"
                    >
                      3. Select Stored{' '}
                      {projectType === 'student_project'
                        ? 'Student Project'
                        : projectType === 'maintenance'
                          ? 'Maintenance Project'
                          : projectType === 'meta'
                            ? 'Meta Folder'
                            : 'Project'}{' '}
                      *
                    </label>
                    {loadingCurrentProjects ? (
                      <div className="flex items-center gap-2 text-xs text-[#BDBDBD] py-1.5">
                        <Loader2 className="h-4 w-4 animate-spin text-[#00E5F0]" />
                        <span>Loading stored records...</span>
                      </div>
                    ) : (
                      <select
                        id="mid-data-stored-project"
                        value={effectiveSelectedProjectId}
                        onChange={(e) => handleSelectProjectChange(e.target.value)}
                        className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-medium text-white focus:border-[#00E5F0] focus:outline-none"
                      >
                        <option value="">
                          {currentProjectList.length === 0
                            ? projectType === 'student_project'
                              ? 'No saved Student Project records found'
                              : projectType === 'maintenance'
                                ? 'No saved Maintenance records found'
                                : projectType === 'meta'
                                  ? 'No saved Meta Folders found'
                                  : regularProjects.length === 0
                                    ? 'No saved Project records found'
                                    : 'No active Project records found'
                            : `Select a ${
                                projectType === 'student_project'
                                  ? 'Student Project'
                                  : projectType === 'maintenance'
                                    ? 'Maintenance Project'
                                    : projectType === 'meta'
                                      ? 'Meta Folder'
                                      : 'Project'
                              }...`}
                        </option>
                        {projectType === 'student_project'
                          ? studentProjects.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.student_name} — {sp.project_title} ({sp.college_name} · {formatInr(sp.budget)})
                              </option>
                            ))
                          : projectType === 'maintenance'
                            ? maintenanceProjects.map((mnt) => (
                                <option key={mnt.id} value={mnt.id}>
                                  {mnt.company_name} ({mnt.maintenance_code} · {mnt.start_date} to {mnt.end_date})
                                </option>
                              ))
                            : projectType === 'meta'
                              ? metaFolders.map((folder) => (
                                  <option key={folder.id} value={folder.id}>
                                    {folder.company_name} —{' '}
                                    {folder.meta_project || folder.meta_business_name}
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
                      <p className="mt-1 text-[11px] text-red-400">{entryErrors.project_id}</p>
                    )}

                    {selectedSnapshot && (
                      <div className="mt-2 rounded-lg bg-black border border-[#252525] p-2.5 flex items-start gap-3 text-[11px] text-[#BDBDBD]">
                        {projectType === 'meta' && (
                          <div className="h-10 w-10 rounded-lg bg-[#0D0D0D] border border-[#252525] flex items-center justify-center overflow-hidden shrink-0">
                            {selectedSnapshot.company_logo_url ? (
                              <img
                                src={selectedSnapshot.company_logo_url}
                                alt={selectedSnapshot.primary_name}
                                className="h-full w-full object-contain p-0.5"
                              />
                            ) : (
                              <Building2 className="h-4 w-4 text-[#00E5F0]" />
                            )}
                          </div>
                        )}
                        <div className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-white">
                              {selectedSnapshot.primary_name}
                            </span>
                            {projectType === 'meta' && selectedSnapshot.meta_project && (
                              <span className="text-[#00E5F0]">
                                {' '}
                                &middot; {selectedSnapshot.meta_project}
                              </span>
                            )}
                            {projectType !== 'meta' &&
                              selectedSnapshot.project_type !== 'maintenance' &&
                              selectedSnapshot.secondary_name && (
                                <span> &middot; {selectedSnapshot.secondary_name}</span>
                              )}
                            {selectedSnapshot.location && (
                              <span> &middot; {selectedSnapshot.location}</span>
                            )}
                            {selectedSnapshot.college_name && (
                              <span> &middot; {selectedSnapshot.college_name}</span>
                            )}
                          </div>
                          {selectedSnapshot.mobile_number && (
                            <span className="font-medium text-emerald-400 shrink-0">
                              {selectedSnapshot.mobile_number}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4. Item Name & 5. Amount (with Quantity & Rate when Project Type = Meta) */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#BDBDBD] font-medium">
                        {projectType === 'meta'
                          ? '4. Invoice Items, Quantity, Rate & Amount (₹) *'
                          : '4. Item Name & 5. Amount (₹) *'}
                      </span>
                      <div className="flex items-center gap-3">
                        {items.length > 1 && (
                          <span className="text-[11px] font-semibold text-[#00E5F0]">
                            Total:{' '}
                            {formatInr(
                              items.reduce((sum, row) => sum + (parseFloat(row.amount) || 0), 0)
                            )}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => [
                              ...prev,
                              { item_name: '', quantity: '1', rate: '', amount: '' },
                            ])
                          }
                          className="flex items-center gap-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors"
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
                          className={cn(
                            'grid grid-cols-1 gap-2.5 items-start',
                            projectType === 'meta'
                              ? 'sm:grid-cols-[1fr_140px_140px_auto]'
                              : 'sm:grid-cols-[1fr_180px_auto]'
                          )}
                        >
                          <div>
                            <label
                              htmlFor={`mid-data-invoice-item-${idx}`}
                              className="mb-1 block text-[#BDBDBD] font-medium"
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
                              placeholder={
                                projectType === 'meta'
                                  ? 'e.g. Meta Ads Management'
                                  : 'e.g. Website Development Services'
                              }
                              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                            />
                            {rowError?.item_name && (
                              <p className="mt-1 text-[11px] text-red-400">
                                {rowError.item_name}
                              </p>
                            )}
                          </div>

                          {projectType === 'meta' && (
                            <div>
                              <label
                                htmlFor={`mid-data-invoice-rate-${idx}`}
                                className="mb-1 block text-[#BDBDBD] font-medium"
                              >
                                Rate (₹)
                              </label>
                              <input
                                id={`mid-data-invoice-rate-${idx}`}
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.rate}
                                onChange={(e) => {
                                  const nextRate = e.target.value;
                                  setItems((prev) =>
                                    prev.map((item, i) => {
                                      if (i !== idx) return item;
                                      const r = parseFloat(nextRate);
                                      const calcAmt =
                                        !Number.isNaN(r) && r >= 0
                                          ? r.toFixed(2)
                                          : nextRate.trim() === ''
                                            ? ''
                                            : item.amount;
                                      return { ...item, rate: nextRate, amount: calcAmt };
                                    })
                                  );
                                }}
                                placeholder="0.00"
                                className="w-full rounded-lg bg-black border border-[#252525] px-2.5 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                              />
                              {rowError?.rate && (
                                <p className="mt-1 text-[11px] text-red-400">{rowError.rate}</p>
                              )}
                            </div>
                          )}

                          <div>
                            <label
                              htmlFor={`mid-data-invoice-amount-${idx}`}
                              className="mb-1 block text-[#BDBDBD] font-medium"
                            >
                              {items.length > 1 || projectType === 'meta'
                                ? `Amount (₹) *`
                                : '5. Amount (₹) *'}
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
                              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                            />
                            {rowError?.amount && (
                              <p className="mt-1 text-[11px] text-red-400">
                                {rowError.amount}
                              </p>
                            )}
                          </div>

                          {items.length > 1 && (
                            <div className="sm:pt-5">
                              <button
                                type="button"
                                onClick={() => {
                                  setItems((prev) => prev.filter((_, i) => i !== idx));
                                  setEntryErrors((prev) => ({ ...prev, items: undefined }));
                                }}
                                aria-label={`Remove item ${idx + 1}`}
                                className="rounded-lg bg-black border border-[#252525] p-2 text-red-400 hover:border-red-500/40 cursor-pointer"
                                title="Remove item"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* 6. Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="mid-data-payment-method"
                    className="mb-1 flex items-center gap-1.5 text-[#BDBDBD] font-medium"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-[#00E5F0]" />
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
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs font-medium text-white focus:border-[#00E5F0] focus:outline-none"
                  >
                    {INVOICE_PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                  {entryErrors.payment_method && (
                    <p className="mt-1 text-[11px] text-red-400">
                      {entryErrors.payment_method}
                    </p>
                  )}
                </div>

                {paymentMethod === 'Other' && (
                  <div>
                    <label
                      htmlFor="mid-data-payment-method-custom"
                      className="mb-1 block text-[#BDBDBD] font-medium"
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
                      className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                    />
                    {entryErrors.payment_method_custom && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {entryErrors.payment_method_custom}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 7. Preview & Save Invoice */}
              <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handlePreviewInvoice}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-4 py-2 text-xs font-medium disabled:opacity-60 cursor-pointer transition-colors"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </button>

                <button
                  type="submit"
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors"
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
              </div>
            </form>
          </div>

          {/* Saved Generated Invoices List */}
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-2.5 sm:p-4 lg:p-5 space-y-3 w-full min-w-0">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h2 className="text-sm font-semibold text-white">
                Saved Invoices ({savedInvoices.length})
              </h2>
            </div>

            {loadingInvoices ? (
              <div className="flex h-28 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
              </div>
            ) : savedInvoices.length === 0 ? (
              <div className="rounded-lg bg-black border border-[#252525] p-6 text-center text-xs text-[#BDBDBD]">
                No invoices generated yet. Fill the Entry form above and click Save Invoice.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#252525] w-full">
                <table className="w-full min-w-[780px] lg:min-w-full table-fixed text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-black text-[11px] font-semibold uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                      <th className="py-2.5 px-3 w-[112px] lg:w-[11%] whitespace-nowrap">Invoice No.</th>
                      <th className="py-2.5 px-3 w-[96px] lg:w-[104px] whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-3 w-[118px] lg:w-[12%] whitespace-nowrap">Project Type</th>
                      <th className="py-2.5 px-3 w-[155px] lg:w-[18%]">Stored Project</th>
                      <th className="py-2.5 px-3">Item Name</th>
                      <th className="py-2.5 px-3 w-[106px] lg:w-[11%] whitespace-nowrap">Payment</th>
                      <th className="py-2.5 px-3 w-[104px] lg:w-[11%] text-right whitespace-nowrap">Amount</th>
                      <th className="py-2.5 px-2.5 w-[96px] text-center whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#252525] text-white">
                    {savedInvoices.map((inv) => {
                      const paymentLabel =
                        inv.payment_method === 'Other' && inv.payment_method_custom
                          ? inv.payment_method_custom
                          : inv.payment_method;
                      return (
                        <tr key={inv.id} className="hover:bg-black/60 transition-colors align-middle">
                          <td className="py-2.5 px-3 font-semibold text-[#00E5F0] whitespace-nowrap">
                            {inv.invoice_number}
                          </td>
                          <td className="py-2.5 px-3 text-[#BDBDBD] whitespace-nowrap">
                            {inv.invoice_date}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                                inv.project_type === 'student_project'
                                  ? 'bg-[#00E5F0]/15 text-[#00E5F0]'
                                  : inv.project_type === 'maintenance'
                                    ? 'bg-emerald-500/15 text-emerald-400'
                                    : inv.project_type === 'manual'
                                      ? 'bg-violet-500/15 text-violet-300'
                                      : inv.project_type === 'meta'
                                        ? 'bg-pink-500/15 text-pink-300'
                                        : 'bg-[#0D0D0D] border border-[#252525] text-white'
                              )}
                            >
                              {inv.project_type === 'student_project'
                                ? 'Student Project'
                                : inv.project_type === 'maintenance'
                                  ? 'Maintenance'
                                  : inv.project_type === 'manual'
                                    ? 'Manual'
                                    : inv.project_type === 'meta'
                                      ? 'Meta'
                                      : 'Project'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-white break-words">
                            {inv.project_snapshot?.primary_name}
                            {inv.project_type === 'manual' &&
                            inv.project_snapshot?.invoice_title
                              ? ` · ${inv.project_snapshot.invoice_title}`
                              : inv.project_type === 'meta' &&
                                  inv.project_snapshot?.meta_project
                                ? ` · ${inv.project_snapshot.meta_project}`
                                : inv.project_type !== 'maintenance' &&
                                    inv.project_snapshot?.secondary_name
                                  ? ` · ${inv.project_snapshot.secondary_name}`
                                  : ''}
                          </td>
                          <td className="py-2.5 px-3 text-[#BDBDBD] break-words">
                            {inv.item_name}
                            {inv.items && inv.items.length > 1 && (
                              <span className="ml-1.5 inline-flex items-center rounded bg-[#00E5F0]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#00E5F0]">
                                {inv.items.length} items
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-emerald-400 whitespace-nowrap">
                            {paymentLabel}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-white whitespace-nowrap">
                            {formatInr(inv.amount)}
                          </td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingInvoice(inv)}
                                className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                                title="View / Print / Export Invoice"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditInvoice(inv)}
                                className="rounded p-1 bg-black border border-[#252525] text-emerald-400 hover:border-emerald-500/40 cursor-pointer"
                                title="Edit Invoice"
                                aria-label={`Edit invoice ${inv.invoice_number}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingInvoice(inv)}
                                className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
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
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: Editable Template Fields */}
          <div className="xl:col-span-5 rounded-xl bg-[#0D0D0D] p-4 sm:p-5 border border-[#252525] space-y-4">
            <div className="flex items-center gap-2 border-b border-[#252525] pb-2.5">
              <Building2 className="h-4 w-4 text-[#00E5F0]" />
              <h2 className="text-sm font-semibold text-white">
                Invoice Template Settings
              </h2>
            </div>

            {loadingTemplate ? (
              <div className="flex h-36 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
              </div>
            ) : (
              <form onSubmit={handleSaveTemplateSubmit} className="space-y-3 text-xs" noValidate>
                {/* A. Company Name */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-company-name"
                    className="mb-1 block text-[#BDBDBD] font-medium"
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
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                  {templateErrors.company_name && (
                    <p className="mt-1 text-[11px] text-red-400">
                      {templateErrors.company_name}
                    </p>
                  )}
                </div>

                {/* B. Company Logo */}
                <div>
                  <span className="mb-1 block text-[#BDBDBD] font-medium">
                    Company Logo
                  </span>
                  {companyLogo === DEFAULT_TEMPLATE_LOGO_SENTINEL ? (
                    <div className="flex items-center gap-3 p-2.5 rounded-lg bg-black border border-[#252525]">
                      <div className="h-14 w-20 rounded-lg bg-white border border-[#252525] shrink-0 overflow-hidden relative">
                        <img
                          src={suppliedInvoiceTemplateImg}
                          alt="Default Template Logo"
                          style={{ width: '360px', maxWidth: 'none', marginLeft: '-14px', marginTop: '-26px' }}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <p className="text-xs font-medium text-white">
                          Using template logo
                        </p>
                        <label className="inline-block text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer">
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
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Remove logo"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : companyLogo ? (
                    <div className="flex items-center gap-3 p-2.5 rounded-lg bg-black border border-[#252525]">
                      <div className="h-14 w-20 rounded-lg bg-white p-1 border border-[#252525] flex items-center justify-center shrink-0">
                        <img
                          src={companyLogo}
                          alt="Company Logo Preview"
                          className="max-h-full max-w-full w-auto h-auto object-contain"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <p className="text-xs font-medium text-white">
                          Custom logo selected
                        </p>
                        <div className="flex items-center gap-3">
                          <label className="inline-block text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer">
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
                            className="text-[11px] text-[#BDBDBD] hover:underline cursor-pointer"
                          >
                            Use template logo
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCompanyLogo(null)}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Remove logo"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="flex flex-col items-center justify-center p-3.5 rounded-lg bg-black border border-dashed border-[#252525] cursor-pointer hover:border-[#00E5F0] transition-colors">
                        <Upload className="h-5 w-5 text-[#00E5F0] mb-1" />
                        <span className="text-xs font-medium text-white">
                          Upload Company Logo
                        </span>
                        <span className="text-[10px] text-[#BDBDBD] mt-0.5">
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
                        className="text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer"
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
                    className="mb-1 block text-[#BDBDBD] font-medium"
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
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-y"
                  />
                  {templateErrors.company_address && (
                    <p className="mt-1 text-[11px] text-red-400">
                      {templateErrors.company_address}
                    </p>
                  )}
                </div>

                {/* D. Company Email */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-email"
                    className="mb-1 flex items-center gap-1.5 text-[#BDBDBD] font-medium"
                  >
                    <Mail className="h-3.5 w-3.5 text-[#00E5F0]" />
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
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                  {templateErrors.company_email && (
                    <p className="mt-1 text-[11px] text-red-400">
                      {templateErrors.company_email}
                    </p>
                  )}
                </div>

                {/* E. Company Website */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-website"
                    className="mb-1 flex items-center gap-1.5 text-[#BDBDBD] font-medium"
                  >
                    <Globe className="h-3.5 w-3.5 text-[#00E5F0]" />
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
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                  />
                  {templateErrors.company_website && (
                    <p className="mt-1 text-[11px] text-red-400">
                      {templateErrors.company_website}
                    </p>
                  )}
                </div>

                {/* F. Terms and Conditions */}
                <div>
                  <label
                    htmlFor="mid-data-tpl-terms"
                    className="mb-1 block text-[#BDBDBD] font-medium"
                  >
                    Terms and Conditions
                  </label>
                  <textarea
                    id="mid-data-tpl-terms"
                    rows={4}
                    value={termsAndConditions}
                    onChange={(e) => setTermsAndConditions(e.target.value)}
                    placeholder="Enter each term on a new line..."
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-y"
                  />
                </div>

                {/* E. Save Template */}
                <div className="pt-2 flex items-center justify-between gap-3">
                  {activeTemplate.updated_at ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Saved
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={saveTemplateMutation.isPending}
                    className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    {saveTemplateMutation.isPending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Template</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right: Live Template Preview */}
          <div className="xl:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#BDBDBD]">
                Invoice Template Preview
              </h3>
              <span className="text-[11px] text-[#BDBDBD]">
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
            className="absolute inset-0 bg-black/75"
            onClick={() => setPreviewInvoiceData(null)}
          />
          <div className="relative z-10 flex flex-col w-full max-w-4xl max-h-[92vh] rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#252525] bg-black">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    Invoice Preview
                  </h3>
                  <span className="inline-flex items-center rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                    Not Saved Yet
                  </span>
                </div>
                <p className="text-[11px] text-[#BDBDBD]">
                  {previewInvoiceData.project_snapshot?.primary_name} &middot;{' '}
                  {formatInr(previewInvoiceData.amount ?? 0)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceData(null)}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Edit</span>
                </button>

                <button
                  type="button"
                  onClick={triggerSaveInvoice}
                  disabled={createInvoiceMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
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
                  className="p-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
                  aria-label="Close invoice preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-black">
              <InvoiceDocument data={previewInvoiceData} />
            </div>
          </div>
        </div>
      )}

      {/* Generated Invoice View / Print / Export Modal */}
      {viewingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => setViewingInvoice(null)}
          />
          <div className="relative z-10 flex flex-col w-full max-w-4xl max-h-[92vh] rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#252525] bg-black">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {viewingInvoice.invoice_number}
                </h3>
                <p className="text-[11px] text-[#BDBDBD]">
                  {viewingInvoice.project_snapshot?.primary_name} &middot; {formatInr(viewingInvoice.amount)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={isPrinting}
                  className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {isPrinting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Printer className="h-3.5 w-3.5" />
                  )}
                  <span>Print</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExportingPdf}
                  className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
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
                  className="p-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
                  aria-label="Close invoice viewer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-black">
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
