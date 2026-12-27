import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';
import type { MidFinanceProject } from '@/services/midFinanceProjectService';

export const MAINTENANCE_DOCUMENTS_BUCKET = 'maintenance-documents';
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024; // 50 MB

export const MAINTENANCE_EXPENSE_CATEGORIES = [
  'Server / Hosting',
  'Domain / SSL',
  'Bug Fixing',
  'Feature Update',
  'Third-Party API',
  'Support',
  'Software',
  'General',
] as const;

export const MAINTENANCE_PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Net Banking',
  'Other',
] as const;

export interface MaintenanceProjectRecord {
  id: string;
  task_id: string | null;
  company_id: string;
  original_project_id: string;
  maintenance_code: string;
  maintenance_name: string;
  company_name: string;
  project_name: string;
  address?: string | null;
  mobile_number?: string | null;
  company_logo?: string | null;
  maintenance_amount?: number | null;
  is_active?: boolean;
  start_date: string;
  end_date: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceDocumentRecord {
  id: string;
  maintenance_id: string;
  document_name: string;
  storage_path: string;
  file_type: string;
  file_size: number;
  uploaded_by: string | null;
  uploaded_at: string;
}

export interface MaintenanceExpenseRecord {
  id: string;
  maintenance_id: string;
  description: string;
  category: string;
  expense_date: string;
  amount: number;
  payment_method: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceBugRecord {
  id: string;
  maintenance_id: string;
  bug_title: string;
  description: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceFinancialSummary {
  totalAmount: number;
  totalPaid: number;
  remainingAmount: number;
  totalExpenses: number;
  profit: number;
}

function roundCurrency(value: number): number {
  const n = Number((Number.isFinite(value) ? value : 0).toFixed(2));
  return n === 0 ? 0 : n;
}

/** Computes Maintenance folder financial totals accurately (supporting negative profit). */
export function calculateMaintenanceFinancials(params: {
  invoices: Array<{ amount: number; paid_amount?: number | null }>;
  expenses: Array<{ amount: number }>;
  baseAmount?: number | null;
}): MaintenanceFinancialSummary {
  const invoiceTotal = roundCurrency(
    params.invoices.reduce((sum, inv) => sum + Math.max(0, Number(inv.amount) || 0), 0)
  );
  const baseAmount = Math.max(0, roundCurrency(Number(params.baseAmount) || 0));
  // Use base Maintenance Amount initially and avoid double-counting when invoices exist
  const totalAmount = roundCurrency(Math.max(baseAmount, invoiceTotal));
  const totalPaid = roundCurrency(
    params.invoices.reduce((sum, inv) => {
      const invTotal = Math.max(0, Number(inv.amount) || 0);
      const rawPaid = inv.paid_amount != null ? Number(inv.paid_amount) : invTotal;
      return sum + Math.max(0, Math.min(invTotal, Number.isFinite(rawPaid) ? rawPaid : 0));
    }, 0)
  );
  const remainingAmount = Math.max(0, roundCurrency(totalAmount - totalPaid));
  const totalExpenses = roundCurrency(
    params.expenses.reduce((sum, exp) => sum + Math.max(0, Number(exp.amount) || 0), 0)
  );
  const profit = roundCurrency(totalPaid - totalExpenses);

  return {
    totalAmount,
    totalPaid,
    remainingAmount,
    totalExpenses,
    profit,
  };
}

function formatDbError(error: { message?: string; code?: string } | null, fallback: string): Error {
  if (!error) return new Error(fallback);
  const msg = error.message || fallback;
  if (
    error.code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  ) {
    return new Error(
      'Maintenance database tables are not created yet. Run migration 061_mid_data_maintenance_system.sql in Supabase SQL Editor.'
    );
  }
  return new Error(msg);
}

function generateNextMaintenanceCode(existingCodes: string[]): string {
  const year = new Date().getFullYear();
  const prefix = `MNT-${year}-`;
  let maxSeq = 0;

  for (const code of existingCodes) {
    if (code && code.startsWith(prefix)) {
      const num = parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'document';
}

export async function getMaintenanceProjects(taskId?: string): Promise<MaintenanceProjectRecord[]> {
  let query = supabase
    .from('maintenance_projects')
    .select('*')
    .order('created_at', { ascending: false });

  if (taskId) {
    query = query.or(`task_id.eq.${taskId},task_id.is.null`);
  }

  const { data, error } = await query;
  if (error) {
    throw formatDbError(error, 'Failed to load Maintenance projects.');
  }
  return (data || []) as MaintenanceProjectRecord[];
}

export async function getMaintenanceProjectById(id: string): Promise<MaintenanceProjectRecord | null> {
  if (!id) return null;
  const { data, error } = await supabase
    .from('maintenance_projects')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw formatDbError(error, 'Failed to load Maintenance project.');
  }
  return (data as MaintenanceProjectRecord) || null;
}

export async function createMaintenanceProject(
  taskId: string,
  input: {
    project: MidFinanceProject;
    start_date: string;
    end_date: string;
    maintenance_amount: number;
    maintenance_name?: string;
  }
): Promise<MaintenanceProjectRecord> {
  const startDate = input.start_date.trim();
  const endDate = input.end_date.trim();
  const maintenanceAmount = Number(input.maintenance_amount);
  if (!startDate || !endDate) {
    throw new Error('Maintenance Start Date and End Date are required.');
  }
  if (endDate < startDate) {
    throw new Error('Maintenance End Date must be equal to or later than Start Date.');
  }
  if (!Number.isFinite(maintenanceAmount) || maintenanceAmount <= 0) {
    throw new Error('Please enter a valid positive Maintenance Amount.');
  }

  const user = await getSessionUser();
  const existing = await getMaintenanceProjects();
  const maintenanceCode = generateNextMaintenanceCode(
    existing.map((m) => m.maintenance_code)
  );
  const maintenanceName =
    input.maintenance_name?.trim() || `${input.project.company_name} - Maintenance`;

  const insertPayload: Record<string, unknown> = {
    task_id: taskId || null,
    company_id: input.project.id,
    original_project_id: input.project.id,
    maintenance_code: maintenanceCode,
    maintenance_name: maintenanceName,
    company_name: input.project.company_name,
    project_name: '',
    address: input.project.address || null,
    mobile_number: input.project.mobile_number || null,
    company_logo: input.project.company_logo || null,
    maintenance_amount: Number(maintenanceAmount.toFixed(2)),
    is_active: true,
    start_date: startDate,
    end_date: endDate,
    created_by: user?.id || null,
  };

  let { data, error } = await supabase
    .from('maintenance_projects')
    .insert(insertPayload)
    .select('*')
    .single();

  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    const missingMsg = error.message || '';
    if (missingMsg.includes('maintenance_amount')) {
      throw new Error(
        'Maintenance Amount column is missing. Run migration 063_maintenance_amount.sql in Supabase SQL Editor.'
      );
    }
    delete insertPayload.address;
    delete insertPayload.mobile_number;
    delete insertPayload.company_logo;
    delete insertPayload.is_active;
    const retry = await supabase
      .from('maintenance_projects')
      .insert(insertPayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw formatDbError(error, 'Failed to create Maintenance project.');
  }
  return {
    ...(data as MaintenanceProjectRecord),
    is_active: (data as MaintenanceProjectRecord).is_active !== false,
  };
}

export async function toggleMaintenanceProjectActive(
  id: string,
  isActive: boolean
): Promise<MaintenanceProjectRecord> {
  const { data, error } = await supabase
    .from('maintenance_projects')
    .update({
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '42703' || (error.message || '').includes('is_active')) {
      throw new Error(
        'Active/Inactive status column is missing. Run migration 062_maintenance_active_toggle_and_company_fields.sql in Supabase SQL Editor.'
      );
    }
    throw formatDbError(error, 'Failed to update Maintenance status.');
  }
  return data as MaintenanceProjectRecord;
}

export async function updateMaintenanceProject(
  id: string,
  updates: {
    maintenance_name?: string;
    maintenance_amount?: number;
    start_date: string;
    end_date: string;
  }
): Promise<MaintenanceProjectRecord> {
  const startDate = updates.start_date.trim();
  const endDate = updates.end_date.trim();
  if (!startDate || !endDate) {
    throw new Error('Maintenance Start Date and End Date are required.');
  }
  if (endDate < startDate) {
    throw new Error('Maintenance End Date must be equal to or later than Start Date.');
  }

  const payload: Record<string, unknown> = {
    start_date: startDate,
    end_date: endDate,
    updated_at: new Date().toISOString(),
  };
  if (updates.maintenance_name?.trim()) {
    payload.maintenance_name = updates.maintenance_name.trim();
  }
  if (updates.maintenance_amount !== undefined) {
    const amt = Number(updates.maintenance_amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error('Please enter a valid positive Maintenance Amount.');
    }
    payload.maintenance_amount = Number(amt.toFixed(2));
  }

  const { data, error } = await supabase
    .from('maintenance_projects')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '42703' || (error.message || '').includes('maintenance_amount')) {
      throw new Error(
        'Maintenance Amount column is missing. Run migration 063_maintenance_amount.sql in Supabase SQL Editor.'
      );
    }
    throw formatDbError(error, 'Failed to update Maintenance project.');
  }
  return data as MaintenanceProjectRecord;
}

export async function deleteMaintenanceProject(id: string): Promise<void> {
  // Clean up stored document files in storage bucket before cascading row delete
  try {
    const docs = await getMaintenanceDocuments(id);
    if (docs.length > 0) {
      await supabase.storage
        .from(MAINTENANCE_DOCUMENTS_BUCKET)
        .remove(docs.map((d) => d.storage_path));
    }
  } catch {
    // Proceed with DB delete cleanly
  }

  const { error } = await supabase
    .from('maintenance_projects')
    .delete()
    .eq('id', id);

  if (error) {
    throw formatDbError(error, 'Failed to delete Maintenance project.');
  }
}

// ==========================================
// DOCUMENTS
// ==========================================
export async function getMaintenanceDocuments(
  maintenanceId: string
): Promise<MaintenanceDocumentRecord[]> {
  if (!maintenanceId) return [];
  const { data, error } = await supabase
    .from('maintenance_documents')
    .select('*')
    .eq('maintenance_id', maintenanceId)
    .order('uploaded_at', { ascending: false });

  if (error) {
    throw formatDbError(error, 'Failed to load Maintenance documents.');
  }
  return (data || []) as MaintenanceDocumentRecord[];
}

export async function uploadMaintenanceDocument(
  maintenanceId: string,
  file: File
): Promise<MaintenanceDocumentRecord> {
  if (!file || file.size <= 0) {
    throw new Error('Selected document is empty.');
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('Document size must not exceed 50 MB.');
  }

  const user = await getSessionUser();
  const safeName = sanitizeFileName(file.name);
  const storagePath = `maintenance/${maintenanceId}/${Date.now()}_${safeName}`;

  const { error: uploadErr } = await supabase.storage
    .from(MAINTENANCE_DOCUMENTS_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message || 'Failed to upload document to Supabase Storage.');
  }

