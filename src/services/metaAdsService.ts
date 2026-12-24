import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';
import {
  addCommercialProjectLeadEntry,
  buildCommercialLeadDuplicateKey,
  decodeCommercialProjectLeadRow,
  isCommercialProjectLeadRow,
  isProjectLeadTaskName,
  normalizeCommercialMobile,
  normalizeCommercialText,
  type CommercialProjectLeadEntry,
  type ProjectLeadEntry,
} from '@/services/projectLeadService';
import type { TripoLeadEntry } from '@/services/tripoleadService';

export type MetaAdsCompanyType = 'TripO' | 'MID Technology';

export const META_ADS_COMPANIES: readonly MetaAdsCompanyType[] = [
  'TripO',
  'MID Technology',
] as const;

export const META_CAMPAIGN_OBJECTIVES = [
  'Awareness',
  'Traffic',
  'Engagement',
  'Leads',
  'App Promotion',
  'Sales',
] as const;

export type MetaCampaignObjective = (typeof META_CAMPAIGN_OBJECTIVES)[number];

export const META_CAMPAIGN_STATUSES = [
  'Draft',
  'Active',
  'Paused',
  'Completed',
] as const;

export type MetaCampaignStatus = (typeof META_CAMPAIGN_STATUSES)[number];

export const META_ADS_MEDIA_BUCKET = 'meta-ads-media';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);
const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const ALLOWED_VIDEO_EXTS = new Set(['mp4', 'webm', 'mov']);

