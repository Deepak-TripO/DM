import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';

export type MetaCampaignStatus = 'Draft' | 'Active' | 'Paused' | 'Completed';
export type MetaManagementStatus = 'Active' | 'Inactive';

export const META_CAMPAIGN_STATUSES: MetaCampaignStatus[] = [
  'Draft',
  'Active',
  'Paused',
  'Completed',
];

export const META_MANAGEMENT_STATUSES: MetaManagementStatus[] = ['Active', 'Inactive'];

export const META_CAMPAIGN_OBJECTIVES = [
  'Awareness',
  'Traffic',
  'Engagement',
  'Leads',
  'App Promotion',
  'Sales',
] as const;

export const META_CAMPAIGN_TYPES = [
  'Lead Generation',
  'Brand Awareness',
  'Traffic / Clicks',
  'Messages (WhatsApp / DM)',
  'Conversions / Sales',
  'Retargeting',
  'Video Views',
  'Engagement / Reach',
] as const;

export interface MidDataMetaAdRecord {
  id: string;
  task_id?: string | null;
  project_id: string;
  company_name: string;
  project_name: string;
  contact_person: string;
  contact_mobile: string;
  contact_email: string;
  meta_business_name: string;
  business_manager_id: string;
  meta_ad_account_name: string;
  meta_ad_account_id: string;
  facebook_page_name: string;
  facebook_page_url: string;
  instagram_account_name: string;
  instagram_profile_url: string;
  campaign_name: string;
  campaign_objective: string;
  campaign_type: string;
  target_audience: string;
  target_location: string;
  daily_budget: number;
  monthly_budget: number;
  campaign_start_date?: string | null;
  campaign_end_date?: string | null;
  campaign_status: MetaCampaignStatus;
  assigned_person: string;
  service_start_date?: string | null;
  service_end_date?: string | null;
  management_status: MetaManagementStatus;
  notes: string;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertMetaAdInput {
  task_id?: string;
  project_id: string;
  company_name: string;
  project_name?: string;
  contact_person?: string;
  contact_mobile?: string;
  contact_email?: string;
  meta_business_name?: string;
  business_manager_id?: string;
  meta_ad_account_name?: string;
  meta_ad_account_id?: string;
  facebook_page_name?: string;
  facebook_page_url?: string;
  instagram_account_name?: string;
  instagram_profile_url?: string;
  campaign_name: string;
  campaign_objective?: string;
  campaign_type?: string;
  target_audience?: string;
  target_location?: string;
  daily_budget?: number;
  monthly_budget?: number;
  campaign_start_date?: string | null;
  campaign_end_date?: string | null;
  campaign_status?: MetaCampaignStatus;
  assigned_person?: string;
  service_start_date?: string | null;
  service_end_date?: string | null;
  management_status?: MetaManagementStatus;
  notes?: string;
}

export interface MetaAdsFetchResult {
  records: MidDataMetaAdRecord[];
  tableMissing: boolean;
}

const META_ADS_SELECT_COLUMNS = [
  'id',
  'task_id',
  'project_id',
  'company_name',
  'project_name',
  'contact_person',
  'contact_mobile',
  'contact_email',
  'meta_business_name',
  'business_manager_id',
  'meta_ad_account_name',
  'meta_ad_account_id',
  'facebook_page_name',
  'facebook_page_url',
  'instagram_account_name',
  'instagram_profile_url',
  'campaign_name',
  'campaign_objective',
  'campaign_type',
  'target_audience',
  'target_location',
  'daily_budget',
  'monthly_budget',
  'campaign_start_date',
  'campaign_end_date',
  'campaign_status',
  'assigned_person',
  'service_start_date',
  'service_end_date',
  'management_status',
  'notes',
  'created_by',
  'created_at',
  'updated_at',
].join(', ');

function isUUID(val?: string | null): boolean {
  return (
    !!val &&
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val)
  );
}

