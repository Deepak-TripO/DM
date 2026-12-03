import type { MidDataInvoiceRecord } from '@/services/midDataInvoiceService';
import type { MidFinanceInvoice } from '@/services/midFinanceProjectService';

export interface ProjectInvoiceSummary {
  totalProjectAmount: number;
  totalPaidAmount: number;
  remainingAmount: number;
}

function roundCurrency(value: number): number {
  return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

/**
 * Calculates Total Paid Amount and Remaining Amount strictly from saved invoices
 * belonging to the specified project ID, counting each unique invoice ID at most once
 * using its final saved invoice amount.
 */
export function calculateProjectInvoiceSummary(params: {
  projectId: string;
  totalProjectAmount: number;
  generatedInvoices: MidDataInvoiceRecord[];
  uploadedInvoices: MidFinanceInvoice[];
}): ProjectInvoiceSummary {
  const { projectId, totalProjectAmount, generatedInvoices, uploadedInvoices } = params;
  const safeProjectTotal = Math.max(0, roundCurrency(Number(totalProjectAmount) || 0));

  if (!projectId) {
    return {
      totalProjectAmount: safeProjectTotal,
      totalPaidAmount: 0,
      remainingAmount: safeProjectTotal,
    };
  }

  let paidSum = 0;
  const seenInvoiceIds = new Set<string>();

  generatedInvoices.forEach((inv) => {
    if (
      !inv ||
      !inv.id ||
      !inv.project_id ||
      inv.project_id !== projectId ||
      inv.project_type !== 'project' ||
      seenInvoiceIds.has(inv.id)
    ) {
      return;
    }
    seenInvoiceIds.add(inv.id);
    const finalInvoiceAmount = Number(inv.amount);
    if (Number.isFinite(finalInvoiceAmount) && finalInvoiceAmount > 0) {
      paidSum += finalInvoiceAmount;
    }
  });

  uploadedInvoices.forEach((inv) => {
    if (
      !inv ||
      !inv.id ||
      !inv.project_id ||
      inv.project_id !== projectId ||
      seenInvoiceIds.has(inv.id)
    ) {
      return;
    }
    seenInvoiceIds.add(inv.id);
    const uploadedAmount = Number(inv.amount);
    if (Number.isFinite(uploadedAmount) && uploadedAmount > 0) {
      paidSum += uploadedAmount;
    }
  });

  const totalPaidAmount = roundCurrency(paidSum);
  const remainingAmount = Math.max(0, roundCurrency(safeProjectTotal - totalPaidAmount));

  return {
    totalProjectAmount: safeProjectTotal,
    totalPaidAmount,
    remainingAmount,
  };
}