export interface MetaCampaignRecord {
  id: string;
  task_id: string | null;
  company_type: MetaAdsCompanyType;
  campaign_name: string;
  campaign_objective: MetaCampaignObjective;
  per_day_amount: number;
  media_url: string | null;
  media_type: 'image' | 'video' | null;
  media_name: string | null;
  campaign_status: MetaCampaignStatus;
  is_active?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaCampaignWithStats extends MetaCampaignRecord {
  spentAmount: number;
  totalReach: number;
  totalLeads: number;
  signedMediaUrl: string | null;
}

export interface MetaCampaignPerformanceRecord {
  id: string;
  campaign_id: string;
  performance_date: string;
  amount_spent: number;
  reach: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaCampaignLeadLinkRecord {
  id: string;
  campaign_id: string;
  company_type: MetaAdsCompanyType;
  lead_record_id: string;
  lead_task_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface MetaCompanySummary {
  company: MetaAdsCompanyType;
  spentAmount: number;
  totalReach: number;
  totalLeads: number;
  campaignCount: number;
}

export interface MetaCampaignLeadItem {
  linkId: string;
  campaignId: string;
  companyType: MetaAdsCompanyType;
  leadRecordId: string;
  leadTaskId: string | null;
  leadCreatedAt: string;
  companyName: string;
  mobileNumber: string;
  service: string;
  location: string;
  state?: string | null;
  district?: string | null;
  area?: string | null;
  status?: string | null;
  campaignName: string;
  campaignObjective: MetaCampaignObjective;
  campaignStatus: MetaCampaignStatus;
  campaignPerDayAmount: number;
  campaignCreatedAt: string;
  campaignSpentAmount: number;
  campaignTotalReach: number;
  campaignTotalLeads: number;
  campaignMediaType: 'image' | 'video' | null;
  campaignSignedMediaUrl: string | null;
}

export interface MetaAdsWorkspaceData {
  campaigns: MetaCampaignWithStats[];
  tripoSummary: MetaCompanySummary;
  midSummary: MetaCompanySummary;
  performanceByCampaign: Record<string, MetaCampaignPerformanceRecord[]>;
  leadsByCampaign: Record<string, MetaCampaignLeadItem[]>;
}

/** Identifies whether a task folder belongs to the independent Meta Ads task. */
export function isMetaAdsTaskName(name?: string | null): boolean {
  if (!name) return false;
  const compact = name.trim().toLowerCase().replace(/\s+/g, '');
  return compact === 'metaads';
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).trim().toLowerCase() : '';
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'media';
}

/** Validates image/video type and size before uploading to Supabase Storage. */
export function validateCampaignMediaFile(file: File): 'image' | 'video' {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(file.name || '');

  const isImage = ALLOWED_IMAGE_MIME_TYPES.has(mime) || ALLOWED_IMAGE_EXTS.has(ext);
  const isVideo = ALLOWED_VIDEO_MIME_TYPES.has(mime) || ALLOWED_VIDEO_EXTS.has(ext);

  if (!isImage && !isVideo) {
    throw new Error(
      'Unsupported media file. Upload JPG, PNG, WEBP, GIF images or MP4, WEBM, MOV videos.'
    );
  }
  if (file.size <= 0) {
    throw new Error('Selected media file is empty.');
  }
  if (isImage && file.size > MAX_IMAGE_BYTES) {
    throw new Error('Campaign image size must not exceed 10 MB.');
  }
  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    throw new Error('Campaign video size must not exceed 50 MB.');
  }
  return isVideo ? 'video' : 'image';
}

function formatSupabaseError(error: { message?: string; code?: string } | null, fallback: string): Error {
  if (!error) return new Error(fallback);
  const msg = error.message || fallback;
  if (
    error.code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  ) {
    return new Error(
      'Meta Ads database tables are not created yet. Run migration 059_meta_ads_task_and_links.sql in Supabase SQL Editor.'
    );
  }
  if (error.code === '42501' || msg.toLowerCase().includes('row-level security')) {
    return new Error('Access Denied: You do not have permission for this Meta Ads action.');
  }
  return new Error(msg);
}

async function resolveSignedMediaMap(paths: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const uniquePaths = Array.from(
    new Set(paths.filter((p) => p && !p.startsWith('http://') && !p.startsWith('https://') && !p.startsWith('data:')))
  );

  for (const raw of paths) {
    if (raw && (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:'))) {
      map.set(raw, raw);
    }
  }

  if (uniquePaths.length === 0) return map;

  try {
    const { data, error } = await supabase.storage
      .from(META_ADS_MEDIA_BUCKET)
      .createSignedUrls(uniquePaths, 3600);

    if (!error && Array.isArray(data)) {
      for (const item of data) {
        if (item.path && item.signedUrl) {
          map.set(item.path, item.signedUrl);
        }
      }
    }
  } catch {
    // Graceful fallback when storage bucket URL signing fails
  }

  return map;
}

export async function uploadCampaignMedia(
  taskId: string,
  campaignId: string,
  file: File
): Promise<{ mediaUrl: string; mediaType: 'image' | 'video'; mediaName: string }> {
  const mediaType = validateCampaignMediaFile(file);
  const safeName = sanitizeFileName(file.name);
  const storagePath = `campaigns/${taskId}/${campaignId}/${Date.now()}_${safeName}`;

  const { error } = await supabase.storage
    .from(META_ADS_MEDIA_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });

  if (error) {
    throw new Error(error.message || 'Failed to upload campaign media to Supabase Storage.');
  }

  return {
    mediaUrl: storagePath,
    mediaType,
    mediaName: file.name,
  };
}

export async function removeCampaignMedia(mediaUrl?: string | null): Promise<void> {
  if (
    !mediaUrl ||
    mediaUrl.startsWith('http://') ||
    mediaUrl.startsWith('https://') ||
    mediaUrl.startsWith('data:')
  ) {
    return;
  }
  try {
    await supabase.storage.from(META_ADS_MEDIA_BUCKET).remove([mediaUrl]);
  } catch {
    // Non-blocking storage cleanup
  }
}

export async function findRootTaskFolderByType(
  kind: 'tripo' | 'projectlead' | 'metaads'
): Promise<{ id: string; name: string } | null> {
  const { data, error } = await supabase
    .from('folders')
    .select('id, name')
    .is('parent_id', null)
    .is('deleted_at', null);

  if (error || !data) return null;

  const folders = data as Array<{ id: string; name: string }>;
  if (kind === 'metaads') {
    return folders.find((f) => isMetaAdsTaskName(f.name)) || null;
  }
  if (kind === 'projectlead') {
    return folders.find((f) => isProjectLeadTaskName(f.name)) || null;
  }
  return (
    folders.find((f) => {
      const compact = (f.name || '').trim().toLowerCase().replace(/\s+/g, '');
      return compact.includes('tripolead') || (f.name || '').trim().toLowerCase().includes('tripo');
    }) || null
  );
}

/** Loads complete Meta Ads dashboard summaries, campaigns, performance history, and linked active leads. */
export async function getMetaAdsWorkspaceData(_taskId: string): Promise<MetaAdsWorkspaceData> {
  const [campaignsRes, perfRes, linksRes] = await Promise.all([
    supabase.from('meta_campaigns').select('*').order('created_at', { ascending: false }),
    supabase
      .from('meta_campaign_performance')
      .select('*')
      .order('performance_date', { ascending: false }),
    supabase.from('meta_campaign_leads').select('*').order('created_at', { ascending: false }),
  ]);

  if (campaignsRes.error) {
    throw formatSupabaseError(campaignsRes.error, 'Failed to load Meta Ads campaigns.');
  }
  if (perfRes.error) {
    throw formatSupabaseError(perfRes.error, 'Failed to load Meta Ads performance entries.');
  }
  if (linksRes.error) {
    throw formatSupabaseError(linksRes.error, 'Failed to load Meta Ads lead associations.');
  }

  const rawCampaigns = (campaignsRes.data || []) as MetaCampaignRecord[];
  const rawPerfs = (perfRes.data || []) as MetaCampaignPerformanceRecord[];
  const rawLinks = (linksRes.data || []) as MetaCampaignLeadLinkRecord[];

  const tripoLeadIds = Array.from(
    new Set(rawLinks.filter((l) => l.company_type === 'TripO').map((l) => l.lead_record_id))
  );
  const midLeadIds = Array.from(
    new Set(rawLinks.filter((l) => l.company_type === 'MID Technology').map((l) => l.lead_record_id))
  );

  const [tripoRowsRes, projectRowsRes, signedUrlMap] = await Promise.all([
    tripoLeadIds.length > 0
      ? supabase
          .from('tripolead_entries')
          .select('*')
          .in('id', tripoLeadIds)
          .is('deleted_at', null)
      : Promise.resolve({ data: [] as TripoLeadEntry[], error: null }),
    midLeadIds.length > 0
      ? supabase
          .from('project_lead_entries')
          .select('*')
          .in('id', midLeadIds)
          .is('deleted_at', null)
      : Promise.resolve({ data: [] as ProjectLeadEntry[], error: null }),
    resolveSignedMediaMap(rawCampaigns.map((c) => c.media_url || '').filter(Boolean)),
  ]);

  const tripoMap = new Map<string, TripoLeadEntry>();
  for (const row of (tripoRowsRes.data || []) as TripoLeadEntry[]) {
    if (!row.deleted_at) tripoMap.set(row.id, row);
  }

  const midMap = new Map<string, CommercialProjectLeadEntry>();
  for (const row of (projectRowsRes.data || []) as ProjectLeadEntry[]) {
    if (!row.deleted_at && isCommercialProjectLeadRow(row)) {
      midMap.set(row.id, decodeCommercialProjectLeadRow(row));
    }
  }

  const performanceByCampaign: Record<string, MetaCampaignPerformanceRecord[]> = {};
  for (const perf of rawPerfs) {
    const normalized: MetaCampaignPerformanceRecord = {
      ...perf,
      amount_spent: Number(perf.amount_spent || 0),
      reach: Number(perf.reach || 0),
    };
    if (!performanceByCampaign[perf.campaign_id]) {
      performanceByCampaign[perf.campaign_id] = [];
    }
    performanceByCampaign[perf.campaign_id].push(normalized);
  }

  const campaignBaseMap = new Map<string, MetaCampaignWithStats>();
  for (const c of rawCampaigns) {
    const perfs = performanceByCampaign[c.id] || [];
    const spentAmount = perfs.reduce((sum, p) => sum + Number(p.amount_spent || 0), 0);
    const totalReach = perfs.reduce((sum, p) => sum + Number(p.reach || 0), 0);
    campaignBaseMap.set(c.id, {
      ...c,
      per_day_amount: Number(c.per_day_amount || 0),
      is_active: c.is_active !== false,
      spentAmount,
      totalReach,
      totalLeads: 0,
      signedMediaUrl: c.media_url ? signedUrlMap.get(c.media_url) || null : null,
    });
  }

  const leadsByCampaign: Record<string, MetaCampaignLeadItem[]> = {};
  for (const link of rawLinks) {
    const campaign = campaignBaseMap.get(link.campaign_id);
    if (!campaign) continue;

    if (link.company_type === 'TripO') {
      const lead = tripoMap.get(link.lead_record_id);
      if (!lead) continue;
      campaign.totalLeads += 1;

      const locParts = [lead.area, lead.district, lead.state].filter(
        (v) => v && v.trim()
      );
      if (!leadsByCampaign[link.campaign_id]) leadsByCampaign[link.campaign_id] = [];
      leadsByCampaign[link.campaign_id].push({
        linkId: link.id,
        campaignId: link.campaign_id,
        companyType: 'TripO',
        leadRecordId: lead.id,
        leadTaskId: link.lead_task_id || lead.task_id,
        leadCreatedAt: link.created_at || lead.created_at,
        companyName: lead.hotel_name,
        mobileNumber: lead.mobile_number || '',
        service: lead.professional || '',
        location: locParts.join(', '),
        state: lead.state ?? null,
        district: lead.district ?? null,
        area: lead.area ?? null,
        status: lead.status ?? null,
        campaignName: campaign.campaign_name,
        campaignObjective: campaign.campaign_objective,
        campaignStatus: campaign.campaign_status,
        campaignPerDayAmount: campaign.per_day_amount,
        campaignCreatedAt: campaign.created_at,
        campaignSpentAmount: campaign.spentAmount,
        campaignTotalReach: campaign.totalReach,
        campaignTotalLeads: 0,
        campaignMediaType: campaign.media_type,
        campaignSignedMediaUrl: campaign.signedMediaUrl,
      });
    } else {
      const lead = midMap.get(link.lead_record_id);
      if (!lead) continue;
      campaign.totalLeads += 1;

      if (!leadsByCampaign[link.campaign_id]) leadsByCampaign[link.campaign_id] = [];
      leadsByCampaign[link.campaign_id].push({
        linkId: link.id,
        campaignId: link.campaign_id,
        companyType: 'MID Technology',
        leadRecordId: lead.id,
        leadTaskId: link.lead_task_id || lead.task_id,
        leadCreatedAt: link.created_at || lead.created_at,
        companyName: lead.company_name,
        mobileNumber: lead.mobile_number,
        service: lead.service,
        location: lead.address || lead.district,
        district: lead.district,
        status: lead.status ?? null,
        campaignName: campaign.campaign_name,
        campaignObjective: campaign.campaign_objective,
        campaignStatus: campaign.campaign_status,
        campaignPerDayAmount: campaign.per_day_amount,
        campaignCreatedAt: campaign.created_at,
        campaignSpentAmount: campaign.spentAmount,
        campaignTotalReach: campaign.totalReach,
        campaignTotalLeads: 0,
        campaignMediaType: campaign.media_type,
        campaignSignedMediaUrl: campaign.signedMediaUrl,
      });
    }
  }

  // Sync updated lead totals back onto lead items & compute company summaries
  const campaigns = Array.from(campaignBaseMap.values());
  for (const c of campaigns) {
    const list = leadsByCampaign[c.id];
    if (list) {
      for (const item of list) {
        item.campaignTotalLeads = c.totalLeads;
      }
    }
  }

  const summarizeCompany = (company: MetaAdsCompanyType): MetaCompanySummary => {
    const companyCampaigns = campaigns.filter((c) => c.company_type === company);
    return {
      company,
      campaignCount: companyCampaigns.length,
      spentAmount: companyCampaigns.reduce((s, c) => s + c.spentAmount, 0),
      totalReach: companyCampaigns.reduce((s, c) => s + c.totalReach, 0),
      totalLeads: companyCampaigns.reduce((s, c) => s + c.totalLeads, 0),
    };
  };

  return {
    campaigns,
    tripoSummary: summarizeCompany('TripO'),
    midSummary: summarizeCompany('MID Technology'),
    performanceByCampaign,
    leadsByCampaign,
  };
}

export async function createMetaCampaign(
  taskId: string,
  input: {
    company_type: MetaAdsCompanyType;
    campaign_name: string;
    campaign_objective: MetaCampaignObjective;
    per_day_amount: number;
    campaign_status?: MetaCampaignStatus;
    mediaFile?: File | null;
  }
): Promise<MetaCampaignRecord> {
  const user = await getSessionUser();
  const campaignId = crypto.randomUUID();

  let mediaUrl: string | null = null;
  let mediaType: 'image' | 'video' | null = null;
  let mediaName: string | null = null;

  if (input.mediaFile) {
    const uploaded = await uploadCampaignMedia(taskId, campaignId, input.mediaFile);
    mediaUrl = uploaded.mediaUrl;
    mediaType = uploaded.mediaType;
    mediaName = uploaded.mediaName;
  }

  const { data, error } = await supabase
    .from('meta_campaigns')
    .insert({
      id: campaignId,
      task_id: taskId,
      company_type: input.company_type,
      campaign_name: input.campaign_name.trim(),
      campaign_objective: input.campaign_objective,
      per_day_amount: Number(input.per_day_amount || 0),
      media_url: mediaUrl,
      media_type: mediaType,
      media_name: mediaName,
      campaign_status: input.campaign_status || 'Active',
      created_by: user?.id || null,
    })
    .select('*')
    .single();

  if (error) {
    if (mediaUrl) await removeCampaignMedia(mediaUrl);
    throw formatSupabaseError(error, 'Failed to create Meta Ads campaign.');
  }

  return data as MetaCampaignRecord;
}

export async function updateMetaCampaign(
  taskId: string,
  campaignId: string,
  updates: {
    company_type: MetaAdsCompanyType;
    campaign_name: string;
    campaign_objective: MetaCampaignObjective;
    per_day_amount: number;
    campaign_status: MetaCampaignStatus;
    mediaFile?: File | null;
    clearMedia?: boolean;
    previousMediaUrl?: string | null;
  }
): Promise<MetaCampaignRecord> {
  const payload: Record<string, unknown> = {
    company_type: updates.company_type,
    campaign_name: updates.campaign_name.trim(),
    campaign_objective: updates.campaign_objective,
    per_day_amount: Number(updates.per_day_amount || 0),
    campaign_status: updates.campaign_status,
    updated_at: new Date().toISOString(),
  };

  let uploadedMediaPath: string | null = null;
  if (updates.mediaFile) {
    const uploaded = await uploadCampaignMedia(taskId, campaignId, updates.mediaFile);
    uploadedMediaPath = uploaded.mediaUrl;
    payload.media_url = uploaded.mediaUrl;
    payload.media_type = uploaded.mediaType;
    payload.media_name = uploaded.mediaName;
  } else if (updates.clearMedia) {
    payload.media_url = null;
    payload.media_type = null;
    payload.media_name = null;
  }

  const { data, error } = await supabase
    .from('meta_campaigns')
    .update(payload)
    .eq('id', campaignId)
    .select('*')
    .single();

  if (error) {
    if (uploadedMediaPath) await removeCampaignMedia(uploadedMediaPath);
    throw formatSupabaseError(error, 'Failed to update Meta Ads campaign.');
  }

  if ((updates.mediaFile || updates.clearMedia) && updates.previousMediaUrl) {
    await removeCampaignMedia(updates.previousMediaUrl);
  }

  return data as MetaCampaignRecord;
}

export async function toggleMetaCampaignActive(
  campaignId: string,
  isActive: boolean
): Promise<MetaCampaignRecord> {
  const { data, error } = await supabase
    .from('meta_campaigns')
    .update({
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', campaignId)
    .select('*')
    .single();

  if (error) {
    if (error.code === '42703' || (error.message || '').includes('is_active')) {
      throw new Error(
        'The Active/Inactive toggle column is missing. Run migration 060_meta_ads_active_toggle_and_vishal_access.sql in Supabase SQL Editor.'
      );
    }
    throw formatSupabaseError(error, 'Failed to update campaign Active/Inactive status.');
  }

  return data as MetaCampaignRecord;
}

export async function deleteMetaCampaign(
  campaignId: string,
  mediaUrl?: string | null
): Promise<void> {
  // Deletes campaign, performance entries, and meta_campaign_leads links via ON DELETE CASCADE.
  // Underlying records in tripolead_entries and project_lead_entries are preserved.
  const { error } = await supabase.from('meta_campaigns').delete().eq('id', campaignId);
  if (error) {
    throw formatSupabaseError(error, 'Failed to delete Meta Ads campaign.');
  }
  if (mediaUrl) {
    await removeCampaignMedia(mediaUrl);
  }
}

export async function addMetaCampaignPerformance(
  campaignId: string,
  entry: {
    performance_date: string;
    amount_spent: number;
    reach: number;
    notes?: string;
  }
): Promise<MetaCampaignPerformanceRecord> {
  const user = await getSessionUser();
  const dateStr = entry.performance_date.trim();
  if (!dateStr) {
    throw new Error('Performance Date is required.');
  }

  const { data: existing, error: checkErr } = await supabase
    .from('meta_campaign_performance')
    .select('id')
    .eq('campaign_id', campaignId)
    .eq('performance_date', dateStr)
    .maybeSingle();

  if (checkErr) {
    throw formatSupabaseError(checkErr, 'Failed to validate performance date.');
  }
  if (existing) {
    throw new Error(
      `A performance entry for ${dateStr} already exists for this campaign. Edit the existing entry instead.`
    );
  }

  const { data, error } = await supabase
    .from('meta_campaign_performance')
    .insert({
      campaign_id: campaignId,
      performance_date: dateStr,
      amount_spent: Number(entry.amount_spent || 0),
      reach: Math.round(Number(entry.reach || 0)),
      notes: entry.notes?.trim() ? entry.notes.trim() : null,
      created_by: user?.id || null,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        `A performance entry for ${dateStr} already exists for this campaign. Edit the existing entry instead.`
      );
    }
    throw formatSupabaseError(error, 'Failed to save campaign performance entry.');
  }

  return data as MetaCampaignPerformanceRecord;
}

export async function updateMetaCampaignPerformance(
  performanceId: string,
  campaignId: string,
  entry: {
    performance_date: string;
    amount_spent: number;
    reach: number;
    notes?: string;
  }
): Promise<MetaCampaignPerformanceRecord> {
  const dateStr = entry.performance_date.trim();
  if (!dateStr) {
    throw new Error('Performance Date is required.');
  }

  const { data: conflicting } = await supabase
    .from('meta_campaign_performance')
    .select('id')
    .eq('campaign_id', campaignId)
    .eq('performance_date', dateStr)
    .neq('id', performanceId)
    .maybeSingle();

  if (conflicting) {
    throw new Error(
      `Another performance entry for ${dateStr} already exists for this campaign.`
    );
  }

  const { data, error } = await supabase
    .from('meta_campaign_performance')
    .update({
      performance_date: dateStr,
      amount_spent: Number(entry.amount_spent || 0),
      reach: Math.round(Number(entry.reach || 0)),
      notes: entry.notes?.trim() ? entry.notes.trim() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', performanceId)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        `Another performance entry for ${dateStr} already exists for this campaign.`
      );
    }
    throw formatSupabaseError(error, 'Failed to update campaign performance entry.');
  }

  return data as MetaCampaignPerformanceRecord;
}

export async function deleteMetaCampaignPerformance(performanceId: string): Promise<void> {
  const { error } = await supabase
    .from('meta_campaign_performance')
    .delete()
    .eq('id', performanceId);

  if (error) {
    throw formatSupabaseError(error, 'Failed to delete campaign performance entry.');
  }
}

export function validateLeadMobileNumber(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return 'Mobile Number is required.';
  if (!/^[+\d\s()-]+$/.test(trimmed)) {
    return 'Enter a valid mobile number (digits, optional +, spaces, or dashes).';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return 'Mobile Number must contain 10 to 15 digits.';
  }
  return undefined;
}

/** Saves a TripO Lead into TripO Lead task and associates it with the TripO Meta Ads campaign without creating duplicates. */
export async function addTripOCampaignLead(
  campaignId: string,
  values: {
    company_name: string;
    mobile_number: string;
    service: string;
    state: string;
    district: string;
    area: string;
  }
): Promise<{ tripoTaskId: string; leadRecordId: string }> {
  const user = await getSessionUser();
  const tripoTask = await findRootTaskFolderByType('tripo');
  if (!tripoTask) {
    throw new Error('TripO Lead task was not found. Create or enable TripO Lead first.');
  }

  const cleanCompany = values.company_name.trim();
  const cleanMobile = values.mobile_number.trim();
  const cleanService = values.service.trim();
  const cleanState = values.state.trim();
  const cleanDistrict = values.district.trim();
  const cleanArea = values.area.trim();

  // 1. Prevent duplicate submission for the same TripO campaign
  const { data: existingLinks, error: linkFetchErr } = await supabase
    .from('meta_campaign_leads')
    .select('lead_record_id')
    .eq('campaign_id', campaignId)
    .eq('company_type', 'TripO');

  if (linkFetchErr) {
    throw formatSupabaseError(linkFetchErr, 'Failed to verify existing campaign leads.');
  }

  const linkedIds = (existingLinks || []).map((r: { lead_record_id: string }) => r.lead_record_id);

  // Check active TripO Lead entries in TripO Lead task
  const { data: tripoRows, error: tripoFetchErr } = await supabase
    .from('tripolead_entries')
    .select('*')
    .eq('task_id', tripoTask.id)
    .is('deleted_at', null);

  if (tripoFetchErr) {
    throw formatSupabaseError(tripoFetchErr, 'Failed to inspect TripO Lead records.');
  }

  const activeTripoRows = (tripoRows || []) as TripoLeadEntry[];
  const normCompany = normalizeCommercialText(cleanCompany);
  const normMobile = normalizeCommercialMobile(cleanMobile);
  const normDistrict = normalizeCommercialText(cleanDistrict);
  const normArea = normalizeCommercialText(cleanArea);
  const normService = normalizeCommercialText(cleanService);

  const alreadyLinkedMatch = activeTripoRows.find(
    (row) =>
      linkedIds.includes(row.id) &&
      normalizeCommercialText(row.hotel_name) === normCompany &&
      normalizeCommercialMobile(row.mobile_number) === normMobile &&
      normalizeCommercialText(row.district) === normDistrict &&
      normalizeCommercialText(row.area) === normArea &&
      normalizeCommercialText(row.professional) === normService
  );

  if (alreadyLinkedMatch) {
    throw new Error('This lead already exists for this TripO campaign.');
  }

  // Reuse matching underlying TripO Lead entry (prevents duplicate records in TripO Lead)
  // Note: tripolead duplicate trigger matches (task_id, hotel_name, mobile_number, district, COALESCE(location_link, ''))
  const existingTripoLead = activeTripoRows.find(
    (row) =>
      normalizeCommercialText(row.hotel_name) === normCompany &&
      normalizeCommercialMobile(row.mobile_number) === normMobile &&
      normalizeCommercialText(row.district) === normDistrict &&
      !row.location_link
  );

  let leadRecordId = existingTripoLead?.id || '';
  let createdFreshLead = false;

  if (!leadRecordId) {
    const newId = crypto.randomUUID();
    const { data: insertedLead, error: insertLeadErr } = await supabase
      .from('tripolead_entries')
      .insert({
        id: newId,
        task_id: tripoTask.id,
        hotel_name: cleanCompany,
        mobile_number: cleanMobile,
        professional: cleanService,
        state: cleanState,
        district: cleanDistrict,
        area: cleanArea,
        location_link: null,
        created_by: user?.id || null,
      })
      .select('id')
      .single();

    if (insertLeadErr || !insertedLead?.id) {
      throw formatSupabaseError(insertLeadErr, 'Failed to save lead in TripO Lead task.');
    }
    leadRecordId = insertedLead.id as string;
    createdFreshLead = true;
  }

  const { error: linkErr } = await supabase.from('meta_campaign_leads').insert({
    campaign_id: campaignId,
    company_type: 'TripO',
    lead_record_id: leadRecordId,
    lead_task_id: tripoTask.id,
    created_by: user?.id || null,
  });

  if (linkErr) {
    if (createdFreshLead) {
      await supabase.from('tripolead_entries').delete().eq('id', leadRecordId);
    }
    if (linkErr.code === '23505') {
      throw new Error('This lead is already linked to this TripO campaign.');
    }
    throw formatSupabaseError(linkErr, 'Failed to associate lead with TripO campaign.');
  }

  return { tripoTaskId: tripoTask.id, leadRecordId };
}

/** Saves a MID Technology Lead into Project Lead (Commercial) and associates it with the campaign without creating duplicates. */
export async function addMidTechnologyCampaignLead(
  campaignId: string,
  values: {
    company_name: string;
    mobile_number: string;
    service: string;
    location: string;
  }
): Promise<{ projectLeadTaskId: string; leadRecordId: string }> {
  const user = await getSessionUser();
  const projectLeadTask = await findRootTaskFolderByType('projectlead');
  if (!projectLeadTask) {
    throw new Error('Project Lead (MID Lead) task was not found.');
  }

  const cleanCompany = values.company_name.trim();
  const cleanMobile = values.mobile_number.trim();
  const cleanService = values.service.trim();
  const cleanLocation = values.location.trim();

  const { data: existingLinks, error: linkFetchErr } = await supabase
    .from('meta_campaign_leads')
    .select('lead_record_id')
    .eq('campaign_id', campaignId)
    .eq('company_type', 'MID Technology');

  if (linkFetchErr) {
    throw formatSupabaseError(linkFetchErr, 'Failed to verify existing campaign leads.');
  }

  const linkedIds = (existingLinks || []).map((r: { lead_record_id: string }) => r.lead_record_id);

  // Check active Commercial rows in project_lead_entries
  const { data: rawProjectRows, error: projectFetchErr } = await supabase
    .from('project_lead_entries')
    .select('*')
    .eq('task_id', projectLeadTask.id)
    .is('deleted_at', null);

  if (projectFetchErr) {
    throw formatSupabaseError(projectFetchErr, 'Failed to inspect Project Lead records.');
  }

  const commercialRows = ((rawProjectRows || []) as ProjectLeadEntry[])
    .filter((r) => isCommercialProjectLeadRow(r))
    .map(decodeCommercialProjectLeadRow);

  const candidateKey = buildCommercialLeadDuplicateKey({
    company_name: cleanCompany,
    address: cleanLocation,
    mobile_number: cleanMobile,
    service: cleanService,
  });

  const alreadyLinkedMatch = commercialRows.find(
    (row) =>
      linkedIds.includes(row.id) &&
      buildCommercialLeadDuplicateKey(row) === candidateKey
  );

  if (alreadyLinkedMatch) {
    throw new Error('This lead already exists for this MID Technology campaign.');
  }

  // Reuse matching underlying Commercial row if already in project_lead_entries (prevents duplicate records)
  const existingCommercialRow = commercialRows.find(
    (row) => buildCommercialLeadDuplicateKey(row) === candidateKey
  );

  let leadRecordId = existingCommercialRow?.id || '';
  let createdFreshLead = false;

  if (!leadRecordId) {
    const created = await addCommercialProjectLeadEntry(
      projectLeadTask.id,
      {
        company_name: cleanCompany,
        address: cleanLocation,
        district: cleanLocation,
        mobile_number: cleanMobile,
        service: cleanService,
      },
      user?.id
    );
    leadRecordId = created.id;
    createdFreshLead = true;
  }

  const { error: linkErr } = await supabase.from('meta_campaign_leads').insert({
    campaign_id: campaignId,
    company_type: 'MID Technology',
    lead_record_id: leadRecordId,
    lead_task_id: projectLeadTask.id,
    created_by: user?.id || null,
  });

  if (linkErr) {
    if (createdFreshLead) {
      await supabase.from('project_lead_entries').delete().eq('id', leadRecordId);
    }
    if (linkErr.code === '23505') {
      throw new Error('This lead is already linked to this MID Technology campaign.');
    }
    throw formatSupabaseError(
      linkErr,
      'Failed to associate lead with MID Technology campaign.'
    );
  }

  return { projectLeadTaskId: projectLeadTask.id, leadRecordId };
}

/** Fetches TripO leads generated via Meta Ads campaigns along with their campaign metadata. */
export async function getTripoMetaCampaignLeads(): Promise<MetaCampaignLeadItem[]> {
  const data = await getMetaAdsWorkspaceData('meta-ads');
  return Object.values(data.leadsByCampaign)
    .flat()
    .filter((item) => item.companyType === 'TripO')
    .sort(
      (a, b) =>
        new Date(b.leadCreatedAt).getTime() - new Date(a.leadCreatedAt).getTime()
    );
}

/** Fetches MID Technology leads generated via Meta Ads campaigns along with their campaign metadata. */
export async function getProjectLeadMetaCampaignLeads(): Promise<MetaCampaignLeadItem[]> {
  const data = await getMetaAdsWorkspaceData('meta-ads');
  return Object.values(data.leadsByCampaign)
    .flat()
    .filter((item) => item.companyType === 'MID Technology')
    .sort(
      (a, b) =>
        new Date(b.leadCreatedAt).getTime() - new Date(a.leadCreatedAt).getTime()
    );
}
