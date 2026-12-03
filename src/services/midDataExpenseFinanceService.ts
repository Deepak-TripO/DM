import {
  getMidFinanceEntries,
  createMidFinanceEntry,
  updateMidFinanceEntry,
  deleteMidFinanceEntry,
} from '@/services/midFinanceService';
import type { MidFinanceProjectExpense } from '@/services/midFinanceProjectService';

const PROJECT_EXPENSE_FINANCE_LINK_PREFIX = '__MDPEXP__:';
const activeExpenseFinanceSyncs = new Map<string, Promise<string | null>>();

function isUUID(val?: string | null): boolean {
  return (
    !!val &&
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val)
  );
}

/** Returns the unique category marker linking a MID DATA -> Finance entry to a Project Expense ID. */
export function getProjectExpenseFinanceLinkCategory(expenseId: string): string {
  return `${PROJECT_EXPENSE_FINANCE_LINK_PREFIX}${expenseId}`;
}

/**
 * Creates or updates the MID DATA -> Finance Outgoing transaction linked to a Project Expense Breakdown entry.
 * Ensures exactly one linked Outgoing transaction exists per unique expense entry ID.
 */
export async function syncProjectExpenseToMidDataFinance(
  taskId: string,
  expense: Pick<MidFinanceProjectExpense, 'id' | 'title' | 'date' | 'amount'>,
  companyName?: string,
  userId?: string
): Promise<string | null> {
  if (!taskId || !expense?.id) return null;

  const inflight = activeExpenseFinanceSyncs.get(expense.id);
  if (inflight) {
    return inflight;
  }

  const runSync = async (): Promise<string | null> => {
    const linkCategory = getProjectExpenseFinanceLinkCategory(expense.id);
    const expenseTitle = (expense.title || '').trim();
    const finalAmount = Number(expense.amount || 0);
    const safeCompany = (companyName || '').trim();

    const existingEntries = await getMidFinanceEntries(taskId);
    const matches = existingEntries.filter((entry) => entry.category === linkCategory);

    if (matches.length > 0) {
      const primary = matches[0];
      await updateMidFinanceEntry(primary.id, {
        date: expense.date,
        company_name: safeCompany,
        item: safeCompany,
        category: linkCategory,
        description: expenseTitle,
        person: 'Outgoing',
        amount: finalAmount,
        outgoing_amount: finalAmount,
        elumugam_amount: finalAmount,
        incoming_amount: null,
        deepak_amount: null,
      });

      if (matches.length > 1) {
        await Promise.all(matches.slice(1).map((dup) => deleteMidFinanceEntry(dup.id)));
      }

      return primary.id;
    }

    const created = await createMidFinanceEntry({
      task_id: taskId,
      date: expense.date,
      company_name: safeCompany,
      item: safeCompany,
      category: linkCategory,
      description: expenseTitle,
      person: 'Outgoing',
      amount: finalAmount,
      outgoing_amount: finalAmount,
      elumugam_amount: finalAmount,
      incoming_amount: null,
      deepak_amount: null,
      created_by: isUUID(userId) ? userId : undefined,
    });

    return created.id;
  };

  const promise = runSync().finally(() => {
    activeExpenseFinanceSyncs.delete(expense.id);
  });
  activeExpenseFinanceSyncs.set(expense.id, promise);
  return promise;
}

/**
 * Removes the MID DATA -> Finance transaction linked to a deleted Project Expense Breakdown entry
 * so Outgoing totals remain accurate.
 */
export async function removeProjectExpenseFromMidDataFinance(
  taskId: string,
  expenseId: string
): Promise<void> {
  if (!taskId || !expenseId) return;

  const linkCategory = getProjectExpenseFinanceLinkCategory(expenseId);
  const existingEntries = await getMidFinanceEntries(taskId);
  const matches = existingEntries.filter((entry) => entry.category === linkCategory);

  if (matches.length > 0) {
    await Promise.all(matches.map((entry) => deleteMidFinanceEntry(entry.id)));
  }
}