  const fileType = file.type || file.name.split('.').pop()?.toUpperCase() || 'FILE';

  const { data, error } = await supabase
    .from('maintenance_documents')
    .insert({
      maintenance_id: maintenanceId,
      document_name: file.name,
      storage_path: storagePath,
      file_type: fileType,
      file_size: file.size,
      uploaded_by: user?.id || null,
    })
    .select('*')
    .single();

  if (error) {
    await supabase.storage.from(MAINTENANCE_DOCUMENTS_BUCKET).remove([storagePath]);
    throw formatDbError(error, 'Failed to save Maintenance document metadata.');
  }

  return data as MaintenanceDocumentRecord;
}

export async function getMaintenanceDocumentSignedUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(MAINTENANCE_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate document access link.');
  }
  return data.signedUrl;
}

export async function deleteMaintenanceDocument(doc: MaintenanceDocumentRecord): Promise<void> {
  try {
    await supabase.storage
      .from(MAINTENANCE_DOCUMENTS_BUCKET)
      .remove([doc.storage_path]);
  } catch {
    // Non-blocking storage removal
  }

  const { error } = await supabase
    .from('maintenance_documents')
    .delete()
    .eq('id', doc.id);

  if (error) {
    throw formatDbError(error, 'Failed to delete Maintenance document.');
  }
}

