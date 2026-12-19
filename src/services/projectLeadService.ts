import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';

export type ProjectLeadStatus = 'Confirm' | 'Follow Up' | 'N/A';

export const PROJECT_LEAD_STATUS_OPTIONS: ProjectLeadStatus[] = [
  'Confirm',
  'Follow Up',
  'N/A',
];

export const PROJECT_LEAD_YEAR_OPTIONS = ['3rd Year', '4th Year'] as const;

export type ProjectLeadYear = (typeof PROJECT_LEAD_YEAR_OPTIONS)[number];

export interface ProjectLeadEntry {
  id: string;
  task_id: string;
  name: string;
  mobile_number?: string | null;
  college_name?: string | null;
  year?: string | null;
  company_name?: string | null;
  district?: string | null;
  area?: string | null;
  location_link?: string | null;
  status?: string | null;
  approach_date?: string | null;
  short_notes?: string | null;
  created_by?: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

const LOCAL_STORAGE_PREFIX = 'dm_projectlead_entries_';

/** Checks whether a task name refers to the Project Lead module. */
export function isProjectLeadTaskName(name?: string | null): boolean {
  if (!name) return false;
  const normalized = name.trim().toLowerCase().replace(/\s+/g, '');
  return normalized.includes('projectlead');
}

function getLocalEntries(taskId: string): ProjectLeadEntry[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${taskId}`);
    return raw ? (JSON.parse(raw) as ProjectLeadEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocalEntries(taskId: string, entries: ProjectLeadEntry[]): void {
  try {
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${taskId}`, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

const YEAR_TAG_REGEX = /^\[Year:\s*([^\]]+)\](?:\r?\n)?/i;

function encodeYearInNotes(year?: string | null, notes?: string | null): string | null {
  const cleanNotes = (notes || '').replace(YEAR_TAG_REGEX, '').trim();
  const cleanYear = (year || '').trim();
  if (!cleanYear) return cleanNotes || null;
  return cleanNotes ? `[Year: ${cleanYear}]\n${cleanNotes}` : `[Year: ${cleanYear}]`;
}

function normalizeEntry(entry: ProjectLeadEntry): ProjectLeadEntry {
  let extractedYear = entry.year || null;
  let cleanNotes = entry.short_notes || null;

  if (cleanNotes) {
    const match = cleanNotes.match(YEAR_TAG_REGEX);
    if (match) {
      if (!extractedYear) {
        extractedYear = match[1].trim();
      }
      const stripped = cleanNotes.replace(YEAR_TAG_REGEX, '').trim();
      cleanNotes = stripped || null;
    }
  }

  return {
    ...entry,
    college_name: entry.college_name || entry.company_name || null,
    year: extractedYear,
    short_notes: cleanNotes,
  };
}

function isPermissionDeniedError(error: { message?: string; code?: string; status?: number } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42501' ||
    error.status === 403 ||
    msg.includes('row-level security') ||
    msg.includes('permission denied') ||
    msg.includes('not authorized')
  );
}

function isDuplicateKeyError(
  error: { message?: string; code?: string; status?: number } | null
): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '23505' ||
    error.status === 409 ||
    msg.includes('already exists with the same company name') ||
    msg.includes('duplicate key')
  );
}

function isMissingColumnError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    msg.includes('college_name') ||
    msg.includes('year') ||
    msg.includes('column')
  );
}

