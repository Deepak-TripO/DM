import type { MidDataInvoiceRecord } from '@/services/midDataInvoiceService';
import type { MidFinanceInvoice, MidFinanceProjectExpense } from '@/services/midFinanceProjectService';

export interface ProjectInvoiceSummary {
  totalProjectAmount: number;
  totalPaidAmount: number;
  remainingAmount: number;
}

function roundCurrency(value: number): number {
  const num = Number((Number.isFinite(value) ? value : 0).toFixed(2));
  return num === 0 ? 0 : num;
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

/**
 * Calculates total project expenses strictly from saved Expense Breakdown entries
 * belonging to the specified project ID, counting each unique expense ID once.
 */
export function calculateProjectExpensesTotal(
  projectId: string,
  expenses: Array<Pick<MidFinanceProjectExpense, 'id' | 'project_id' | 'amount'>>
): number {
  if (!projectId || !Array.isArray(expenses)) return 0;

  let expenseSum = 0;
  const seenExpenseIds = new Set<string>();

  expenses.forEach((expense) => {
    if (
      !expense ||
      !expense.id ||
      (expense.project_id && expense.project_id !== projectId) ||
      seenExpenseIds.has(expense.id)
    ) {
      return;
    }
    seenExpenseIds.add(expense.id);
    const amount = Number(expense.amount);
    if (Number.isFinite(amount) && amount > 0) {
      expenseSum += amount;
    }
  });

  return roundCurrency(expenseSum);
}

/** Calculates Profit = Total Paid - Total Expenses (preserving negative values when expenses exceed payments). */
export function calculateProjectProfit(totalPaidAmount: number, totalExpensesAmount: number): number {
  const safePaid = Number.isFinite(totalPaidAmount) ? totalPaidAmount : 0;
  const safeExpenses = Number.isFinite(totalExpensesAmount) ? totalExpensesAmount : 0;
  return roundCurrency(safePaid - safeExpenses);
}
