import { supabase } from '@/lib/supabase/client';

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
      const localEntries = getLocalEntries(taskId).map(normalizeEntry);
      const localMap = new Map(localEntries.map((e) => [e.id, e]));

      const merged = (data as ProjectLeadEntry[])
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
  } catch {
    // Fall back to localStorage when table/network is unavailable
  }

  return getLocalEntries(taskId)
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

      if (!fallbackErr && fallbackData) {
        const normalized = normalizeEntry(fallbackData as ProjectLeadEntry);
        const updatedLocal = getLocalEntries(taskId).map((e) =>
          e.id === newEntry.id ? normalized : e
        );
        saveLocalEntries(taskId, updatedLocal);
        return normalized;
      }
    }
  } catch {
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

      await supabase
        .from('project_lead_entries')
        .update(fallbackUpdates)
        .eq('id', entryId);
    }
  } catch {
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
    await supabase
      .from('project_lead_entries')
      .update({ deleted_at: now, updated_at: now })
      .eq('id', entryId);
  } catch {
    // Local persistence already marked deleted
  }
}
