import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';
import {
  deleteInvoicesForMetaFolder,
  type MidDataInvoiceRecord,
} from '@/services/midDataInvoiceService';

export const MID_DATA_META_BUCKET = 'mid-data-meta-media';
const MAX_LOGO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_MEDIA_BYTES = 50 * 1024 * 1024; // 50 MB
const SIGNED_URL_EXPIRY_SECONDS = 60 * 60 * 24 * 7; // 7 days so cached views survive laptop sleep

export const META_EXPENSE_CATEGORIES = [
  'Ad Spend',
  'Creative Design',
  'Video Editing',
  'Content Creation',
  'Management Fee',
  'Software / Tools',
  'Other',
] as const;

export const META_EXPENSE_PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Net Banking',
  'Other',
] as const;

export const MID_META_OBJECTIVES = [
  'Awareness',
  'Traffic',
  'Engagement',
  'Leads',
  'App Promotion',
  'Sales',
] as const;

export type MidMetaObjective = (typeof MID_META_OBJECTIVES)[number];
export type MidMetaEntryStatus = 'Active' | 'Inactive';

export interface MidDataMetaFolderRecord {
  id: string;
  task_id: string | null;
  company_name: string;
  meta_project: string;
  company_address: string;
  mobile_number: string;
  company_logo_path: string | null;
  company_logo_url?: string | null;
  meta_business_name: string;
  meta_business_id: string;
  meta_ad_account_name: string;
  meta_ad_account_id: string;
  meta_business_page_name: string;
  meta_business_page_url: string;
  is_deleted?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaExpenseRecord {
  id: string;
  folder_id: string;
  task_id: string | null;
  description: string;
  category: string;
  expense_date: string;
  amount: number;
  payment_method: string | null;
  notes: string | null;
  is_deleted?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaFolderFinancialSummary {
  totalBudget: number;
  totalInvoiceAmount: number;
  totalPaid: number;
  remainingAmount: number;
  totalExpenses: number;
  profit: number;
}

export interface MidDataMetaEntryRecord {
  id: string;
  folder_id: string;
  task_id: string | null;
  company_name: string;
  campaign_name: string;
  campaign_objective: MidMetaObjective;
  campaign_id: string;
  ad_account_name: string;
  campaign_start_date: string | null;
  campaign_end_date: string | null;
  daily_budget: number;
  total_budget?: number;
  amount_spent: number;
  total_reach: number;
  total_impressions: number;
  total_leads: number;
  campaign_status: MidMetaEntryStatus;
  notes: string;
  media_path: string | null;
  media_url?: string | null;
  media_type: 'image' | 'video' | null;
  media_name: string | null;
  is_deleted?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateMetaFolderInput {
  company_name: string;
  meta_project: string;
  company_address: string;
  mobile_number: string;
  logo_file?: File | null;
  existing_logo_path?: string | null;
  meta_business_name: string;
  meta_business_id: string;
  meta_ad_account_name: string;
  meta_ad_account_id: string;
  meta_business_page_name: string;
  meta_business_page_url: string;
}

export interface UpsertMetaEntryInput {
  folder_id: string;
  company_name: string;
  campaign_name?: string;
  campaign_objective: MidMetaObjective;
  campaign_id?: string;
  ad_account_name?: string;
  campaign_start_date?: string | null;
  campaign_end_date?: string | null;
  daily_budget: number;
  total_budget?: number;
  amount_spent: number;
  total_reach: number;
  total_impressions: number;
  total_leads: number;
  campaign_status?: MidMetaEntryStatus;
  notes?: string;
  media_file?: File | null;
  existing_media_path?: string | null;
  existing_media_type?: 'image' | 'video' | null;
  existing_media_name?: string | null;
  remove_media?: boolean;
}

function isUUID(val?: string | null): boolean {
  return (
    !!val &&
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val)
  );
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'file';
}

export function normalizeTextKey(val?: string | null): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeMetaUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isValidOptionalUrl(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (/\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(normalizeMetaUrl(trimmed));
    return Boolean(parsed.hostname && parsed.hostname.includes('.'));
  } catch {
    return false;
  }
}

export function isValidMobileNumber(raw?: string | null): boolean {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function isMissingMetaFoldersTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = (e.message || '').toLowerCase();
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    ((msg.includes('mid_data_meta_folders') ||
      msg.includes('mid_data_meta_entries') ||
      msg.includes('mid_data_meta_expenses')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function roundCurrency(value: number): number {
  const n = Number((Number.isFinite(value) ? value : 0).toFixed(2));
  return n === 0 ? 0 : n;
}

/**
 * Calculates Service Total Paid for a specific Meta folder by summing
 * Grand Total amounts of valid, deduplicated Meta invoices linked to that folder.
 */
export function calculateMetaFolderServiceTotalPaid(
  folderId: string,
  invoices: MidDataInvoiceRecord[]
): number {
  if (!folderId) return 0;
  const seenInvoiceIds = new Set<string>();
  let totalPaidSum = 0;

  for (const inv of invoices) {
    if (!inv?.id || inv.project_type !== 'meta') continue;
    const linkedFolderId =
      inv.meta_folder_id || inv.project_snapshot?.meta_folder_id || inv.project_id;
    if (linkedFolderId !== folderId) continue;
    if (seenInvoiceIds.has(inv.id)) continue;
    seenInvoiceIds.add(inv.id);

    const grandTotal = Number(inv.amount || 0);
    if (Number.isFinite(grandTotal) && grandTotal > 0) {
      totalPaidSum += grandTotal;
    }
  }

  return roundCurrency(totalPaidSum);
}

/**
 * Calculates active Budget for a specific Meta folder strictly by summing
 * Daily Budget amounts of all non-deleted Active advertising entries in that folder.
 */
export function calculateMetaFolderActiveBudget(
  folderId: string,
  campaigns: MidDataMetaEntryRecord[]
): number {
  if (!folderId) return 0;
  const seenCampaignIds = new Set<string>();
  let activeBudgetSum = 0;

  for (const camp of campaigns) {
    if (!camp?.id || camp.is_deleted || camp.campaign_status !== 'Active') continue;
    if (camp.folder_id !== folderId) continue;
    if (seenCampaignIds.has(camp.id)) continue;
    seenCampaignIds.add(camp.id);

    const daily = Number(camp.daily_budget || 0);
    if (Number.isFinite(daily) && daily > 0) {
      activeBudgetSum += daily;
    }
  }

  return roundCurrency(activeBudgetSum);
}

/**
 * Calculates per-folder Meta Finance summaries strictly from active (non-deleted),
 * deduplicated campaign, invoice, and expense records belonging to that Meta folder.
 */
export function calculateMetaFolderFinancials(params: {
  folderId: string;
  campaigns: MidDataMetaEntryRecord[];
  invoices: MidDataInvoiceRecord[];
  expenses: MetaExpenseRecord[];
}): MetaFolderFinancialSummary {
  const seenCampaignIds = new Set<string>();
  let totalBudgetSum = 0;
  for (const camp of params.campaigns) {
    if (!camp?.id || camp.is_deleted || camp.folder_id !== params.folderId) continue;
    if (seenCampaignIds.has(camp.id)) continue;
    seenCampaignIds.add(camp.id);
    const campBudget =
      Number(camp.total_budget) > 0 ? Number(camp.total_budget) : Number(camp.daily_budget) || 0;
    totalBudgetSum += Math.max(0, campBudget);
  }

  const seenInvoiceIds = new Set<string>();
  let totalInvoiceSum = 0;
  let totalPaidSum = 0;
  for (const inv of params.invoices) {
    if (!inv?.id || inv.project_type !== 'meta') continue;
    const invFolderId = inv.meta_folder_id || inv.project_snapshot?.meta_folder_id || inv.project_id;
    if (invFolderId !== params.folderId) continue;
    if (seenInvoiceIds.has(inv.id)) continue;
    seenInvoiceIds.add(inv.id);

    const invTotal = Math.max(0, Number(inv.amount) || 0);
    totalInvoiceSum += invTotal;

    const rawPaid =
      inv.paid_amount != null
        ? Number(inv.paid_amount)
        : inv.invoice_status === 'Unpaid'
          ? 0
          : invTotal;
    const clampedPaid = Math.max(0, Math.min(invTotal, Number.isFinite(rawPaid) ? rawPaid : 0));
    totalPaidSum += clampedPaid;
  }

  const seenExpenseIds = new Set<string>();
  let totalExpensesSum = 0;
  for (const exp of params.expenses) {
    if (!exp?.id || exp.is_deleted || exp.folder_id !== params.folderId) continue;
    if (seenExpenseIds.has(exp.id)) continue;
    seenExpenseIds.add(exp.id);
    totalExpensesSum += Math.max(0, Number(exp.amount) || 0);
  }

  const totalBudget = roundCurrency(totalBudgetSum);
  const totalInvoiceAmount = roundCurrency(totalInvoiceSum);
  const totalPaid = roundCurrency(totalPaidSum);
  const remainingAmount = Math.max(0, roundCurrency(totalInvoiceAmount - totalPaid));
  const totalExpenses = roundCurrency(totalExpensesSum);
  const profit = roundCurrency(totalPaid - totalExpenses);

  return {
    totalBudget,
    totalInvoiceAmount,
    totalPaid,
    remainingAmount,
    totalExpenses,
    profit,
  };
}

function formatMetaFolderDbError(err: { code?: string; message?: string } | null, fallback: string): Error {
  if (!err) return new Error(fallback);
  if (isMissingMetaFoldersTableError(err)) {
    return new Error(
      'Database setup required: Run migration 064_mid_data_meta_folders.sql in Supabase SQL Editor first.'
    );
  }
  if (err.code === '23505') {
    return new Error(
      'A Meta folder already exists for this Company Name and Meta Business Account.'
    );
  }
  return new Error(err.message || fallback);
}

async function getSignedMediaUrl(path?: string | null): Promise<string | null> {
  if (!path) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const { data, error } = await supabase.storage
      .from(MID_DATA_META_BUCKET)
      .createSignedUrl(path, SIGNED_URL_EXPIRY_SECONDS);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function refreshMetaMediaUrl(path?: string | null): Promise<string | null> {
  return getSignedMediaUrl(path);
}

async function uploadToMetaBucket(
  folderPrefix: string,
  file: File,
  maxBytes: number,
  allowedTypes: 'image' | 'image_or_video'
): Promise<{ path: string; mediaType: 'image' | 'video' }> {
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  if (allowedTypes === 'image' && !isImage) {
    throw new Error('Company Logo must be an image file (JPG, PNG, WebP, GIF, or SVG).');
  }
  if (allowedTypes === 'image_or_video' && !isImage && !isVideo) {
    throw new Error('Campaign media must be an image or video file.');
  }
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`File size exceeds the ${maxMb} MB limit.`);
  }

  const safeName = sanitizeFileName(file.name);
  const uniqueId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${folderPrefix}/${uniqueId}_${safeName}`;

  const { error } = await supabase.storage
    .from(MID_DATA_META_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });

  if (error) {
    throw new Error(error.message || 'Failed to upload file to Supabase Storage.');
  }

  return {
    path: storagePath,
    mediaType: isVideo ? 'video' : 'image',
  };
}

export async function getMidDataMetaFolders(taskId?: string): Promise<{
  folders: MidDataMetaFolderRecord[];
  tableMissing: boolean;
}> {
  let query = supabase
    .from('mid_data_meta_folders')
    .select('*')
    .or('is_deleted.is.null,is_deleted.eq.false')
    .order('created_at', { ascending: false });

  if (taskId && isUUID(taskId)) {
    query = query.or(`task_id.eq.${taskId},task_id.is.null`);
  }

  let { data, error } = await query;

  // Fallback gracefully if migration 066 is_deleted column hasn't been added yet
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    let fallbackQuery = supabase
      .from('mid_data_meta_folders')
      .select('*')
      .order('created_at', { ascending: false });
    if (taskId && isUUID(taskId)) {
      fallbackQuery = fallbackQuery.or(`task_id.eq.${taskId},task_id.is.null`);
    }
    const retry = await fallbackQuery;
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isMissingMetaFoldersTableError(error)) {
      return { folders: [], tableMissing: true };
    }
    throw formatMetaFolderDbError(error, 'Failed to load Meta folders.');
  }

  const rows = ((data || []) as MidDataMetaFolderRecord[]).filter((r) => !r.is_deleted);
  const enriched = await Promise.all(
    rows.map(async (row) => ({
      ...row,
      meta_project: String(row.meta_project || ''),
      company_logo_url: await getSignedMediaUrl(row.company_logo_path),
    }))
  );

  return { folders: enriched, tableMissing: false };
}

export async function createMidDataMetaFolder(
  taskId: string,
  input: CreateMetaFolderInput
): Promise<MidDataMetaFolderRecord> {
  const user = await getSessionUser();
  if (!user) throw new Error('You must be signed in to create a Meta folder.');

  const companyName = input.company_name.trim().replace(/\s+/g, ' ');
  const metaProject = input.meta_project.trim().replace(/\s+/g, ' ');
  const companyAddress = input.company_address.trim();
  const mobileNumber = input.mobile_number.trim();
  const metaBusinessName = input.meta_business_name.trim().replace(/\s+/g, ' ');
  const metaBusinessId = input.meta_business_id.trim();
  const metaAdAccountName = input.meta_ad_account_name.trim();
  const metaAdAccountId = input.meta_ad_account_id.trim();
  const metaBusinessPageName = input.meta_business_page_name.trim();
  const metaBusinessPageUrl = input.meta_business_page_url.trim();

  if (!companyName) throw new Error('Company Name is required.');
  if (!metaProject) throw new Error('Meta Project is required.');
  if (!companyAddress) throw new Error('Company Address is required.');
  if (!mobileNumber || !isValidMobileNumber(mobileNumber)) {
    throw new Error('Please enter a valid Mobile Number (10–15 digits).');
  }
  if (!metaBusinessName) throw new Error('Meta Business Name is required.');
  if (!isValidOptionalUrl(metaBusinessPageUrl)) {
    throw new Error('Please enter a valid Meta Business Page URL.');
  }

  // Duplicate check across non-deleted folders: same company + Meta Business Name + Meta Business ID
  const { data: existingRows, error: checkErr } = await supabase
    .from('mid_data_meta_folders')
    .select('id, company_name, meta_business_name, meta_business_id');

  if (checkErr) {
    throw formatMetaFolderDbError(checkErr, 'Failed to check duplicate Meta folders.');
  }

  const dup = (existingRows || []).find(
    (r: { company_name: string; meta_business_name: string; meta_business_id: string }) =>
      normalizeTextKey(r.company_name) === normalizeTextKey(companyName) &&
      normalizeTextKey(r.meta_business_name) === normalizeTextKey(metaBusinessName) &&
      normalizeTextKey(r.meta_business_id) === normalizeTextKey(metaBusinessId)
  );
  if (dup) {
    throw new Error(
      'A Meta folder already exists for this Company Name and Meta Business Account.'
    );
  }

  let logoPath: string | null = input.existing_logo_path || null;
  if (input.logo_file) {
    const uploaded = await uploadToMetaBucket('logos', input.logo_file, MAX_LOGO_BYTES, 'image');
    logoPath = uploaded.path;
  }

  const { data, error } = await supabase
    .from('mid_data_meta_folders')
    .insert({
      task_id: isUUID(taskId) ? taskId : null,
      company_name: companyName,
      meta_project: metaProject,
      company_address: companyAddress,
      mobile_number: mobileNumber,
      company_logo_path: logoPath,
      meta_business_name: metaBusinessName,
      meta_business_id: metaBusinessId,
      meta_ad_account_name: metaAdAccountName,
      meta_ad_account_id: metaAdAccountId,
      meta_business_page_name: metaBusinessPageName,
      meta_business_page_url: metaBusinessPageUrl,
      created_by: user.id,
    })
    .select('*')
    .single();

  if (error) {
    // Cleanup newly uploaded logo if DB insert failed
    if (input.logo_file && logoPath) {
      await supabase.storage.from(MID_DATA_META_BUCKET).remove([logoPath]).catch(() => {});
    }
    if (
      (error.code === '42703' || error.code === 'PGRST204') &&
      (error.message || '').includes('meta_project')
    ) {
      throw new Error(
        'Meta Project column is missing. Run migration 066_mid_data_meta_project_and_finance.sql in Supabase SQL Editor.'
      );
    }
    throw formatMetaFolderDbError(error, 'Failed to create Meta folder.');
  }

  const row = data as MidDataMetaFolderRecord;
  return {
    ...row,
    meta_project: String(row.meta_project || ''),
    company_logo_url: await getSignedMediaUrl(row.company_logo_path),
  };
}

export async function updateMidDataMetaFolder(
  id: string,
  input: CreateMetaFolderInput
): Promise<MidDataMetaFolderRecord> {
  if (!isUUID(id)) throw new Error('Invalid Meta folder ID.');

  const companyName = input.company_name.trim().replace(/\s+/g, ' ');
  const metaProject = input.meta_project.trim().replace(/\s+/g, ' ');
  const companyAddress = input.company_address.trim();
  const mobileNumber = input.mobile_number.trim();
  const metaBusinessName = input.meta_business_name.trim().replace(/\s+/g, ' ');
  const metaBusinessId = input.meta_business_id.trim();
  const metaAdAccountName = input.meta_ad_account_name.trim();
  const metaAdAccountId = input.meta_ad_account_id.trim();
  const metaBusinessPageName = input.meta_business_page_name.trim();
  const metaBusinessPageUrl = input.meta_business_page_url.trim();

  if (!companyName) throw new Error('Company Name is required.');
  if (!metaProject) throw new Error('Meta Project is required.');
  if (!companyAddress) throw new Error('Company Address is required.');
  if (!mobileNumber || !isValidMobileNumber(mobileNumber)) {
    throw new Error('Please enter a valid Mobile Number (10–15 digits).');
  }
  if (!metaBusinessName) throw new Error('Meta Business Name is required.');
  if (!isValidOptionalUrl(metaBusinessPageUrl)) {
    throw new Error('Please enter a valid Meta Business Page URL.');
  }

  let logoPath: string | null = input.existing_logo_path || null;
  if (input.logo_file) {
    const uploaded = await uploadToMetaBucket('logos', input.logo_file, MAX_LOGO_BYTES, 'image');
    logoPath = uploaded.path;
  }

  const { data, error } = await supabase
    .from('mid_data_meta_folders')
    .update({
      company_name: companyName,
      meta_project: metaProject,
      company_address: companyAddress,
      mobile_number: mobileNumber,
      company_logo_path: logoPath,
      meta_business_name: metaBusinessName,
      meta_business_id: metaBusinessId,
      meta_ad_account_name: metaAdAccountName,
      meta_ad_account_id: metaAdAccountId,
      meta_business_page_name: metaBusinessPageName,
      meta_business_page_url: metaBusinessPageUrl,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (
      (error.code === '42703' || error.code === 'PGRST204') &&
      (error.message || '').includes('meta_project')
    ) {
      throw new Error(
        'Meta Project column is missing. Run migration 066_mid_data_meta_project_and_finance.sql in Supabase SQL Editor.'
      );
    }
    throw formatMetaFolderDbError(error, 'Failed to update Meta folder.');
  }

  const row = data as MidDataMetaFolderRecord;
  return {
    ...row,
    meta_project: String(row.meta_project || ''),
    company_logo_url: await getSignedMediaUrl(row.company_logo_path),
  };
}

export async function deleteMidDataMetaFolder(
  folder: MidDataMetaFolderRecord,
  taskIdFallback?: string
): Promise<void> {
  if (!isUUID(folder.id)) throw new Error('Invalid Meta folder ID.');

  // Delete all invoices & linked MID DATA Finance rows belonging to this Meta folder
  const effectiveTaskId = folder.task_id || taskIdFallback || '';
  if (effectiveTaskId) {
    await deleteInvoicesForMetaFolder(effectiveTaskId, folder.id).catch(() => {});
  }

  // Clean up entry media files and logo file
  try {
    const { data: entryPaths } = await supabase
      .from('mid_data_meta_entries')
      .select('media_path')
      .eq('folder_id', folder.id);
    const pathsToRemove = [
      ...(folder.company_logo_path ? [folder.company_logo_path] : []),
      ...(entryPaths || [])
        .map((e: { media_path: string | null }) => e.media_path)
        .filter((p): p is string => Boolean(p)),
    ];
    if (pathsToRemove.length > 0) {
      await supabase.storage.from(MID_DATA_META_BUCKET).remove(pathsToRemove);
    }
  } catch {
    // Proceed with DB delete cleanly
  }

  // Deleting folder cascades mid_data_meta_entries, mid_data_meta_expenses, and mid_data_invoices (via FK)
  const { error } = await supabase
    .from('mid_data_meta_folders')
    .delete()
    .eq('id', folder.id);

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to delete Meta folder.');
  }
}

export async function getAllMidDataMetaEntries(
  taskId?: string
): Promise<MidDataMetaEntryRecord[]> {
  let query = supabase
    .from('mid_data_meta_entries')
    .select('*')
    .or('is_deleted.is.null,is_deleted.eq.false')
    .order('created_at', { ascending: false });

  if (taskId && isUUID(taskId)) {
    query = query.or(`task_id.eq.${taskId},task_id.is.null`);
  }

  let { data, error } = await query;
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    let fallbackQuery = supabase
      .from('mid_data_meta_entries')
      .select('*')
      .order('created_at', { ascending: false });
    if (taskId && isUUID(taskId)) {
      fallbackQuery = fallbackQuery.or(`task_id.eq.${taskId},task_id.is.null`);
    }
    const retry = await fallbackQuery;
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isMissingMetaFoldersTableError(error)) return [];
    throw formatMetaFolderDbError(error, 'Failed to load advertising entries.');
  }

  return ((data || []) as MidDataMetaEntryRecord[])
    .filter((row) => !row.is_deleted)
    .map((row) => ({
      ...row,
      daily_budget: Number(row.daily_budget) || 0,
      total_budget: Number(row.total_budget) || 0,
      amount_spent: Number(row.amount_spent) || 0,
      total_reach: Number(row.total_reach) || 0,
      total_impressions: Number(row.total_impressions) || 0,
      total_leads: Number(row.total_leads) || 0,
      media_url: null,
    }));
}

export async function getMidDataMetaEntries(folderId: string): Promise<MidDataMetaEntryRecord[]> {
  if (!isUUID(folderId)) return [];

  let { data, error } = await supabase
    .from('mid_data_meta_entries')
    .select('*')
    .eq('folder_id', folderId)
    .or('is_deleted.is.null,is_deleted.eq.false')
    .order('created_at', { ascending: false });

  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    const retry = await supabase
      .from('mid_data_meta_entries')
      .select('*')
      .eq('folder_id', folderId)
      .order('created_at', { ascending: false });
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to load advertising entries.');
  }

  const rows = ((data || []) as MidDataMetaEntryRecord[]).filter((r) => !r.is_deleted);
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      daily_budget: Number(row.daily_budget) || 0,
      total_budget: Number(row.total_budget) || 0,
      amount_spent: Number(row.amount_spent) || 0,
      total_reach: Number(row.total_reach) || 0,
      total_impressions: Number(row.total_impressions) || 0,
      total_leads: Number(row.total_leads) || 0,
      media_url: await getSignedMediaUrl(row.media_path),
    }))
  );
}

export async function createMidDataMetaEntry(
  taskId: string,
  input: UpsertMetaEntryInput
): Promise<MidDataMetaEntryRecord> {
  const user = await getSessionUser();
  if (!user) throw new Error('You must be signed in to add advertising entries.');

  if (!MID_META_OBJECTIVES.includes(input.campaign_objective)) {
    throw new Error('Please select a valid Campaign Objective.');
  }
  const campaignName = (input.campaign_name || '').trim().replace(/\s+/g, ' ');
  if (!campaignName) {
    throw new Error('Campaign Name is required.');
  }
  if (
    input.campaign_start_date &&
    input.campaign_end_date &&
    input.campaign_end_date < input.campaign_start_date
  ) {
    throw new Error('Campaign End Date cannot be before Start Date.');
  }
  if (input.daily_budget < 0 || !Number.isFinite(input.daily_budget)) {
    throw new Error('Daily Budget must be a valid non-negative number.');
  }
  const safeTotalBudget = Number(input.total_budget ?? 0);
  if (safeTotalBudget < 0 || !Number.isFinite(safeTotalBudget)) {
    throw new Error('Total Budget must be a valid non-negative number.');
  }
  if (input.amount_spent < 0 || !Number.isFinite(input.amount_spent)) {
    throw new Error('Amount Spent must be a valid non-negative number.');
  }

  let mediaPath: string | null = null;
  let mediaType: 'image' | 'video' | null = null;
  let mediaName: string | null = null;

  if (input.media_file) {
    const uploaded = await uploadToMetaBucket(
      `campaigns/${input.folder_id}`,
      input.media_file,
      MAX_MEDIA_BYTES,
      'image_or_video'
    );
    mediaPath = uploaded.path;
    mediaType = uploaded.mediaType;
    mediaName = input.media_file.name;
  }

  const { data, error } = await supabase
    .from('mid_data_meta_entries')
    .insert({
      folder_id: input.folder_id,
      task_id: isUUID(taskId) ? taskId : null,
      company_name: input.company_name.trim(),
      campaign_name: campaignName,
      campaign_objective: input.campaign_objective,
      campaign_id: (input.campaign_id || '').trim(),
      ad_account_name: (input.ad_account_name || '').trim(),
      campaign_start_date: input.campaign_start_date || null,
      campaign_end_date: input.campaign_end_date || null,
      daily_budget: Number(input.daily_budget.toFixed(2)),
      total_budget: Number(safeTotalBudget.toFixed(2)),
      amount_spent: Number(input.amount_spent.toFixed(2)),
      total_reach: Math.max(0, Math.round(Number(input.total_reach) || 0)),
      total_impressions: Math.max(0, Math.round(Number(input.total_impressions) || 0)),
      total_leads: Math.max(0, Math.round(Number(input.total_leads) || 0)),
      campaign_status: input.campaign_status === 'Inactive' ? 'Inactive' : 'Active',
      notes: (input.notes || '').trim(),
      media_path: mediaPath,
      media_type: mediaType,
      media_name: mediaName,
      created_by: user.id,
    })
    .select('*')
    .single();

  if (error) {
    if (mediaPath) {
      await supabase.storage.from(MID_DATA_META_BUCKET).remove([mediaPath]).catch(() => {});
    }
    throw formatMetaFolderDbError(error, 'Failed to save advertising entry.');
  }

  const row = data as MidDataMetaEntryRecord;
  return {
    ...row,
    media_url: await getSignedMediaUrl(row.media_path),
  };
}

export async function updateMidDataMetaEntry(
  id: string,
  input: UpsertMetaEntryInput
): Promise<MidDataMetaEntryRecord> {
  if (!isUUID(id)) throw new Error('Invalid entry ID.');

  if (!MID_META_OBJECTIVES.includes(input.campaign_objective)) {
    throw new Error('Please select a valid Campaign Objective.');
  }
  const campaignName = (input.campaign_name || '').trim().replace(/\s+/g, ' ');
  if (!campaignName) {
    throw new Error('Campaign Name is required.');
  }
  if (
    input.campaign_start_date &&
    input.campaign_end_date &&
    input.campaign_end_date < input.campaign_start_date
  ) {
    throw new Error('Campaign End Date cannot be before Start Date.');
  }
  if (input.daily_budget < 0 || !Number.isFinite(input.daily_budget)) {
    throw new Error('Daily Budget must be a valid non-negative number.');
  }
  if (
    input.total_budget !== undefined &&
    (input.total_budget < 0 || !Number.isFinite(input.total_budget))
  ) {
    throw new Error('Total Budget must be a valid non-negative number.');
  }
  if (input.amount_spent < 0 || !Number.isFinite(input.amount_spent)) {
    throw new Error('Amount Spent must be a valid non-negative number.');
  }

  let mediaPath: string | null = input.remove_media ? null : input.existing_media_path || null;
  let mediaType: 'image' | 'video' | null = input.remove_media
    ? null
    : input.existing_media_type || null;
  let mediaName: string | null = input.remove_media ? null : input.existing_media_name || null;

  if (input.media_file) {
    const uploaded = await uploadToMetaBucket(
      `campaigns/${input.folder_id}`,
      input.media_file,
      MAX_MEDIA_BYTES,
      'image_or_video'
    );
    mediaPath = uploaded.path;
    mediaType = uploaded.mediaType;
    mediaName = input.media_file.name;
  }

  const updatePayload: Record<string, unknown> = {
    campaign_objective: input.campaign_objective,
    campaign_start_date: input.campaign_start_date || null,
    campaign_end_date: input.campaign_end_date || null,
    daily_budget: Number(input.daily_budget.toFixed(2)),
    amount_spent: Number(input.amount_spent.toFixed(2)),
    total_reach: Math.max(0, Math.round(Number(input.total_reach) || 0)),
    total_impressions: Math.max(0, Math.round(Number(input.total_impressions) || 0)),
    total_leads: Math.max(0, Math.round(Number(input.total_leads) || 0)),
    notes: (input.notes || '').trim(),
    media_path: mediaPath,
    media_type: mediaType,
    media_name: mediaName,
    updated_at: new Date().toISOString(),
  };

  if (input.total_budget !== undefined) {
    updatePayload.total_budget = Number(input.total_budget.toFixed(2));
  }

  // Preserve existing Campaign Name / ID / Ad Account / Status in DB unless explicitly supplied
  if (input.campaign_name !== undefined && input.campaign_name.trim()) {
    updatePayload.campaign_name = input.campaign_name.trim().replace(/\s+/g, ' ');
  }
  if (input.campaign_id !== undefined) {
    updatePayload.campaign_id = input.campaign_id.trim();
  }
  if (input.ad_account_name !== undefined) {
    updatePayload.ad_account_name = input.ad_account_name.trim();
  }
  if (input.campaign_status !== undefined) {
    updatePayload.campaign_status = input.campaign_status === 'Inactive' ? 'Inactive' : 'Active';
  }

  const { data, error } = await supabase
    .from('mid_data_meta_entries')
    .update(updatePayload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to update advertising entry.');
  }

  const row = data as MidDataMetaEntryRecord;
  return {
    ...row,
    media_url: await getSignedMediaUrl(row.media_path),
  };
}

export async function deleteMidDataMetaEntry(entry: MidDataMetaEntryRecord): Promise<void> {
  if (!isUUID(entry.id)) throw new Error('Invalid entry ID.');

  if (entry.media_path) {
    await supabase.storage.from(MID_DATA_META_BUCKET).remove([entry.media_path]).catch(() => {});
  }

  const { error } = await supabase
    .from('mid_data_meta_entries')
    .delete()
    .eq('id', entry.id);

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to delete advertising entry.');
  }
}

// =====================================================================
// META FOLDER EXPENSES (Per-Folder Finance)
// =====================================================================
export async function getMetaFolderExpenses(folderId: string): Promise<MetaExpenseRecord[]> {
  if (!isUUID(folderId)) return [];

  const { data, error } = await supabase
    .from('mid_data_meta_expenses')
    .select('*')
    .eq('folder_id', folderId)
    .or('is_deleted.is.null,is_deleted.eq.false')
    .order('expense_date', { ascending: false });

  if (error) {
    if (isMissingMetaFoldersTableError(error)) return [];
    throw formatMetaFolderDbError(error, 'Failed to load Meta expenses.');
  }

  return ((data || []) as MetaExpenseRecord[])
    .filter((r) => !r.is_deleted)
    .map((r) => ({
      ...r,
      amount: Number(r.amount) || 0,
    }));
}

export async function addMetaFolderExpense(
  taskId: string,
  folderId: string,
  input: {
    description: string;
    category: string;
    expense_date: string;
    amount: number;
    payment_method?: string;
    notes?: string;
  }
): Promise<MetaExpenseRecord> {
  const user = await getSessionUser();
  if (!user) throw new Error('You must be signed in to add expenses.');

  const desc = input.description.trim();
  if (!desc) throw new Error('Expense Description is required.');
  if (!input.expense_date) throw new Error('Expense Date is required.');
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    throw new Error('Expense Amount must be a valid non-negative number.');
  }

  const { data, error } = await supabase
    .from('mid_data_meta_expenses')
    .insert({
      folder_id: folderId,
      task_id: isUUID(taskId) ? taskId : null,
      description: desc,
      category: (input.category || 'Ad Spend').trim(),
      expense_date: input.expense_date,
      amount: Number(input.amount.toFixed(2)),
      payment_method: input.payment_method?.trim() || null,
      notes: input.notes?.trim() || null,
      created_by: user.id,
    })
    .select('*')
    .single();

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to save Meta expense.');
  }
  return { ...(data as MetaExpenseRecord), amount: Number((data as MetaExpenseRecord).amount) || 0 };
}

export async function updateMetaFolderExpense(
  id: string,
  input: {
    description: string;
    category: string;
    expense_date: string;
    amount: number;
    payment_method?: string;
    notes?: string;
  }
): Promise<MetaExpenseRecord> {
  if (!isUUID(id)) throw new Error('Invalid expense ID.');
  const desc = input.description.trim();
  if (!desc) throw new Error('Expense Description is required.');
  if (!input.expense_date) throw new Error('Expense Date is required.');
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    throw new Error('Expense Amount must be a valid non-negative number.');
  }

  const { data, error } = await supabase
    .from('mid_data_meta_expenses')
    .update({
      description: desc,
      category: (input.category || 'Ad Spend').trim(),
      expense_date: input.expense_date,
      amount: Number(input.amount.toFixed(2)),
      payment_method: input.payment_method?.trim() || null,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to update Meta expense.');
  }
  return { ...(data as MetaExpenseRecord), amount: Number((data as MetaExpenseRecord).amount) || 0 };
}

export async function deleteMetaFolderExpense(id: string): Promise<void> {
  if (!isUUID(id)) throw new Error('Invalid expense ID.');
  const { error } = await supabase
    .from('mid_data_meta_expenses')
    .delete()
    .eq('id', id);

  if (error) {
    throw formatMetaFolderDbError(error, 'Failed to delete Meta expense.');
  }
}