/** Fetches active Project Lead entries for a task from Supabase with local fallback. */
export async function getProjectLeadEntries(taskId: string): Promise<ProjectLeadEntry[]> {
  try {
    const { data, error } = await supabase
      .from('project_lead_entries')
      .select('*')
      .eq('task_id', taskId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (!error && data) {
      const localEntries = getLocalEntries(taskId)
        .filter((e) => !isCommercialProjectLeadRow(e))
        .map(normalizeEntry);
      const localMap = new Map(localEntries.map((e) => [e.id, e]));

      const merged = (data as ProjectLeadEntry[])
        .filter((row) => !isCommercialProjectLeadRow(row))
        .map(normalizeEntry)
        .map((dbEntry) => {
          const local = localMap.get(dbEntry.id);
          if (local && local.updated_at > dbEntry.updated_at) {
            return local;
          }
          return dbEntry;
        })
        .filter((entry) => !entry.deleted_at);

      const dbIds = new Set(data.map((d: ProjectLeadEntry) => d.id));
      localEntries.forEach((loc) => {
        if (!dbIds.has(loc.id) && !loc.deleted_at) {
          merged.unshift(loc);
        }
      });

      return merged.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }

    if (isPermissionDeniedError(error)) {
      return [];
    }
  } catch {
    // Fall back to localStorage when table/network is unavailable
  }

  return getLocalEntries(taskId)
    .filter((e) => !isCommercialProjectLeadRow(e))
    .map(normalizeEntry)
    .filter((e) => !e.deleted_at)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/** Creates and persists a new Project Lead entry. */
export async function addProjectLeadEntry(
  taskId: string,
  entry: {
    name: string;
    mobile_number: string;
    college_name: string;
    year: string;
    company_name?: string;
    district?: string;
    area?: string;
    location_link?: string;
    status?: ProjectLeadStatus;
    approach_date?: string;
    short_notes?: string;
  },
  userId?: string
): Promise<ProjectLeadEntry> {
  const now = new Date().toISOString();
  const newEntry: ProjectLeadEntry = {
    id: crypto.randomUUID(),
    task_id: taskId,
    name: entry.name.trim(),
    mobile_number: entry.mobile_number.trim(),
    college_name: entry.college_name.trim(),
    year: entry.year.trim(),
    company_name: entry.company_name?.trim() || null,
    district: entry.district?.trim() || null,
    area: entry.area?.trim() || null,
    location_link: entry.location_link?.trim() || null,
    status: entry.status ?? null,
    approach_date: entry.approach_date || null,
    short_notes: entry.short_notes?.trim() || null,
    created_by: userId || null,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  };

  const local = getLocalEntries(taskId);
  local.unshift(newEntry);
  saveLocalEntries(taskId, local);

  try {
    const { data, error } = await supabase
      .from('project_lead_entries')
      .insert({
        id: newEntry.id,
        task_id: taskId,
        name: newEntry.name,
        mobile_number: newEntry.mobile_number,
        college_name: newEntry.college_name,
        year: newEntry.year,
        company_name: newEntry.company_name,
        district: newEntry.district,
        area: newEntry.area,
        location_link: newEntry.location_link,
        status: newEntry.status,
        approach_date: newEntry.approach_date,
        short_notes: newEntry.short_notes,
        created_by: userId || null,
      })
      .select()
      .single();

    if (!error && data) {
      const normalized = normalizeEntry(data as ProjectLeadEntry);
      const updatedLocal = getLocalEntries(taskId).map((e) =>
        e.id === newEntry.id ? normalized : e
      );
      saveLocalEntries(taskId, updatedLocal);
      return normalized;
    }

    if (isPermissionDeniedError(error)) {
      saveLocalEntries(
        taskId,
        getLocalEntries(taskId).filter((e) => e.id !== newEntry.id)
      );
      throw new Error('Access Denied: You do not have permission to add Project Lead entries.');
    }

    if (isMissingColumnError(error)) {
      const { data: fallbackData, error: fallbackErr } = await supabase
        .from('project_lead_entries')
        .insert({
          id: newEntry.id,
          task_id: taskId,
          name: newEntry.name,
          mobile_number: newEntry.mobile_number,
          company_name: newEntry.college_name,
          status: newEntry.status,
          short_notes: encodeYearInNotes(newEntry.year, newEntry.short_notes),
          created_by: userId || null,
        })
        .select()
        .single();

      if (isPermissionDeniedError(fallbackErr)) {
        saveLocalEntries(
          taskId,
          getLocalEntries(taskId).filter((e) => e.id !== newEntry.id)
        );
        throw new Error('Access Denied: You do not have permission to add Project Lead entries.');
      }

      if (!fallbackErr && fallbackData) {
        const normalized = normalizeEntry(fallbackData as ProjectLeadEntry);
        const updatedLocal = getLocalEntries(taskId).map((e) =>
          e.id === newEntry.id ? normalized : e
        );
        saveLocalEntries(taskId, updatedLocal);
        return normalized;
      }
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('Access Denied:')) {
      throw err;
    }
    // Local persistence already succeeded
  }

  return newEntry;
}

/** Updates an existing Project Lead entry. */
export async function updateProjectLeadEntry(
  taskId: string,
  entryId: string,
  updates: {
    name?: string;
    mobile_number?: string | null;
    college_name?: string | null;
    year?: string | null;
    company_name?: string | null;
    district?: string | null;
    area?: string | null;
    location_link?: string | null;
    status?: ProjectLeadStatus | null;
    approach_date?: string | null;
    short_notes?: string | null;
  }
): Promise<void> {
  const now = new Date().toISOString();

  const local = getLocalEntries(taskId);
  const existingLocal = local.find((item) => item.id === entryId);
  const updatedLocal = local.map((item) =>
    item.id === entryId
      ? {
          ...item,
          ...updates,
          updated_at: now,
        }
      : item
  );
  saveLocalEntries(taskId, updatedLocal);

  try {
    const { error } = await supabase
      .from('project_lead_entries')
      .update({
        ...updates,
        updated_at: now,
      })
      .eq('id', entryId);

    if (isPermissionDeniedError(error)) {
      saveLocalEntries(taskId, local);
      throw new Error('Access Denied: You do not have permission to update Project Lead entries.');
    }

    if (isMissingColumnError(error)) {
      const fallbackUpdates: Record<string, unknown> = {
        updated_at: now,
      };
      if (updates.name !== undefined) fallbackUpdates.name = updates.name;
      if (updates.mobile_number !== undefined) fallbackUpdates.mobile_number = updates.mobile_number;
      if (updates.college_name !== undefined) fallbackUpdates.company_name = updates.college_name;
      if (updates.status !== undefined) fallbackUpdates.status = updates.status;
      if (updates.approach_date !== undefined) fallbackUpdates.approach_date = updates.approach_date;
      if (updates.year !== undefined || updates.short_notes !== undefined) {
        fallbackUpdates.short_notes = encodeYearInNotes(
          updates.year !== undefined ? updates.year : existingLocal?.year,
          updates.short_notes !== undefined ? updates.short_notes : existingLocal?.short_notes
        );
      }

      const { error: fallbackErr } = await supabase
        .from('project_lead_entries')
        .update(fallbackUpdates)
        .eq('id', entryId);

      if (isPermissionDeniedError(fallbackErr)) {
        saveLocalEntries(taskId, local);
        throw new Error('Access Denied: You do not have permission to update Project Lead entries.');
      }
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('Access Denied:')) {
      throw err;
    }
    // Local persistence already updated
  }
}

/** Deletes a Project Lead entry (soft-delete in DB and removed from active local list). */
export async function deleteProjectLeadEntry(taskId: string, entryId: string): Promise<void> {
  const now = new Date().toISOString();

  const local = getLocalEntries(taskId);
  const existsLocally = local.some((item) => item.id === entryId);
  const updatedLocal = existsLocally
    ? local.map((item) =>
        item.id === entryId ? { ...item, deleted_at: now, updated_at: now } : item
      )
    : local;
  saveLocalEntries(taskId, updatedLocal);

  try {
    const { error } = await supabase
      .from('project_lead_entries')
      .update({ deleted_at: now, updated_at: now })
      .eq('id', entryId);

    if (isPermissionDeniedError(error)) {
      saveLocalEntries(taskId, local);
      throw new Error('Access Denied: You do not have permission to delete Project Lead entries.');
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('Access Denied:')) {
      throw err;
    }
    // Local persistence already marked deleted
  }
}

// ---------------------------------------------------------------------------
// Commercial Project Lead Section (isolated from Student records)
// ---------------------------------------------------------------------------

export type CommercialProjectLeadStatus = 'Complete' | 'Follow Up' | 'N/A';

export const COMMERCIAL_PROJECT_LEAD_STATUS_OPTIONS: CommercialProjectLeadStatus[] = [
  'Complete',
  'Follow Up',
  'N/A',
];

export const PROJECT_LEAD_TAMIL_NADU_DISTRICTS: string[] = [
  'Ariyalur',
  'Chengalpattu',
  'Chennai',
  'Coimbatore',
  'Cuddalore',
  'Dharmapuri',
  'Dindigul',
  'Erode',
  'Kallakurichi',
  'Kanchipuram',
  'Kanyakumari',
  'Karur',
  'Krishnagiri',
  'Madurai',
  'Mayiladuthurai',
  'Nagapattinam',
  'Namakkal',
  'Nilgiris',
  'Perambalur',
  'Pudukkottai',
  'Ramanathapuram',
  'Ranipet',
  'Salem',
  'Sivagangai',
  'Tenkasi',
  'Thanjavur',
  'Theni',
  'Thoothukudi (Tuticorin)',
  'Tiruchirappalli (Trichy)',
  'Tirunelveli',
  'Tirupathur',
  'Tiruppur',
  'Tiruvallur',
  'Tiruvannamalai',
  'Tiruvarur',
  'Vellore',
  'Viluppuram',
  'Virudhunagar',
];

export interface CommercialProjectLeadEntry {
  id: string;
  task_id: string;
  company_name: string;
  address: string;
  district: string;
  mobile_number: string;
  service: string;
  status: CommercialProjectLeadStatus | null;
  created_by?: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export const COMMERCIAL_AREA_MARKER = '__COMMERCIAL__';
const COMMERCIAL_LOCAL_STORAGE_PREFIX = 'dm_projectlead_commercial_entries_';
const COMMERCIAL_NOTES_PREFIX = '__COMMERCIAL_JSON__:';

export const DUPLICATE_COMMERCIAL_LEAD_MESSAGE =
  'This Commercial lead already exists with the same company name, address, mobile number, and service.';

/** Normalizes text fields (Company Name, Address, Service) by trimming, collapsing spaces, and lowercasing. */
export function normalizeCommercialText(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Normalizes mobile numbers for duplicate comparison while keeping saved display format untouched. */
export function normalizeCommercialMobile(value?: string | null): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/** Builds a normalized 4-field duplicate key across Company Name, Address, Mobile Number, and Service. */
export function buildCommercialLeadDuplicateKey(lead: {
  company_name?: string | null;
  address?: string | null;
  mobile_number?: string | null;
  service?: string | null;
}): string {
  return [
    normalizeCommercialText(lead.company_name),
    normalizeCommercialText(lead.address),
    normalizeCommercialMobile(lead.mobile_number),
    normalizeCommercialText(lead.service),
  ].join('|');
}

/** Returns any existing Commercial lead matching all 4 normalized fields (excluding excludeId on edits). */
export function findDuplicateCommercialLead(
  candidates: CommercialProjectLeadEntry[],
  target: {
    company_name?: string | null;
    address?: string | null;
    mobile_number?: string | null;
    service?: string | null;
  },
  excludeId?: string
): CommercialProjectLeadEntry | undefined {
  const targetKey = buildCommercialLeadDuplicateKey(target);
  return candidates.find(
    (item) =>
      !item.deleted_at &&
      (!excludeId || item.id !== excludeId) &&
      buildCommercialLeadDuplicateKey(item) === targetKey
  );
}

async function ensureNoDuplicateCommercialLead(
  taskId: string,
  candidate: {
    company_name?: string | null;
    address?: string | null;
    mobile_number?: string | null;
    service?: string | null;
  },
  excludeId?: string
): Promise<void> {
  let activeEntries: CommercialProjectLeadEntry[] = [];

  try {
    const { data, error } = await supabase
      .from('project_lead_entries')
      .select('*')
      .eq('task_id', taskId)
      .is('deleted_at', null);

    if (error) {
      if (isPermissionDeniedError(error)) {
        throw new Error('Access Denied: You do not have permission to verify Commercial leads.');
      }
      activeEntries = getLocalCommercialEntries(taskId).filter((e) => !e.deleted_at);
    } else if (data) {
      activeEntries = (data as ProjectLeadEntry[])
        .filter((row) => isCommercialProjectLeadRow(row))
        .map(decodeCommercialProjectLeadRow)
        .filter((entry) => !entry.deleted_at);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Access Denied:')) {
      throw err;
    }
    activeEntries = getLocalCommercialEntries(taskId).filter((e) => !e.deleted_at);
  }

  if (findDuplicateCommercialLead(activeEntries, candidate, excludeId)) {
    throw new Error(DUPLICATE_COMMERCIAL_LEAD_MESSAGE);
  }
}

/** Identifies database rows belonging to the Commercial section of Project Lead. */
export function isCommercialProjectLeadRow(
  row: Pick<ProjectLeadEntry, 'area' | 'short_notes'>
): boolean {
  if (row.area === COMMERCIAL_AREA_MARKER) return true;
  if (typeof row.short_notes === 'string' && row.short_notes.startsWith(COMMERCIAL_NOTES_PREFIX)) {
    return true;
  }
  return false;
}

export function normalizeCommercialStatus(
  value?: string | null
): CommercialProjectLeadStatus | null {
  if (value === 'Complete' || value === 'Follow Up' || value === 'N/A') {
    return value;
  }
  return null;
}

export function encodeCommercialMeta(meta: {
  address: string;
  service: string;
  district: string;
}): string {
  return `${COMMERCIAL_NOTES_PREFIX}${JSON.stringify({
    address: meta.address.trim(),
    service: meta.service.trim(),
    district: meta.district.trim(),
  })}`;
}

function decodeCommercialMeta(raw?: string | null): {
  address?: string;
  service?: string;
  district?: string;
} {
  if (!raw || !raw.startsWith(COMMERCIAL_NOTES_PREFIX)) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw.slice(COMMERCIAL_NOTES_PREFIX.length)) as Record<string, unknown>;
    return {
      address: typeof parsed.address === 'string' ? parsed.address : undefined,
      service: typeof parsed.service === 'string' ? parsed.service : undefined,
      district: typeof parsed.district === 'string' ? parsed.district : undefined,
    };
  } catch {
    return {};
  }
}

export function decodeCommercialProjectLeadRow(
  row: ProjectLeadEntry
): CommercialProjectLeadEntry {
  const meta = decodeCommercialMeta(row.short_notes);
  return {
    id: row.id,
    task_id: row.task_id,
    company_name: (row.company_name || row.name || '').trim(),
    address: (meta.address || '').trim(),
    district: (row.district || meta.district || '').trim(),
    mobile_number: (row.mobile_number || '').trim(),
    service: (row.location_link || meta.service || '').trim(),
    status: normalizeCommercialStatus(row.status),
    created_by: row.created_by ?? null,
    deleted_at: row.deleted_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function getLocalCommercialEntries(taskId: string): CommercialProjectLeadEntry[] {
  try {
    const raw = localStorage.getItem(`${COMMERCIAL_LOCAL_STORAGE_PREFIX}${taskId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CommercialProjectLeadEntry[];
    return Array.isArray(parsed)
      ? parsed.map((entry) => ({
          ...entry,
          status: normalizeCommercialStatus(entry.status),
        }))
      : [];
  } catch {
    return [];
  }
}

function saveLocalCommercialEntries(
  taskId: string,
  entries: CommercialProjectLeadEntry[]
): void {
  try {
    localStorage.setItem(
      `${COMMERCIAL_LOCAL_STORAGE_PREFIX}${taskId}`,
      JSON.stringify(entries)
    );
  } catch {
    // Ignore storage quota errors
  }
}

/** Pure helper checking Commercial Delete access for any authenticated account. */
export function canDeleteCommercialProjectLead(isAuthenticated?: boolean): boolean {
  return Boolean(isAuthenticated);
}

/** Authoritative check verifying the caller is an authenticated Supabase account (blocks unauthenticated access). */
export async function checkCanDeleteCommercialProjectLead(): Promise<boolean> {
  try {
    const sessionUser = await getSessionUser();
    if (sessionUser?.id) {
      return true;
    }
  } catch {
    // Fall through to live Supabase Auth user lookup
  }

  try {
    const { data } = await supabase.auth.getUser();
    return Boolean(data?.user?.id);
  } catch {
    return false;
  }
}

/** Fetches active Commercial Project Lead entries for a task, isolated from Student entries. */
export async function getCommercialProjectLeadEntries(
  taskId: string
): Promise<CommercialProjectLeadEntry[]> {
  let dbData: ProjectLeadEntry[] | null = null;
  let dbError: { message?: string; code?: string; status?: number } | null = null;

  try {
    const { data, error } = await supabase
      .from('project_lead_entries')
      .select('*')
      .eq('task_id', taskId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      dbError = error;
    } else if (data) {
      dbData = data as ProjectLeadEntry[];
    }
  } catch {
    // Fall back to localStorage only when network/transport fails
    return getLocalCommercialEntries(taskId)
      .filter((e) => !e.deleted_at)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  if (dbError) {
    if (isPermissionDeniedError(dbError)) {
      throw new Error('Access Denied: You do not have permission to view Commercial entries.');
    }
    throw new Error(dbError.message || 'Failed to load Commercial entries.');
  }

  if (dbData) {
    const sorted = dbData
      .filter((row) => isCommercialProjectLeadRow(row))
      .map(decodeCommercialProjectLeadRow)
      .filter((entry) => !entry.deleted_at)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    saveLocalCommercialEntries(taskId, sorted);
    return sorted;
  }

  return [];
}

/** Creates and persists a new Commercial Project Lead entry (blocking normalized 4-field duplicates). */
export async function addCommercialProjectLeadEntry(
  taskId: string,
  entry: {
    company_name: string;
    address: string;
    district: string;
    mobile_number: string;
    service: string;
  },
  userId?: string
): Promise<CommercialProjectLeadEntry> {
  await ensureNoDuplicateCommercialLead(taskId, entry);

  const effectiveUserId =
    userId ||
    (await getSessionUser().catch(() => null))?.id ||
    null;

  const now = new Date().toISOString();
  const newEntry: CommercialProjectLeadEntry = {
    id: crypto.randomUUID(),
    task_id: taskId,
    company_name: entry.company_name.trim(),
    address: entry.address.trim(),
    district: entry.district.trim(),
    mobile_number: entry.mobile_number.trim(),
    service: entry.service.trim(),
    status: null,
    created_by: effectiveUserId,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  };

  const encodedMeta = encodeCommercialMeta({
    address: newEntry.address,
    service: newEntry.service,
    district: newEntry.district,
  });

  let insertedRow: ProjectLeadEntry | null = null;
  let dbError: { message?: string; code?: string; status?: number } | null = null;

  try {
    const { data, error } = await supabase
      .from('project_lead_entries')
      .insert({
        id: newEntry.id,
        task_id: taskId,
        name: newEntry.company_name,
        company_name: newEntry.company_name,
        district: newEntry.district,
        mobile_number: newEntry.mobile_number,
        area: COMMERCIAL_AREA_MARKER,
        location_link: newEntry.service,
        short_notes: encodedMeta,
        status: null,
        created_by: effectiveUserId,
      })
      .select()
      .single();

    if (!error && data) {
      insertedRow = data as ProjectLeadEntry;
    } else if (isMissingColumnError(error)) {
      const { data: fallbackData, error: fallbackErr } = await supabase
        .from('project_lead_entries')
        .insert({
          id: newEntry.id,
          task_id: taskId,
          name: newEntry.company_name,
          company_name: newEntry.company_name,
          mobile_number: newEntry.mobile_number,
          short_notes: encodedMeta,
          status: null,
          created_by: effectiveUserId,
        })
        .select()
        .single();

      if (!fallbackErr && fallbackData) {
        insertedRow = fallbackData as ProjectLeadEntry;
      } else {
        dbError = fallbackErr;
      }
    } else if (error) {
      dbError = error;
    }
  } catch {
    // Offline fallback only on transport/network exception
    const local = getLocalCommercialEntries(taskId).filter((e) => e.id !== newEntry.id);
    local.unshift(newEntry);
    saveLocalCommercialEntries(taskId, local);
    return newEntry;
  }

  if (dbError) {
    if (isDuplicateKeyError(dbError)) {
      throw new Error(DUPLICATE_COMMERCIAL_LEAD_MESSAGE);
    }
    if (isPermissionDeniedError(dbError)) {
      throw new Error('Access Denied: You do not have permission to add Commercial entries.');
    }
    throw new Error(dbError.message || 'Failed to save Commercial entry.');
  }

  const normalized = insertedRow
    ? decodeCommercialProjectLeadRow(insertedRow)
    : newEntry;
  const local = getLocalCommercialEntries(taskId).filter((e) => e.id !== normalized.id);
  local.unshift(normalized);
  saveLocalCommercialEntries(taskId, local);
  return normalized;
}

/** Updates an existing Commercial Project Lead entry or its status. */
export async function updateCommercialProjectLeadEntry(
  taskId: string,
  entryId: string,
  updates: {
    company_name?: string;
    address?: string;
    district?: string;
    mobile_number?: string;
    service?: string;
    status?: CommercialProjectLeadStatus | null;
  }
): Promise<void> {
  const now = new Date().toISOString();

  const local = getLocalCommercialEntries(taskId);
  let existingLocal = local.find((item) => item.id === entryId);

  const isEditingLeadIdentityFields =
    updates.company_name !== undefined ||
    updates.address !== undefined ||
    updates.mobile_number !== undefined ||
    updates.service !== undefined;

  if (
    !existingLocal &&
    (isEditingLeadIdentityFields || updates.district !== undefined)
  ) {
    try {
      const { data: currentRow } = await supabase
        .from('project_lead_entries')
        .select('*')
        .eq('id', entryId)
        .maybeSingle();
      if (currentRow && isCommercialProjectLeadRow(currentRow as ProjectLeadEntry)) {
        existingLocal = decodeCommercialProjectLeadRow(currentRow as ProjectLeadEntry);
      }
    } catch {
      // Ignore if offline or unsupported
    }
  }

  if (isEditingLeadIdentityFields) {
    await ensureNoDuplicateCommercialLead(
      taskId,
      {
        company_name:
          updates.company_name !== undefined ? updates.company_name : existingLocal?.company_name,
        address: updates.address !== undefined ? updates.address : existingLocal?.address,
        mobile_number:
          updates.mobile_number !== undefined
            ? updates.mobile_number
            : existingLocal?.mobile_number,
        service: updates.service !== undefined ? updates.service : existingLocal?.service,
      },
      entryId
    );
  }

  const dbPayload: Record<string, unknown> = {
    area: COMMERCIAL_AREA_MARKER,
    updated_at: now,
  };
  if (updates.company_name !== undefined) {
    const trimmed = updates.company_name.trim();
    dbPayload.name = trimmed;
    dbPayload.company_name = trimmed;
  }
  if (updates.district !== undefined) {
    dbPayload.district = updates.district.trim();
  }
  if (updates.mobile_number !== undefined) {
    dbPayload.mobile_number = updates.mobile_number.trim();
  }
  if (updates.service !== undefined) {
    dbPayload.location_link = updates.service.trim();
  }
  if (updates.status !== undefined) {
    dbPayload.status = normalizeCommercialStatus(updates.status);
  }
  if (
    updates.address !== undefined ||
    updates.service !== undefined ||
    updates.district !== undefined
  ) {
    const address =
      updates.address !== undefined ? updates.address.trim() : existingLocal?.address || '';
    const service =
      updates.service !== undefined ? updates.service.trim() : existingLocal?.service || '';
    const district =
      updates.district !== undefined ? updates.district.trim() : existingLocal?.district || '';
    dbPayload.short_notes = encodeCommercialMeta({ address, service, district });
  }

  let dbError: { message?: string; code?: string; status?: number } | null = null;
  let networkFailed = false;

  try {
    const { error } = await supabase
      .from('project_lead_entries')
      .update(dbPayload)
      .eq('id', entryId);

    if (isMissingColumnError(error)) {
      const fallbackUpdates: Record<string, unknown> = {
        updated_at: now,
      };
      if (dbPayload.name !== undefined) fallbackUpdates.name = dbPayload.name;
      if (dbPayload.company_name !== undefined)
        fallbackUpdates.company_name = dbPayload.company_name;
      if (dbPayload.mobile_number !== undefined)
        fallbackUpdates.mobile_number = dbPayload.mobile_number;
      if (dbPayload.status !== undefined) fallbackUpdates.status = dbPayload.status;
      if (dbPayload.short_notes !== undefined)
        fallbackUpdates.short_notes = dbPayload.short_notes;

      const { error: fallbackErr } = await supabase
        .from('project_lead_entries')
        .update(fallbackUpdates)
        .eq('id', entryId);

      if (fallbackErr) {
        dbError = fallbackErr;
      }
    } else if (error) {
      dbError = error;
    }
  } catch {
    networkFailed = true;
  }

  if (dbError) {
    if (isDuplicateKeyError(dbError)) {
      throw new Error(DUPLICATE_COMMERCIAL_LEAD_MESSAGE);
    }
    if (isPermissionDeniedError(dbError)) {
      throw new Error('Access Denied: You do not have permission to update Commercial entries.');
    }
    throw new Error(dbError.message || 'Failed to update Commercial entry.');
  }

  const mergedFields: CommercialProjectLeadEntry | null = existingLocal
    ? {
        ...existingLocal,
        company_name:
          updates.company_name !== undefined
            ? updates.company_name.trim()
            : existingLocal.company_name,
        address:
          updates.address !== undefined ? updates.address.trim() : existingLocal.address,
        district:
          updates.district !== undefined ? updates.district.trim() : existingLocal.district,
        mobile_number:
          updates.mobile_number !== undefined
            ? updates.mobile_number.trim()
            : existingLocal.mobile_number,
        service:
          updates.service !== undefined ? updates.service.trim() : existingLocal.service,
        status:
          updates.status !== undefined
            ? normalizeCommercialStatus(updates.status)
            : existingLocal.status,
        updated_at: now,
      }
    : null;

  if (mergedFields) {
    const existsInLocal = local.some((item) => item.id === entryId);
    const updatedLocal = existsInLocal
      ? local.map((item) => (item.id === entryId ? mergedFields : item))
      : [mergedFields, ...local];
    saveLocalCommercialEntries(taskId, updatedLocal);
  } else if (networkFailed) {
    throw new Error('Unable to update Commercial entry while offline.');
  }
}

/** Deletes a selected Commercial Project Lead entry for any authenticated account. */
export async function deleteCommercialProjectLeadEntry(
  taskId: string,
  entryId: string
): Promise<void> {
  const isAuthenticated = await checkCanDeleteCommercialProjectLead();
  if (!isAuthenticated) {
    throw new Error('Access Denied: Please sign in to delete Commercial entries.');
  }

  let dbError: { message?: string; code?: string; status?: number } | null = null;

  try {
    // Use DELETE directly so PostgreSQL evaluates the FOR DELETE USING policy instead of UPDATE WITH CHECK / SELECT policies.
    const { error: deleteError } = await supabase
      .from('project_lead_entries')
      .delete()
      .eq('id', entryId);

    if (deleteError) {
      if (isPermissionDeniedError(deleteError)) {
        const now = new Date().toISOString();
        const { error: softDeleteError } = await supabase
          .from('project_lead_entries')
          .update({ deleted_at: now, updated_at: now })
          .eq('id', entryId);

        if (softDeleteError) {
          dbError = softDeleteError;
        }
      } else {
        dbError = deleteError;
      }
    }
  } catch {
    // Offline fallback only if authenticated user hit transport exception
  }

  if (dbError) {
    if (isPermissionDeniedError(dbError)) {
      const detail = dbError.message ? ` (${dbError.message})` : '';
      throw new Error(
        `Access Denied: Backend permission denied while deleting this Commercial entry${detail}.`
      );
    }
    throw new Error(dbError.message || 'Failed to delete Commercial entry.');
  }

  const local = getLocalCommercialEntries(taskId).filter((item) => item.id !== entryId);
  saveLocalCommercialEntries(taskId, local);
}

export interface CommercialImportInputRow {
  rowNumber: number;
  company_name: string;
  address: string;
  district: string;
  mobile_number: string;
  service: string;
  status: CommercialProjectLeadStatus | null;
}

export interface CommercialImportRowFailure {
  rowNumber: number;
  company_name: string;
  mobile_number: string;
  reason: string;
}

export interface CommercialBulkImportResult {
  importedEntries: CommercialProjectLeadEntry[];
  failedRows: CommercialImportRowFailure[];
}

/**
 * Bulk-imports validated Commercial Project Lead entries in chunks with safe partial-failure
 * isolation (only failed chunks fall back to per-row inserts, never re-inserting committed rows).
 */
export async function bulkImportCommercialProjectLeadEntries(
  taskId: string,
  rows: CommercialImportInputRow[],
  userId?: string,
  onProgress?: (processed: number, total: number) => void
): Promise<CommercialBulkImportResult> {
  if (rows.length === 0) {
    return { importedEntries: [], failedRows: [] };
  }

  const effectiveUserId =
    userId ||
    (await getSessionUser().catch(() => null))?.id ||
    null;

  const BATCH_SIZE = 25;
  const importedEntries: CommercialProjectLeadEntry[] = [];
  const failedRows: CommercialImportRowFailure[] = [];

  // Re-verify against latest backend records + intra-batch rows before inserting
  let existingActiveEntries: CommercialProjectLeadEntry[] = [];
  try {
    existingActiveEntries = await getCommercialProjectLeadEntries(taskId);
  } catch {
    existingActiveEntries = getLocalCommercialEntries(taskId).filter((e) => !e.deleted_at);
  }
  const seenKeys = new Set<string>(
    existingActiveEntries.map((entry) => buildCommercialLeadDuplicateKey(entry))
  );
  const nonDuplicateRows: CommercialImportInputRow[] = [];
  for (const row of rows) {
    const dupKey = buildCommercialLeadDuplicateKey(row);
    if (seenKeys.has(dupKey)) {
      failedRows.push({
        rowNumber: row.rowNumber,
        company_name: row.company_name,
        mobile_number: row.mobile_number,
        reason: DUPLICATE_COMMERCIAL_LEAD_MESSAGE,
      });
    } else {
      seenKeys.add(dupKey);
      nonDuplicateRows.push(row);
    }
  }

  const buildRecord = (row: CommercialImportInputRow) => {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const company_name = row.company_name.trim();
    const address = row.address.trim();
    const district = row.district.trim();
    const mobile_number = row.mobile_number.trim();
    const service = row.service.trim();
    const status = normalizeCommercialStatus(row.status);
    const short_notes = encodeCommercialMeta({ address, service, district });

    return {
      sourceRow: row,
      localEntry: {
        id,
        task_id: taskId,
        company_name,
        address,
        district,
        mobile_number,
        service,
        status,
        created_by: effectiveUserId,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      } satisfies CommercialProjectLeadEntry,
      fullPayload: {
        id,
        task_id: taskId,
        name: company_name,
        company_name,
        district,
        mobile_number,
        area: COMMERCIAL_AREA_MARKER,
        location_link: service,
        short_notes,
        status,
        created_by: effectiveUserId,
      },
      fallbackPayload: {
        id,
        task_id: taskId,
        name: company_name,
        company_name,
        mobile_number,
        short_notes,
        status,
        created_by: effectiveUserId,
      },
    };
  };

  for (let start = 0; start < nonDuplicateRows.length; start += BATCH_SIZE) {
    const slice = nonDuplicateRows.slice(start, start + BATCH_SIZE).map(buildRecord);

    try {
      const { data, error } = await supabase
        .from('project_lead_entries')
        .insert(slice.map((r) => r.fullPayload))
        .select();

      if (!error && Array.isArray(data) && data.length === slice.length) {
        data.forEach((dbRow) => {
          importedEntries.push(decodeCommercialProjectLeadRow(dbRow as ProjectLeadEntry));
        });
        onProgress?.(Math.min(start + slice.length, rows.length), rows.length);
        continue;
      }

      if (isMissingColumnError(error)) {
        const { data: fallbackData, error: fallbackErr } = await supabase
          .from('project_lead_entries')
          .insert(slice.map((r) => r.fallbackPayload))
          .select();

        if (!fallbackErr && Array.isArray(fallbackData) && fallbackData.length === slice.length) {
          fallbackData.forEach((dbRow) => {
            importedEntries.push(decodeCommercialProjectLeadRow(dbRow as ProjectLeadEntry));
          });
          onProgress?.(Math.min(start + slice.length, rows.length), rows.length);
          continue;
        }
      }

      // If batch failed (e.g., partial constraint or permission issue), isolate row by row without re-inserting committed batches
      for (const item of slice) {
        const { data: singleData, error: singleErr } = await supabase
          .from('project_lead_entries')
          .insert(item.fullPayload)
          .select()
          .single();

        if (!singleErr && singleData) {
          importedEntries.push(decodeCommercialProjectLeadRow(singleData as ProjectLeadEntry));
          continue;
        }

        if (isMissingColumnError(singleErr)) {
          const { data: fbSingle, error: fbSingleErr } = await supabase
            .from('project_lead_entries')
            .insert(item.fallbackPayload)
            .select()
            .single();

          if (!fbSingleErr && fbSingle) {
            importedEntries.push(decodeCommercialProjectLeadRow(fbSingle as ProjectLeadEntry));
            continue;
          }

          failedRows.push({
            rowNumber: item.sourceRow.rowNumber,
            company_name: item.sourceRow.company_name,
            mobile_number: item.sourceRow.mobile_number,
            reason: isDuplicateKeyError(fbSingleErr)
              ? DUPLICATE_COMMERCIAL_LEAD_MESSAGE
              : isPermissionDeniedError(fbSingleErr)
              ? 'Access Denied: You do not have permission to import Commercial entries.'
              : fbSingleErr?.message || 'Failed to save row to database.',
          });
          continue;
        }

        failedRows.push({
          rowNumber: item.sourceRow.rowNumber,
          company_name: item.sourceRow.company_name,
          mobile_number: item.sourceRow.mobile_number,
          reason: isDuplicateKeyError(singleErr)
            ? DUPLICATE_COMMERCIAL_LEAD_MESSAGE
            : isPermissionDeniedError(singleErr)
            ? 'Access Denied: You do not have permission to import Commercial entries.'
            : singleErr?.message || 'Failed to save row to database.',
        });
      }
    } catch {
      // Transport/offline fallback for this slice
      slice.forEach((item) => importedEntries.push(item.localEntry));
    }

    onProgress?.(Math.min(start + slice.length, rows.length), rows.length);
  }

  if (importedEntries.length > 0) {
    const existing = getLocalCommercialEntries(taskId);
    const importedIds = new Set(importedEntries.map((e) => e.id));
    const merged = [...importedEntries, ...existing.filter((e) => !importedIds.has(e.id))];
    saveLocalCommercialEntries(taskId, merged);
  }

  return { importedEntries, failedRows };
}
