import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';

export type MetaRecordStatus = 'Active' | 'Paused' | 'Pending' | 'Completed';

export interface MidDataMetaRecord {
  id: string;
  task_id?: string | null;
  project_id: string;
  title: string;
  ad_account_name: string;
  ad_account_id: string;
  monthly_budget: number;
  status: MetaRecordStatus;
  start_date?: string | null;
  notes: string;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertMetaRecordInput {
  task_id?: string;
  project_id: string;
  title: string;
  ad_account_name?: string;
  ad_account_id?: string;
  monthly_budget?: number;
  status?: MetaRecordStatus;
  start_date?: string | null;
  notes?: string;
}

export interface MetaRecordsFetchResult {
  records: MidDataMetaRecord[];
  tableMissing: boolean;
}

const META_SELECT_COLUMNS =
  'id, task_id, project_id, title, ad_account_name, ad_account_id, monthly_budget, status, start_date, notes, created_by, created_at, updated_at';

function isUUID(val?: string | null): boolean {
  return !!val && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);
}

export function isMissingMetaTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = (e.message || '').toLowerCase();
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    msg.includes('mid_data_meta_records') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}

export function normalizeMetaStatus(value?: unknown): MetaRecordStatus {
  if (value === 'Paused' || value === 'Pending' || value === 'Completed') {
    return value;
  }
  return 'Active';
}

function mapMetaRow(row: any): MidDataMetaRecord {
  return {
    id: String(row.id),
    task_id: row.task_id ?? null,
    project_id: String(row.project_id),
    title: String(row.title || ''),
    ad_account_name: String(row.ad_account_name || ''),
    ad_account_id: String(row.ad_account_id || ''),
    monthly_budget: Number(row.monthly_budget ?? 0) || 0,
    status: normalizeMetaStatus(row.status),
    start_date: row.start_date || null,
    notes: String(row.notes || ''),
    created_by: row.created_by ?? null,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

/**
 * Fetches Meta Ads management records for MID DATA -> Maintenance -> Meta.
 * Always filters by project_id when provided so records stay strictly company-isolated.
 */
export async function getMetaRecordsWithStatus(
  projectId?: string
): Promise<MetaRecordsFetchResult> {
  const user = await getSessionUser();
  if (!user) return { records: [], tableMissing: false };

  let query = supabase
    .from('mid_data_meta_records')
    .select(META_SELECT_COLUMNS)
    .order('created_at', { ascending: false });

  if (projectId && isUUID(projectId)) {
    query = query.eq('project_id', projectId);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingMetaTableError(error)) {
      return { records: [], tableMissing: true };
    }
    throw new Error(error.message || 'Failed to load Meta management records');
  }

  return {
    records: (data || []).map(mapMetaRow),
    tableMissing: false,
  };
}

/** Creates a Meta management record linked strictly to an existing project/company ID. */
export async function createMetaRecord(input: UpsertMetaRecordInput): Promise<MidDataMetaRecord> {
  const user = await getSessionUser();
  if (!user) throw new Error('You must be signed in to add Meta records.');

  if (!isUUID(input.project_id)) {
    throw new Error('A valid company/project ID is required.');
  }

  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error('Meta record title is required.');
  }

  const payload = {
    task_id: isUUID(input.task_id) ? input.task_id : null,
    project_id: input.project_id,
    title: cleanTitle,
    ad_account_name: (input.ad_account_name || '').trim(),
    ad_account_id: (input.ad_account_id || '').trim(),
    monthly_budget: Math.max(0, Number(input.monthly_budget ?? 0) || 0),
    status: normalizeMetaStatus(input.status),
    start_date: input.start_date?.trim() ? input.start_date.trim() : null,
    notes: (input.notes || '').trim(),
    created_by: user.id,
  };

  const { data, error } = await supabase
    .from('mid_data_meta_records')
    .insert(payload)
    .select(META_SELECT_COLUMNS)
    .single();

  if (error) {
    if (isMissingMetaTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 057_mid_data_meta_records.sql in Supabase first.'
      );
    }
    throw new Error(error.message || 'Failed to save Meta record');
  }

  return mapMetaRow(data);
}

/** Updates a Meta management record scoped strictly by both record ID and project_id. */
export async function updateMetaRecord(
  id: string,
  projectId: string,
  input: Omit<UpsertMetaRecordInput, 'project_id'>
): Promise<MidDataMetaRecord> {
  if (!isUUID(id) || !isUUID(projectId)) {
    throw new Error('Valid record and company IDs are required.');
  }

  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error('Meta record title is required.');
  }

  const { data, error } = await supabase
    .from('mid_data_meta_records')
    .update({
      title: cleanTitle,
      ad_account_name: (input.ad_account_name || '').trim(),
      ad_account_id: (input.ad_account_id || '').trim(),
      monthly_budget: Math.max(0, Number(input.monthly_budget ?? 0) || 0),
      status: normalizeMetaStatus(input.status),
      start_date: input.start_date?.trim() ? input.start_date.trim() : null,
      notes: (input.notes || '').trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('project_id', projectId)
    .select(META_SELECT_COLUMNS)
    .single();

  if (error) {
    if (isMissingMetaTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 057_mid_data_meta_records.sql in Supabase first.'
      );
    }
    throw new Error(error.message || 'Failed to update Meta record');
  }

  return mapMetaRow(data);
}

/** Deletes a Meta management record scoped strictly by both record ID and project_id. */
export async function deleteMetaRecord(id: string, projectId: string): Promise<void> {
  if (!isUUID(id) || !isUUID(projectId)) {
    throw new Error('Valid record and company IDs are required.');
  }

  const { error } = await supabase
    .from('mid_data_meta_records')
    .delete()
    .eq('id', id)
    .eq('project_id', projectId);

  if (error) {
    if (isMissingMetaTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 057_mid_data_meta_records.sql in Supabase first.'
      );
    }
    throw new Error(error.message || 'Failed to delete Meta record');
  }
}