// ==========================================
// EXPENSES
// ==========================================
export async function getMaintenanceExpensesAll(): Promise<MaintenanceExpenseRecord[]> {
  const { data, error } = await supabase
    .from('maintenance_expenses')
    .select('*')
    .order('expense_date', { ascending: false });

  if (error) {
    throw formatDbError(error, 'Failed to load Maintenance expenses.');
  }
  return ((data || []) as MaintenanceExpenseRecord[]).map((row) => ({
    ...row,
    amount: Number(row.amount || 0),
  }));
}

export async function getMaintenanceExpenses(
  maintenanceId: string
): Promise<MaintenanceExpenseRecord[]> {
  if (!maintenanceId) return [];
  const { data, error } = await supabase
    .from('maintenance_expenses')
    .select('*')
    .eq('maintenance_id', maintenanceId)
    .order('expense_date', { ascending: false });

  if (error) {
    throw formatDbError(error, 'Failed to load Maintenance expenses.');
  }
  return ((data || []) as MaintenanceExpenseRecord[]).map((row) => ({
    ...row,
    amount: Number(row.amount || 0),
  }));
}

export async function addMaintenanceExpense(
  maintenanceId: string,
  input: {
    description: string;
    category: string;
    expense_date: string;
    amount: number;
    payment_method?: string;
    notes?: string;
  }
): Promise<MaintenanceExpenseRecord> {
  const user = await getSessionUser();
  const { data, error } = await supabase
    .from('maintenance_expenses')
    .insert({
      maintenance_id: maintenanceId,
      description: input.description.trim(),
      category: input.category.trim() || 'General',
      expense_date: input.expense_date.trim(),
      amount: Number(input.amount || 0),
      payment_method: input.payment_method?.trim() || null,
      notes: input.notes?.trim() || null,
      created_by: user?.id || null,
    })
    .select('*')
    .single();

  if (error) {
    throw formatDbError(error, 'Failed to add Maintenance expense.');
  }
  return { ...(data as MaintenanceExpenseRecord), amount: Number(data.amount || 0) };
}

