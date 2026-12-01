import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidDataInvoicesForProject,
  getMidDataInvoiceTemplate,
  getDefaultInvoiceTemplate,
  deleteMidDataInvoice,
  type MidDataInvoiceProjectType,
  type MidDataInvoiceRecord,
} from '@/services/midDataInvoiceService';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  InvoiceDocument,
  exportInvoiceToPdf,
  printInvoiceSheet,
} from './InvoiceDocument';
import {
  FileText,
  Eye,
  Trash2,
  Printer,
  Download,
  Loader2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

interface ProjectGeneratedInvoicesListProps {
  taskId: string;
  projectType: MidDataInvoiceProjectType;
  projectId: string;
  projectLabel: string;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

/**
 * Displays Admin-generated invoices strictly belonging to a specific MID DATA Project or Student Project,
 * complete with View, Print, Export PDF, and Delete actions.
 */
export function ProjectGeneratedInvoicesList({
  taskId,
  projectType,
  projectId,
}: ProjectGeneratedInvoicesListProps) {
  const queryClient = useQueryClient();
  const modalInvoiceRef = useRef<HTMLDivElement>(null);

  const [viewingInvoice, setViewingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<MidDataInvoiceRecord | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const { data: generatedInvoices = [], isLoading } = useQuery({
    queryKey: ['midDataInvoices', taskId, projectType, projectId],
    queryFn: () => getMidDataInvoicesForProject(taskId, projectType, projectId),
    enabled: Boolean(taskId && projectId),
  });

  const { data: activeTemplate } = useQuery({
    queryKey: ['midDataInvoiceTemplate', taskId],
    queryFn: () => getMidDataInvoiceTemplate(taskId),
    enabled: Boolean(taskId),
  });

  const deleteMutation = useMutation({
    mutationFn: (invoiceId: string) => deleteMidDataInvoice(taskId, invoiceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midDataInvoices'] });
      setDeletingInvoice(null);
      toast.success('Invoice deleted');
    },
    onError: () => toast.error('Failed to delete invoice'),
  });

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

  if (isLoading) {
    return (
      <div className="flex h-20 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-[#0B438C]" />
      </div>
    );
  }

  if (generatedInvoices.length === 0) {
    return null;
  }

  const fallbackTemplate = activeTemplate || getDefaultInvoiceTemplate(taskId);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B438C]">
          Generated Invoices ({generatedInvoices.length})
        </span>
      </div>

      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {generatedInvoices.map((inv) => {
          const paymentLabel =
            inv.payment_method === 'Other' && inv.payment_method_custom
              ? inv.payment_method_custom
              : inv.payment_method;

          return (
            <div
              key={inv.id}
              onClick={() => setViewingInvoice(inv)}
              className="flex items-center justify-between p-3 rounded-2xl neu-card hover:neu-pressed transition-all text-xs cursor-pointer border border-[#0B438C]/10"
            >
              <div className="min-w-0 flex-1 flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[#0B438C] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[#0B438C] truncate">
                      {inv.invoice_number}
                    </span>
                    <span className="text-[11px] font-black text-emerald-600">
                      {formatInr(inv.amount)}
                    </span>
                    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {paymentLabel}
                    </span>
                  </div>
                  <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)] truncate">
                    {inv.item_name} &middot; {inv.invoice_date}
                  </p>
                </div>
              </div>

              <div
                className="flex items-center gap-1 shrink-0 ml-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setViewingInvoice(inv)}
                  className="p-1.5 rounded-lg neu-btn text-[#0B438C] hover:bg-[#0B438C]/10 cursor-pointer"
                  title="View / Print / Export Invoice"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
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
          );
        })}
      </div>

      {/* View / Print / Export Generated Invoice Modal */}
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
                  {viewingInvoice.project_snapshot?.primary_name} &middot;{' '}
                  {formatInr(viewingInvoice.amount)}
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
                  template: viewingInvoice.template_snapshot || fallbackTemplate,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Delete Invoice Confirmation */}
      <ConfirmDialog
        open={!!deletingInvoice}
        onClose={() => setDeletingInvoice(null)}
        onConfirm={() => deletingInvoice && deleteMutation.mutate(deletingInvoice.id)}
        title="Delete invoice?"
        description={`Are you sure you want to delete invoice "${deletingInvoice?.invoice_number}"?`}
        confirmLabel="Delete Invoice"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