export function isMissingMetaAdsTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = (e.message || '').toLowerCase();
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    (msg.includes('mid_data_meta_ads') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function normalizeCampaignStatus(value?: unknown): MetaCampaignStatus {
  if (value === 'Active' || value === 'Paused' || value === 'Completed' || value === 'Draft') {
    return value;
  }
  return 'Draft';
}

export function normalizeManagementStatus(value?: unknown): MetaManagementStatus {
  return value === 'Inactive' ? 'Inactive' : 'Active';
}

export function normalizeDuplicateKeyPart(val?: string | null): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isValidOptionalEmail(email?: string): boolean {
  const trimmed = (email || '').trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isValidOptionalMobile(mobile?: string): boolean {
  const trimmed = (mobile || '').trim();
  if (!trimmed) return true;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function isValidOptionalUrl(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (/\s/.test(trimmed)) return false;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    return Boolean(parsed.hostname && parsed.hostname.includes('.'));
  } catch {
    return false;
  }
}

export function normalizeExternalUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export interface MetaAdValidationErrors {
  project_id?: string;
  campaign_name?: string;
  contact_email?: string;
  contact_mobile?: string;
  facebook_page_url?: string;
  instagram_profile_url?: string;
  daily_budget?: string;
  monthly_budget?: string;
  campaign_end_date?: string;
  service_end_date?: string;
}

export function validateMetaAdInput(input: UpsertMetaAdInput): MetaAdValidationErrors {
  const errors: MetaAdValidationErrors = {};

  if (!isUUID(input.project_id) || !input.company_name.trim()) {
    errors.project_id = 'Please select an existing Company / Project.';
  }
  if (!input.campaign_name.trim()) {
    errors.campaign_name = 'Campaign Name is required.';
  }
  if (!isValidOptionalEmail(input.contact_email)) {
    errors.contact_email = 'Please enter a valid Contact Email.';
  }
  if (!isValidOptionalMobile(input.contact_mobile)) {
    errors.contact_mobile = 'Mobile number must contain 10–15 digits.';
  }
  if (!isValidOptionalUrl(input.facebook_page_url)) {
    errors.facebook_page_url = 'Please enter a valid Facebook Page URL.';
  }
  if (!isValidOptionalUrl(input.instagram_profile_url)) {
    errors.instagram_profile_url = 'Please enter a valid Instagram Profile URL.';
  }

  const daily = Number(input.daily_budget ?? 0);
  if (isNaN(daily) || daily < 0) {
    errors.daily_budget = 'Daily Budget cannot be negative.';
  }
  const monthly = Number(input.monthly_budget ?? 0);
  if (isNaN(monthly) || monthly < 0) {
    errors.monthly_budget = 'Monthly Budget cannot be negative.';
  }

  if (
    input.campaign_start_date &&
    input.campaign_end_date &&
    input.campaign_end_date < input.campaign_start_date
  ) {
    errors.campaign_end_date = 'Campaign End Date cannot be before Start Date.';
  }

  if (
    input.service_start_date &&
    input.service_end_date &&
    input.service_end_date < input.service_start_date
  ) {
    errors.service_end_date = 'Service End Date cannot be before Service Start Date.';
  }

  return errors;
}

/**
 * Checks whether another Meta Ads record already exists for the same company/project ID
 * with both matching normalized Campaign Name and Ad Account ID.
 */
export function findDuplicateMetaAdRecord(
  records: MidDataMetaAdRecord[],
  projectId: string,
  campaignName: string,
  adAccountId: string,
  excludeRecordId?: string
): MidDataMetaAdRecord | undefined {
  const targetCampaign = normalizeDuplicateKeyPart(campaignName);
  const targetAccount = normalizeDuplicateKeyPart(adAccountId);
  if (!projectId || !targetCampaign) return undefined;

  return records.find(
    (rec) =>
      rec.id !== excludeRecordId &&
      rec.project_id === projectId &&
      normalizeDuplicateKeyPart(rec.campaign_name) === targetCampaign &&
      normalizeDuplicateKeyPart(rec.meta_ad_account_id) === targetAccount
  );
}

function mapMetaAdRow(row: any): MidDataMetaAdRecord {
  return {
    id: String(row.id),
    task_id: row.task_id ?? null,
    project_id: String(row.project_id),
    company_name: String(row.company_name || ''),
    project_name: String(row.project_name || ''),
    contact_person: String(row.contact_person || ''),
    contact_mobile: String(row.contact_mobile || ''),
    contact_email: String(row.contact_email || ''),
    meta_business_name: String(row.meta_business_name || ''),
    business_manager_id: String(row.business_manager_id || ''),
    meta_ad_account_name: String(row.meta_ad_account_name || ''),
    meta_ad_account_id: String(row.meta_ad_account_id || ''),
    facebook_page_name: String(row.facebook_page_name || ''),
    facebook_page_url: String(row.facebook_page_url || ''),
    instagram_account_name: String(row.instagram_account_name || ''),
    instagram_profile_url: String(row.instagram_profile_url || ''),
    campaign_name: String(row.campaign_name || ''),
    campaign_objective: String(row.campaign_objective || ''),
    campaign_type: String(row.campaign_type || ''),
    target_audience: String(row.target_audience || ''),
    target_location: String(row.target_location || ''),
    daily_budget: Number(row.daily_budget ?? 0) || 0,
    monthly_budget: Number(row.monthly_budget ?? 0) || 0,
    campaign_start_date: row.campaign_start_date || null,
    campaign_end_date: row.campaign_end_date || null,
    campaign_status: normalizeCampaignStatus(row.campaign_status),
    assigned_person: String(row.assigned_person || ''),
    service_start_date: row.service_start_date || null,
    service_end_date: row.service_end_date || null,
    management_status: normalizeManagementStatus(row.management_status),
    notes: String(row.notes || ''),
    created_by: row.created_by ?? null,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function sanitizeDbPayload(input: UpsertMetaAdInput) {
  return {
    project_id: input.project_id,
    company_name: input.company_name.trim(),
    project_name: (input.project_name || '').trim(),
    contact_person: (input.contact_person || '').trim(),
    contact_mobile: (input.contact_mobile || '').trim(),
    contact_email: (input.contact_email || '').trim(),
    meta_business_name: (input.meta_business_name || '').trim(),
    business_manager_id: (input.business_manager_id || '').trim(),
    meta_ad_account_name: (input.meta_ad_account_name || '').trim(),
    meta_ad_account_id: (input.meta_ad_account_id || '').trim(),
    facebook_page_name: (input.facebook_page_name || '').trim(),
    facebook_page_url: (input.facebook_page_url || '').trim(),
    instagram_account_name: (input.instagram_account_name || '').trim(),
    instagram_profile_url: (input.instagram_profile_url || '').trim(),
    campaign_name: input.campaign_name.trim().replace(/\s+/g, ' '),
    campaign_objective: (input.campaign_objective || '').trim(),
    campaign_type: (input.campaign_type || '').trim(),
    target_audience: (input.target_audience || '').trim(),
    target_location: (input.target_location || '').trim(),
    daily_budget: Math.max(0, Number(input.daily_budget ?? 0) || 0),
    monthly_budget: Math.max(0, Number(input.monthly_budget ?? 0) || 0),
    campaign_start_date: input.campaign_start_date?.trim() ? input.campaign_start_date.trim() : null,
    campaign_end_date: input.campaign_end_date?.trim() ? input.campaign_end_date.trim() : null,
    campaign_status: normalizeCampaignStatus(input.campaign_status),
    assigned_person: (input.assigned_person || '').trim(),
    service_start_date: input.service_start_date?.trim() ? input.service_start_date.trim() : null,
    service_end_date: input.service_end_date?.trim() ? input.service_end_date.trim() : null,
    management_status: normalizeManagementStatus(input.management_status),
    notes: (input.notes || '').trim(),
  };
}

/** Fetches Meta Ads management records from Supabase ordered latest-first. */
export async function getMetaAdsRecords(projectIdFilter?: string): Promise<MetaAdsFetchResult> {
  const user = await getSessionUser();
  if (!user) return { records: [], tableMissing: false };

  let query = supabase
    .from('mid_data_meta_ads')
    .select(META_ADS_SELECT_COLUMNS)
    .order('created_at', { ascending: false });

  if (projectIdFilter && isUUID(projectIdFilter)) {
    query = query.eq('project_id', projectIdFilter);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingMetaAdsTableError(error)) {
      return { records: [], tableMissing: true };
    }
    throw new Error(error.message || 'Failed to load Meta Ads records.');
  }

  return {
    records: (data || []).map(mapMetaAdRow),
    tableMissing: false,
  };
}

/** Checks duplicate on DB before insert/update so campaign name + ad account ID remain unique per company/project. */
async function ensureNoDuplicateOnServer(
  projectId: string,
  campaignName: string,
  adAccountId: string,
  excludeId?: string
): Promise<void> {
  const { data, error } = await supabase
    .from('mid_data_meta_ads')
    .select('id, project_id, campaign_name, meta_ad_account_id')
    .eq('project_id', projectId);

  if (error) {
    if (isMissingMetaAdsTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 058_mid_data_meta_ads.sql in Supabase first.'
      );
    }
    throw new Error(error.message || 'Failed to validate duplicate Meta Ads campaigns.');
  }

  const targetCamp = normalizeDuplicateKeyPart(campaignName);
  const targetAcct = normalizeDuplicateKeyPart(adAccountId);
  const dup = (data || []).find(
    (row: any) =>
      row.id !== excludeId &&
      normalizeDuplicateKeyPart(row.campaign_name) === targetCamp &&
      normalizeDuplicateKeyPart(row.meta_ad_account_id) === targetAcct
  );

  if (dup) {
    throw new Error(
      'Duplicate campaign: This company already has a Meta Ads record with the same Campaign Name and Ad Account ID.'
    );
  }
}

export async function createMetaAdRecord(input: UpsertMetaAdInput): Promise<MidDataMetaAdRecord> {
  const user = await getSessionUser();
  if (!user) throw new Error('You must be signed in to add Meta Ads records.');

  const errors = validateMetaAdInput(input);
  const firstError = Object.values(errors)[0];
  if (firstError) throw new Error(firstError);

  const sanitized = sanitizeDbPayload(input);
  await ensureNoDuplicateOnServer(
    sanitized.project_id,
    sanitized.campaign_name,
    sanitized.meta_ad_account_id
  );

  const { data, error } = await supabase
    .from('mid_data_meta_ads')
    .insert({
      ...sanitized,
      task_id: isUUID(input.task_id) ? input.task_id : null,
      created_by: user.id,
    })
    .select(META_ADS_SELECT_COLUMNS)
    .single();

  if (error) {
    if (isMissingMetaAdsTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 058_mid_data_meta_ads.sql in Supabase first.'
      );
    }
    if (error.code === '23505') {
      throw new Error(
        'Duplicate campaign: This company already has a Meta Ads record with the same Campaign Name and Ad Account ID.'
      );
    }
    if (error.code === '42501') {
      throw new Error('Only MID DATA administrators can add Meta Ads records.');
    }
    throw new Error(error.message || 'Failed to save Meta Ads record.');
  }

  return mapMetaAdRow(data);
}

export async function updateMetaAdRecord(
  id: string,
  input: UpsertMetaAdInput
): Promise<MidDataMetaAdRecord> {
  if (!isUUID(id)) throw new Error('Invalid Meta Ads record ID.');

  const errors = validateMetaAdInput(input);
  const firstError = Object.values(errors)[0];
  if (firstError) throw new Error(firstError);

  const sanitized = sanitizeDbPayload(input);
  await ensureNoDuplicateOnServer(
    sanitized.project_id,
    sanitized.campaign_name,
    sanitized.meta_ad_account_id,
    id
  );

  const { data, error } = await supabase
    .from('mid_data_meta_ads')
    .update({
      ...sanitized,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select(META_ADS_SELECT_COLUMNS)
    .single();

  if (error) {
    if (isMissingMetaAdsTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 058_mid_data_meta_ads.sql in Supabase first.'
      );
    }
    if (error.code === '23505') {
      throw new Error(
        'Duplicate campaign: This company already has a Meta Ads record with the same Campaign Name and Ad Account ID.'
      );
    }
    if (error.code === '42501') {
      throw new Error('Only MID DATA administrators can update Meta Ads records.');
    }
    throw new Error(error.message || 'Failed to update Meta Ads record.');
  }

  return mapMetaAdRow(data);
}

export async function deleteMetaAdRecord(id: string): Promise<void> {
  if (!isUUID(id)) throw new Error('Invalid Meta Ads record ID.');

  const { error } = await supabase
    .from('mid_data_meta_ads')
    .delete()
    .eq('id', id);

  if (error) {
    if (isMissingMetaAdsTableError(error)) {
      throw new Error(
        'Database setup required: Run migration 058_mid_data_meta_ads.sql in Supabase first.'
      );
    }
    if (error.code === '42501') {
      throw new Error('Only MID DATA administrators can delete Meta Ads records.');
    }
    throw new Error(error.message || 'Failed to delete Meta Ads record.');
  }
}