export async function updateMaintenanceExpense(
  id: string,
  input: {
    description: string;
    category: string;
    expense_date: string;
    amount: number;
    payment_method?: string;
    notes?: string;
  }
): Promise<MaintenanceExpenseRecord> {
  const { data, error } = await supabase
    .from('maintenance_expenses')
    .update({
      description: input.description.trim(),
      category: input.category.trim() || 'General',
      expense_date: input.expense_date.trim(),
      amount: Number(input.amount || 0),
      payment_method: input.payment_method?.trim() || null,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw formatDbError(error, 'Failed to update Maintenance expense.');
  }
  return { ...(data as MaintenanceExpenseRecord), amount: Number(data.amount || 0) };
}

export async function deleteMaintenanceExpense(id: string): Promise<void> {
  const { error } = await supabase
    .from('maintenance_expenses')
    .delete()
    .eq('id', id);

  if (error) {
    throw formatDbError(error, 'Failed to delete Maintenance expense.');
  }
}

// ==========================================
// BUG FIXING
// ==========================================
export async function getMaintenanceBugs(
  maintenanceId: string
): Promise<MaintenanceBugRecord[]> {
  if (!maintenanceId) return [];
  const { data, error } = await supabase
    .from('maintenance_bugs')
    .select('*')
    .eq('maintenance_id', maintenanceId)
    .order('created_at', { ascending: false });

  if (error) {
    throw formatDbError(error, 'Failed to load Maintenance bugs.');
  }
  return (data || []) as MaintenanceBugRecord[];
}

export async function addMaintenanceBug(
  maintenanceId: string,
  input: {
    bug_title: string;
    description: string;
  }
): Promise<MaintenanceBugRecord> {
  const user = await getSessionUser();
  const { data, error } = await supabase
    .from('maintenance_bugs')
    .insert({
      maintenance_id: maintenanceId,
      bug_title: input.bug_title.trim(),
      description: input.description.trim(),
      created_by: user?.id || null,
    })
    .select('*')
    .single();

  if (error) {
    throw formatDbError(error, 'Failed to add bug record.');
  }
  return data as MaintenanceBugRecord;
}

export async function updateMaintenanceBug(
  id: string,
  input: {
    bug_title: string;
    description: string;
  }
): Promise<MaintenanceBugRecord> {
  const { data, error } = await supabase
    .from('maintenance_bugs')
    .update({
      bug_title: input.bug_title.trim(),
      description: input.description.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw formatDbError(error, 'Failed to update bug record.');
  }
  return data as MaintenanceBugRecord;
}

export async function deleteMaintenanceBug(id: string): Promise<void> {
  const { error } = await supabase
    .from('maintenance_bugs')
    .delete()
    .eq('id', id);

  if (error) {
    throw formatDbError(error, 'Failed to delete bug record.');
  }
}
