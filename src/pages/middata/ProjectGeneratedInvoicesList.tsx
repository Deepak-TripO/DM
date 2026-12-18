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
      <div className="flex h-16 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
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
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#00E5F0]">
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
              className="flex items-center justify-between p-2.5 rounded-lg bg-black hover:border-[#00E5F0] transition-colors text-xs cursor-pointer border border-[#252525]"
            >
              <div className="min-w-0 flex-1 flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#00E5F0] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#00E5F0] truncate">
                      {inv.invoice_number}
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-400">
                      {formatInr(inv.amount)}
                    </span>
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                      {paymentLabel}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#BDBDBD] truncate">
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
                  className="p-1.5 rounded bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                  title="View / Print / Export Invoice"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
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
          );
        })}
      </div>

      {/* View / Print / Export Generated Invoice Modal */}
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
                  {viewingInvoice.project_snapshot?.primary_name} &middot;{' '}
                  {formatInr(viewingInvoice.amount)}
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
