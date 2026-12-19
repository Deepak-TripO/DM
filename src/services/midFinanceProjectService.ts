import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';

export type MidFinanceProjectStatus = 'Active' | 'Inactive';

export interface MidFinanceProject {
  id: string;
  task_id?: string;
  company_name: string;
  project_name: string;
  address?: string;
  mobile_number?: string;
  status?: MidFinanceProjectStatus;
  company_logo?: string;
  total_amount: number;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface MidFinancePaymentSchedule {
  id: string;
  project_id: string;
  title: string;
  date: string;
  amount: number;
  status: 'Pending' | 'Paid' | 'Overdue';
  payment_method?: string;
  payment_method_custom?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface MidFinanceDocument {
  id: string;
  project_id: string;
  name: string;
  file_type?: string;
  file_size?: number;
  file_data?: string;
  created_at: string;
}

export interface MidFinanceInvoice {
  id: string;
  project_id: string;
  name: string;
  invoice_number?: string;
  invoice_date?: string;
  amount?: number;
  file_type?: string;
  file_size?: number;
  file_data?: string;
  created_at: string;
}

export interface MidFinanceProjectExpense {
  id: string;
  project_id: string;
  title: string;
  category?: string;
  description?: string;
  date: string;
  amount: number;
  receipt_name?: string;
  receipt_url?: string;
  created_at: string;
  updated_at: string;
}

function isUUID(val?: string | null): boolean {
  return !!val && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);
}

// LocalStorage Keys for reliable offline/fallback storage
const STORAGE_KEY_PROJECTS = 'dm_mid_finance_projects';
const STORAGE_KEY_PROJECT_STATUSES = 'dm_mid_data_project_statuses';
const USER_SETTINGS_PROJECT_STATUS_KEY = 'mid_data_project_statuses';
const USER_SETTINGS_PROJECT_DETAILS_KEY = 'mid_data_project_details';
const STORAGE_KEY_PAYMENTS = 'dm_mid_finance_payments';
const STORAGE_KEY_DOCS = 'dm_mid_finance_documents';
const STORAGE_KEY_INVOICES = 'dm_mid_finance_invoices';
const STORAGE_KEY_EXPENSES = 'dm_mid_finance_expenses';

interface StoredProjectStatusEntry {
  status: MidFinanceProjectStatus;
  updated_at: string;
}

interface StoredProjectDetailsEntry {
  address?: string;
  mobile_number?: string;
  updated_at: string;
}

export interface UpdateMidFinanceProjectDetailsInput {
  company_name: string;
  project_name: string;
  address?: string;
  mobile_number?: string;
  company_logo?: string | null;
}

export function isValidMidProjectMobileNumber(value: string): boolean {
  const digitsOnly = value.replace(/\D/g, '');
  return digitsOnly.length >= 10 && digitsOnly.length <= 15;
}

export function normalizeProjectStatus(value?: unknown): MidFinanceProjectStatus {
  return value === 'Inactive' ? 'Inactive' : 'Active';
}

function getLocalStatusMap(): Record<string, StoredProjectStatusEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROJECT_STATUSES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function setLocalStatusMap(map: Record<string, StoredProjectStatusEntry>): void {
  try {
    localStorage.setItem(STORAGE_KEY_PROJECT_STATUSES, JSON.stringify(map));
  } catch {}
}

async function getRemoteProjectMetadata(): Promise<{
  statusMap: Record<string, StoredProjectStatusEntry>;
  detailsMap: Record<string, StoredProjectDetailsEntry>;
}> {
  try {
    const user = await getSessionUser();
    const uid = user?.id;
    if (!uid) return { statusMap: {}, detailsMap: {} };

    const { data: settingsRow, error } = await supabase
      .from('user_settings')
      .select('preferences')
      .eq('user_id', uid)
      .maybeSingle();

    if (error || !settingsRow) return { statusMap: {}, detailsMap: {} };
    const prefs = (settingsRow.preferences || {}) as Record<string, unknown>;
    const rawStatusMap = prefs[USER_SETTINGS_PROJECT_STATUS_KEY];
    const rawDetailsMap = prefs[USER_SETTINGS_PROJECT_DETAILS_KEY];
    return {
      statusMap:
        rawStatusMap && typeof rawStatusMap === 'object'
          ? (rawStatusMap as Record<string, StoredProjectStatusEntry>)
          : {},
      detailsMap:
        rawDetailsMap && typeof rawDetailsMap === 'object'
          ? (rawDetailsMap as Record<string, StoredProjectDetailsEntry>)
          : {},
    };
  } catch {
    return { statusMap: {}, detailsMap: {} };
  }
}

function pickProjectDetails(
  row: any,
  localProject: MidFinanceProject | undefined,
  remoteDetails: StoredProjectDetailsEntry | undefined
): { address?: string; mobile_number?: string } {
  let address = row?.address ?? localProject?.address;
  let mobileNumber = row?.mobile_number ?? localProject?.mobile_number;

  if (remoteDetails) {
    const localUpdatedAt = localProject?.updated_at || '';
    const remoteUpdatedAt = remoteDetails.updated_at || '';
    if (!localProject || remoteUpdatedAt >= localUpdatedAt) {
      address = row?.address ?? remoteDetails.address ?? localProject?.address;
      mobileNumber =
        row?.mobile_number ?? remoteDetails.mobile_number ?? localProject?.mobile_number;
    }
  }

  return {
    address,
    mobile_number: mobileNumber,
  };
}

function pickProjectStatus(
  projectId: string,
  rowStatus: unknown,
  localProject: MidFinanceProject | undefined,
  localStatusMap: Record<string, StoredProjectStatusEntry>,
  remoteStatusMap: Record<string, StoredProjectStatusEntry>
): MidFinanceProjectStatus {
  const localEntry = localStatusMap[projectId];
  const remoteEntry = remoteStatusMap[projectId];

  if (localEntry && remoteEntry) {
    const chosen =
      (remoteEntry.updated_at || '') >= (localEntry.updated_at || '')
        ? remoteEntry.status
        : localEntry.status;
    return normalizeProjectStatus(chosen);
  }
  if (remoteEntry) return normalizeProjectStatus(remoteEntry.status);
  if (localEntry) return normalizeProjectStatus(localEntry.status);
  if (localProject?.status) return normalizeProjectStatus(localProject.status);
  if (rowStatus !== undefined && rowStatus !== null) return normalizeProjectStatus(rowStatus);
  return 'Active';
}

function getLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setLocal<T>(key: string, data: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {}
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}

// ==========================================
// 1. PROJECT FOLDERS
// ==========================================

export async function getMidFinanceProjects(
  taskId?: string,
  search?: string
): Promise<MidFinanceProject[]> {
  const localProjects = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  const localProjectMap = new Map(localProjects.map((p) => [p.id, p]));
  const localStatusMap = getLocalStatusMap();

  try {
    let query = supabase
      .from('mid_finance_projects')
      .select('*')
      .order('created_at', { ascending: false });

    if (search && search.trim()) {
      const q = search.trim();
      query = query.or(`company_name.ilike.%${q}%,project_name.ilike.%${q}%`);
    }

    const [{ data, error }, remoteMeta] = await Promise.all([
      query,
      getRemoteProjectMetadata(),
    ]);
    const remoteStatusMap = remoteMeta.statusMap;
    const remoteDetailsMap = remoteMeta.detailsMap;
    if (error || !data) {
      return filterLocalProjects(search, localStatusMap, remoteStatusMap, remoteDetailsMap);
    }

    // Sync any newer remote statuses down to local cache
    const nextLocalStatusMap = { ...localStatusMap };
    let statusMapDirty = false;

    const merged = (data || []).map((row: any) => {
      const localProj = localProjectMap.get(row.id);
      const resolvedStatus = pickProjectStatus(
        row.id,
        row.status,
        localProj,
        localStatusMap,
        remoteStatusMap
      );
      const resolvedDetails = pickProjectDetails(
        row,
        localProj,
        remoteDetailsMap[row.id]
      );

      const remoteEntry = remoteStatusMap[row.id];
      const localEntry = localStatusMap[row.id];
      if (
        remoteEntry &&
        (!localEntry || (remoteEntry.updated_at || '') > (localEntry.updated_at || ''))
      ) {
        nextLocalStatusMap[row.id] = remoteEntry;
        statusMapDirty = true;
      }

      return {
        ...row,
        address: resolvedDetails.address,
        mobile_number: resolvedDetails.mobile_number,
        status: resolvedStatus,
        total_amount: Number(row.total_amount || 0),
      };
    }) as MidFinanceProject[];

    if (statusMapDirty) {
      setLocalStatusMap(nextLocalStatusMap);
    }

    return merged;
  } catch {
    return filterLocalProjects(search, localStatusMap, {}, {});
  }
}

function filterLocalProjects(
  search?: string,
  localStatusMap: Record<string, StoredProjectStatusEntry> = getLocalStatusMap(),
  remoteStatusMap: Record<string, StoredProjectStatusEntry> = {},
  remoteDetailsMap: Record<string, StoredProjectDetailsEntry> = {}
): MidFinanceProject[] {
  let list = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS).map((p) => {
    const resolvedDetails = pickProjectDetails(p, p, remoteDetailsMap[p.id]);
    return {
      ...p,
      address: resolvedDetails.address,
      mobile_number: resolvedDetails.mobile_number,
      status: pickProjectStatus(p.id, p.status, p, localStatusMap, remoteStatusMap),
    };
  });
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(
      (p) =>
        p.company_name.toLowerCase().includes(q) ||
        p.project_name.toLowerCase().includes(q)
    );
  }
  return list;
}

export async function getMidFinanceProjectById(
  id: string
): Promise<MidFinanceProject | null> {
  const localList = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  const localProj = localList.find((p) => p.id === id);
  const localStatusMap = getLocalStatusMap();

  if (isUUID(id)) {
    try {
      const [{ data, error }, remoteMeta] = await Promise.all([
        supabase.from('mid_finance_projects').select('*').eq('id', id).maybeSingle(),
        getRemoteProjectMetadata(),
      ]);
      const remoteStatusMap = remoteMeta.statusMap;
      const resolvedDetails = pickProjectDetails(data, localProj, remoteMeta.detailsMap[id]);

      if (!error && data) {
        return {
          ...data,
          address: resolvedDetails.address,
          mobile_number: resolvedDetails.mobile_number,
          status: pickProjectStatus(
            data.id,
            (data as any).status,
            localProj,
            localStatusMap,
            remoteStatusMap
          ),
          total_amount: Number(data.total_amount || 0),
        } as MidFinanceProject;
      }

      if (!localProj) return null;
      return {
        ...localProj,
        address: resolvedDetails.address,
        mobile_number: resolvedDetails.mobile_number,
        status: pickProjectStatus(localProj.id, localProj.status, localProj, localStatusMap, remoteStatusMap),
      };
    } catch {}
  }

  if (!localProj) return null;
  const remoteMeta = await getRemoteProjectMetadata();
  const resolvedDetails = pickProjectDetails(localProj, localProj, remoteMeta.detailsMap[id]);
  return {
    ...localProj,
    address: resolvedDetails.address,
    mobile_number: resolvedDetails.mobile_number,
    status: pickProjectStatus(localProj.id, localProj.status, localProj, localStatusMap, remoteMeta.statusMap),
  };
}

export async function createMidFinanceProject(data: {
  company_name: string;
  project_name: string;
  address?: string;
  mobile_number?: string;
  status?: MidFinanceProjectStatus;
  company_logo?: string;
  total_amount?: number;
  task_id?: string;
}): Promise<MidFinanceProject> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const sessionUser = await getSessionUser();
  const validTaskId = isUUID(data.task_id) ? data.task_id : null;
  const validCreatedBy = isUUID(sessionUser?.id) ? sessionUser?.id : null;
  const trimmedAddress = data.address?.trim() || undefined;
  const trimmedMobile = data.mobile_number?.trim() || undefined;
  const initialStatus = normalizeProjectStatus(data.status);

  const newProject: MidFinanceProject = {
    id: newId,
    task_id: data.task_id,
    company_name: data.company_name.trim(),
    project_name: data.project_name.trim(),
    address: trimmedAddress,
    mobile_number: trimmedMobile,
    status: initialStatus,
    company_logo: data.company_logo,
    total_amount: Number(data.total_amount || 0),
    created_by: sessionUser?.id,
    created_at: now,
    updated_at: now,
  };

  try {
    const { data: res, error } = await supabase
      .from('mid_finance_projects')
      .insert({
        id: newId,
        task_id: validTaskId,
        company_name: newProject.company_name,
        project_name: newProject.project_name,
        company_logo: newProject.company_logo,
        total_amount: newProject.total_amount,
        created_by: validCreatedBy,
      })
      .select('*')
      .single();

    if (error || !res) {
      saveLocalProject(newProject);
      return newProject;
    }

    const saved = {
      ...res,
      address: res.address ?? trimmedAddress,
      mobile_number: res.mobile_number ?? trimmedMobile,
      status: initialStatus,
      total_amount: Number(res.total_amount || 0),
    } as MidFinanceProject;
    saveLocalProject(saved);
    return saved;
  } catch {
    saveLocalProject(newProject);
    return newProject;
  }
}

function saveLocalProject(project: MidFinanceProject) {
  const current = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  const exists = current.some((p) => p.id === project.id);
  const updated = exists
    ? current.map((p) => (p.id === project.id ? project : p))
    : [project, ...current];
  setLocal(STORAGE_KEY_PROJECTS, updated);
}

/**
 * Updates the Active / Inactive status of a project record across local cache and user_settings
 * so it persists after page refreshes and re-authentication without mutating DB columns.
 */
export async function updateMidFinanceProjectStatus(
  projectId: string,
  status: MidFinanceProjectStatus
): Promise<MidFinanceProjectStatus> {
  const normalized = normalizeProjectStatus(status);
  const now = new Date().toISOString();

  const currentMap = getLocalStatusMap();
  const nextEntry: StoredProjectStatusEntry = { status: normalized, updated_at: now };
  const nextMap: Record<string, StoredProjectStatusEntry> = {
    ...currentMap,
    [projectId]: nextEntry,
  };
  setLocalStatusMap(nextMap);

  const currentProjects = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  if (currentProjects.some((p) => p.id === projectId)) {
    const updatedProjects = currentProjects.map((p) =>
      p.id === projectId ? { ...p, status: normalized, updated_at: now } : p
    );
    setLocal(STORAGE_KEY_PROJECTS, updatedProjects);
  }

  try {
    const sessionUser = await getSessionUser();
    const uid = sessionUser?.id;
    if (uid) {
      const { data: settingsRow } = await supabase
        .from('user_settings')
        .select('preferences')
        .eq('user_id', uid)
        .maybeSingle();

      const existingPrefs = (settingsRow?.preferences as Record<string, any>) || {};
      const existingStatusMap = (existingPrefs[USER_SETTINGS_PROJECT_STATUS_KEY] ||
        {}) as Record<string, StoredProjectStatusEntry>;

      const mergedStatusMap: Record<string, StoredProjectStatusEntry> = {
        ...existingStatusMap,
        ...nextMap,
        [projectId]: nextEntry,
      };

      await supabase.from('user_settings').upsert(
        {
          user_id: uid,
          preferences: {
            ...existingPrefs,
            [USER_SETTINGS_PROJECT_STATUS_KEY]: mergedStatusMap,
          },
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
    }
  } catch {
    // Local status cache already updated
  }

  return normalized;
}

export async function updateMidFinanceProjectTotalAmount(
  projectId: string,
  totalAmount: number
): Promise<void> {
  const now = new Date().toISOString();
  if (isUUID(projectId)) {
    try {
      await supabase
        .from('mid_finance_projects')
        .update({
          total_amount: totalAmount,
          updated_at: now,
        })
        .eq('id', projectId);
    } catch {}
  }

  const current = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  const updated = current.map((p) =>
    p.id === projectId
      ? { ...p, total_amount: totalAmount, updated_at: now }
      : p
  );
  setLocal(STORAGE_KEY_PROJECTS, updated);
}

/**
 * Updates an existing MID DATA project folder's editable metadata in-place by its unique
 * Project ID while preserving total_amount, status, and all linked child records.
 */
export async function updateMidFinanceProjectDetails(
  projectId: string,
  input: UpdateMidFinanceProjectDetailsInput
): Promise<MidFinanceProject> {
  const trimmedCompany = input.company_name.trim();
  const trimmedProject = input.project_name.trim();
  const trimmedAddress = input.address?.trim() || undefined;
  const trimmedMobile = input.mobile_number?.trim() || undefined;

  if (!trimmedCompany || !trimmedProject) {
    throw new Error('Company Name and Project Name are required.');
  }

  if (trimmedMobile && !isValidMidProjectMobileNumber(trimmedMobile)) {
    throw new Error('Please enter a valid 10–15 digit mobile number.');
  }

  const now = new Date().toISOString();
  const localList = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  const existingLocal = localList.find((p) => p.id === projectId);
  let remoteRow: Record<string, any> | null = null;

  if (isUUID(projectId)) {
    const dbPayload: Record<string, unknown> = {
      company_name: trimmedCompany,
      project_name: trimmedProject,
      updated_at: now,
    };
    if (input.company_logo !== undefined) {
      dbPayload.company_logo = input.company_logo;
    }

    const { data: res, error } = await supabase
      .from('mid_finance_projects')
      .update(dbPayload)
      .eq('id', projectId)
      .select('*')
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Failed to update project details.');
    }

    if (!res) {
      const { data: existingRemote, error: checkError } = await supabase
        .from('mid_finance_projects')
        .select('id')
        .eq('id', projectId)
        .maybeSingle();

      if (checkError) {
        throw new Error(checkError.message || 'Failed to verify project record.');
      }

      if (existingRemote) {
        throw new Error(
          'Permission denied: you do not have access to update this project record.'
        );
      }

      if (!existingLocal) {
        throw new Error('Project record not found.');
      }
    } else {
      remoteRow = res;
    }
  } else if (!existingLocal) {
    throw new Error('Project record not found.');
  }

  // Persist optional contact details in user_settings alongside local cache (no schema changes needed)
  try {
    const sessionUser = await getSessionUser();
    const uid = sessionUser?.id;
    if (uid) {
      const { data: settingsRow } = await supabase
        .from('user_settings')
        .select('preferences')
        .eq('user_id', uid)
        .maybeSingle();

      const existingPrefs = (settingsRow?.preferences as Record<string, any>) || {};
      const existingDetailsMap = (existingPrefs[USER_SETTINGS_PROJECT_DETAILS_KEY] ||
        {}) as Record<string, StoredProjectDetailsEntry>;

      await supabase.from('user_settings').upsert(
        {
          user_id: uid,
          preferences: {
            ...existingPrefs,
            [USER_SETTINGS_PROJECT_DETAILS_KEY]: {
              ...existingDetailsMap,
              [projectId]: {
                address: trimmedAddress,
                mobile_number: trimmedMobile,
                updated_at: now,
              },
            },
          },
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
    }
  } catch {
    // Local project cache below still preserves edited contact fields
  }

  const localStatusMap = getLocalStatusMap();
  const savedProject: MidFinanceProject = {
    ...(existingLocal || {}),
    ...(remoteRow || {}),
    id: projectId,
    task_id: remoteRow?.task_id ?? existingLocal?.task_id,
    company_name: remoteRow?.company_name ?? trimmedCompany,
    project_name: remoteRow?.project_name ?? trimmedProject,
    address: trimmedAddress,
    mobile_number: trimmedMobile,
    status: pickProjectStatus(
      projectId,
      (remoteRow as any)?.status,
      existingLocal,
      localStatusMap,
      {}
    ),
    company_logo:
      input.company_logo === null
        ? undefined
        : (remoteRow?.company_logo ?? input.company_logo ?? existingLocal?.company_logo),
    total_amount: Number(remoteRow?.total_amount ?? existingLocal?.total_amount ?? 0),
    created_by: remoteRow?.created_by ?? existingLocal?.created_by,
    created_at: remoteRow?.created_at ?? existingLocal?.created_at ?? now,
    updated_at: remoteRow?.updated_at ?? now,
  };

  saveLocalProject(savedProject);
  return savedProject;
}

export async function deleteMidFinanceProject(projectId: string): Promise<void> {
  if (isUUID(projectId)) {
    try {
      await supabase.from('mid_finance_projects').delete().eq('id', projectId);
    } catch {}
  }

  const current = getLocal<MidFinanceProject>(STORAGE_KEY_PROJECTS);
  setLocal(
    STORAGE_KEY_PROJECTS,
    current.filter((p) => p.id !== projectId)
  );

  // Clean local child records
  setLocal(
    STORAGE_KEY_PAYMENTS,
    getLocal<MidFinancePaymentSchedule>(STORAGE_KEY_PAYMENTS).filter(
      (p) => p.project_id !== projectId
    )
  );
  setLocal(
    STORAGE_KEY_DOCS,
    getLocal<MidFinanceDocument>(STORAGE_KEY_DOCS).filter(
      (d) => d.project_id !== projectId
    )
  );
  setLocal(
    STORAGE_KEY_INVOICES,
    getLocal<MidFinanceInvoice>(STORAGE_KEY_INVOICES).filter(
      (i) => i.project_id !== projectId
    )
  );
  setLocal(
    STORAGE_KEY_EXPENSES,
    getLocal<MidFinanceProjectExpense>(STORAGE_KEY_EXPENSES).filter(
      (e) => e.project_id !== projectId
    )
  );
}

// ==========================================
// 2. PAYMENT SCHEDULES
// ==========================================

export async function getMidFinancePaymentSchedules(
  projectId: string
): Promise<MidFinancePaymentSchedule[]> {
  const localList = getLocal<MidFinancePaymentSchedule>(STORAGE_KEY_PAYMENTS);
  const localMap = new Map(localList.map((l) => [l.id, l]));

  if (isUUID(projectId)) {
    try {
      const { data, error } = await supabase
        .from('mid_finance_payment_schedules')
        .select('*')
        .eq('project_id', projectId)
        .order('date', { ascending: true });

      if (!error && data) {
        const remoteList = (data || []).map((row: any) => {
          const local = localMap.get(row.id);
          return {
            ...row,
            amount: Number(row.amount || 0),
            payment_method: row.payment_method || local?.payment_method || undefined,
            payment_method_custom: row.payment_method_custom || local?.payment_method_custom || undefined,
          };
        }) as MidFinancePaymentSchedule[];

        const remoteIds = new Set(remoteList.map((r) => r.id));
        const extraLocal = localList.filter((p) => p.project_id === projectId && !remoteIds.has(p.id));
        return [...remoteList, ...extraLocal];
      }
    } catch {}
  }

  return localList.filter((p) => p.project_id === projectId);
}

export async function createMidFinancePaymentSchedule(
  data: Omit<MidFinancePaymentSchedule, 'id' | 'created_at' | 'updated_at'>
): Promise<MidFinancePaymentSchedule> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();

  const newSchedule: MidFinancePaymentSchedule = {
    ...data,
    id: newId,
    amount: Number(data.amount || 0),
    payment_method: data.payment_method || undefined,
    payment_method_custom: data.payment_method_custom || undefined,
    created_at: now,
    updated_at: now,
  };

  try {
    let { data: res, error } = await supabase
      .from('mid_finance_payment_schedules')
      .insert({
        id: newId,
        project_id: data.project_id,
        title: data.title.trim(),
        date: data.date,
        amount: newSchedule.amount,
        status: data.status,
        payment_method: data.payment_method || null,
        payment_method_custom: data.payment_method_custom || null,
        notes: data.notes?.trim() || null,
      })
      .select('*')
      .single();

    if (error && (error.code === '42703' || error.message?.includes('column'))) {
      const fallback = await supabase
        .from('mid_finance_payment_schedules')
        .insert({
          id: newId,
          project_id: data.project_id,
          title: data.title.trim(),
          date: data.date,
          amount: newSchedule.amount,
          status: data.status,
          notes: data.notes?.trim() || null,
        })
        .select('*')
        .single();
      res = fallback.data;
      error = fallback.error;
    }

    if (!error && res) {
      const saved = {
        ...res,
        amount: Number(res.amount || 0),
        payment_method: res.payment_method || newSchedule.payment_method,
        payment_method_custom: res.payment_method_custom || newSchedule.payment_method_custom,
      };
      saveLocalPayment(saved);
      return saved;
    }
  } catch {}

  saveLocalPayment(newSchedule);
  return newSchedule;
}

function saveLocalPayment(payment: MidFinancePaymentSchedule) {
  const current = getLocal<MidFinancePaymentSchedule>(STORAGE_KEY_PAYMENTS);
  const exists = current.some((p) => p.id === payment.id);
  const updated = exists
    ? current.map((p) => (p.id === payment.id ? payment : p))
    : [...current, payment];
  setLocal(STORAGE_KEY_PAYMENTS, updated);
}

export async function updateMidFinancePaymentSchedule(
  id: string,
  updates: Partial<MidFinancePaymentSchedule>
): Promise<void> {
  const now = new Date().toISOString();
  try {
    let { error } = await supabase
      .from('mid_finance_payment_schedules')
      .update({
        ...updates,
        updated_at: now,
      })
      .eq('id', id);

    if (error && (error.code === '42703' || error.message?.includes('column'))) {
      const safeUpdates = { ...updates };
      delete (safeUpdates as any).payment_method;
      delete (safeUpdates as any).payment_method_custom;
      await supabase
        .from('mid_finance_payment_schedules')
        .update({
          ...safeUpdates,
          updated_at: now,
        })
        .eq('id', id);
    }
  } catch {}

  const current = getLocal<MidFinancePaymentSchedule>(STORAGE_KEY_PAYMENTS);
  const updated = current.map((p) =>
    p.id === id ? { ...p, ...updates, updated_at: now } : p
  );
  setLocal(STORAGE_KEY_PAYMENTS, updated);
}

export async function deleteMidFinancePaymentSchedule(
  id: string,
  projectId: string
): Promise<void> {
  try {
    await supabase
      .from('mid_finance_payment_schedules')
      .delete()
      .eq('id', id);
  } catch {}

  const current = getLocal<MidFinancePaymentSchedule>(STORAGE_KEY_PAYMENTS);
  setLocal(
    STORAGE_KEY_PAYMENTS,
    current.filter((p) => p.id !== id)
  );
}

// ==========================================
// 3. PROJECT DOCUMENTS
// ==========================================

export async function getMidFinanceDocuments(
  projectId: string
): Promise<MidFinanceDocument[]> {
  try {
    const { data, error } = await supabase
      .from('mid_finance_project_documents')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      return data as MidFinanceDocument[];
    }
  } catch {}

  const localList = getLocal<MidFinanceDocument>(STORAGE_KEY_DOCS);
  return localList.filter((d) => d.project_id === projectId);
}

export async function uploadMidFinanceDocument(
  projectId: string,
  file: File
): Promise<MidFinanceDocument> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const fileData = await fileToBase64(file);

  const newDoc: MidFinanceDocument = {
    id: newId,
    project_id: projectId,
    name: file.name,
    file_type: file.type || file.name.split('.').pop() || 'file',
    file_size: file.size,
    file_data: fileData,
    created_at: now,
  };

  try {
    const { data: res, error } = await supabase
      .from('mid_finance_project_documents')
      .insert({
        id: newId,
        project_id: projectId,
        name: newDoc.name,
        file_type: newDoc.file_type,
        file_size: newDoc.file_size,
        file_data: newDoc.file_data,
      })
      .select('*')
      .single();

    if (!error && res) {
      saveLocalDoc(res);
      return res;
    }
  } catch {}

  saveLocalDoc(newDoc);
  return newDoc;
}

function saveLocalDoc(doc: MidFinanceDocument) {
  const current = getLocal<MidFinanceDocument>(STORAGE_KEY_DOCS);
  setLocal(STORAGE_KEY_DOCS, [doc, ...current]);
}

export async function deleteMidFinanceDocument(
  id: string,
  projectId: string
): Promise<void> {
  try {
    await supabase
      .from('mid_finance_project_documents')
      .delete()
      .eq('id', id);
  } catch {}

  const current = getLocal<MidFinanceDocument>(STORAGE_KEY_DOCS);
  setLocal(
    STORAGE_KEY_DOCS,
    current.filter((d) => d.id !== id)
  );
}

// ==========================================
// 4. PROJECT INVOICES
// ==========================================

export async function getMidFinanceInvoices(
  projectId: string
): Promise<MidFinanceInvoice[]> {
  try {
    const { data, error } = await supabase
      .from('mid_finance_project_invoices')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      return (data || []).map((row: any) => ({
        ...row,
        amount: Number(row.amount || 0),
      })) as MidFinanceInvoice[];
    }
  } catch {}

  const localList = getLocal<MidFinanceInvoice>(STORAGE_KEY_INVOICES);
  return localList.filter((i) => i.project_id === projectId);
}

export async function uploadMidFinanceInvoice(
  projectId: string,
  file: File,
  meta?: { invoice_number?: string; invoice_date?: string; amount?: number }
): Promise<MidFinanceInvoice> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const fileData = await fileToBase64(file);

  const newInvoice: MidFinanceInvoice = {
    id: newId,
    project_id: projectId,
    name: file.name,
    invoice_number: meta?.invoice_number?.trim() || undefined,
    invoice_date: meta?.invoice_date || now.split('T')[0],
    amount: Number(meta?.amount || 0),
    file_type: file.type || file.name.split('.').pop() || 'pdf',
    file_size: file.size,
    file_data: fileData,
    created_at: now,
  };

  try {
    const { data: res, error } = await supabase
      .from('mid_finance_project_invoices')
      .insert({
        id: newId,
        project_id: projectId,
        name: newInvoice.name,
        invoice_number: newInvoice.invoice_number || null,
        invoice_date: newInvoice.invoice_date,
        amount: newInvoice.amount,
        file_type: newInvoice.file_type,
        file_size: newInvoice.file_size,
        file_data: newInvoice.file_data,
      })
      .select('*')
      .single();

    if (!error && res) {
      const saved = { ...res, amount: Number(res.amount || 0) };
      saveLocalInvoice(saved);
      return saved;
    }
  } catch {}

  saveLocalInvoice(newInvoice);
  return newInvoice;
}

function saveLocalInvoice(invoice: MidFinanceInvoice) {
  const current = getLocal<MidFinanceInvoice>(STORAGE_KEY_INVOICES);
  setLocal(STORAGE_KEY_INVOICES, [invoice, ...current]);
}

export async function deleteMidFinanceInvoice(
  id: string,
  projectId: string
): Promise<void> {
  try {
    await supabase
      .from('mid_finance_project_invoices')
      .delete()
      .eq('id', id);
  } catch {}

  const current = getLocal<MidFinanceInvoice>(STORAGE_KEY_INVOICES);
  setLocal(
    STORAGE_KEY_INVOICES,
    current.filter((i) => i.id !== id)
  );
}

// ==========================================
// 5. PROJECT EXPENSES
// ==========================================

export async function getMidFinanceProjectExpenses(
  projectId: string
): Promise<MidFinanceProjectExpense[]> {
  try {
    const { data, error } = await supabase
      .from('mid_finance_project_expenses')
      .select('*')
      .eq('project_id', projectId)
      .order('date', { ascending: false });

    if (!error && data) {
      return (data || []).map((row: any) => ({
        ...row,
        amount: Number(row.amount || 0),
      })) as MidFinanceProjectExpense[];
    }
  } catch {}

  const localList = getLocal<MidFinanceProjectExpense>(STORAGE_KEY_EXPENSES);
  return localList.filter((e) => e.project_id === projectId);
}

export async function createMidFinanceProjectExpense(
  data: Omit<MidFinanceProjectExpense, 'id' | 'created_at' | 'updated_at'>,
  receiptFile?: File
): Promise<MidFinanceProjectExpense> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();

  let receiptUrl: string | undefined = undefined;
  let receiptName: string | undefined = undefined;

  if (receiptFile) {
    receiptUrl = await fileToBase64(receiptFile);
    receiptName = receiptFile.name;
  }

  const newExpense: MidFinanceProjectExpense = {
    ...data,
    id: newId,
    amount: Number(data.amount || 0),
    receipt_name: receiptName || data.receipt_name,
    receipt_url: receiptUrl || data.receipt_url,
    created_at: now,
    updated_at: now,
  };

  try {
    const { data: res, error } = await supabase
      .from('mid_finance_project_expenses')
      .insert({
        id: newId,
        project_id: data.project_id,
        title: data.title.trim(),
        category: (data.category || 'General').trim(),
        description: data.description?.trim() || null,
        date: data.date,
        amount: newExpense.amount,
        receipt_name: newExpense.receipt_name,
        receipt_url: newExpense.receipt_url,
      })
      .select('*')
      .single();

    if (!error && res) {
      const saved = { ...res, amount: Number(res.amount || 0) };
      saveLocalExpense(saved);
      return saved;
    }
  } catch {}

  saveLocalExpense(newExpense);
  return newExpense;
}

function saveLocalExpense(expense: MidFinanceProjectExpense) {
  const current = getLocal<MidFinanceProjectExpense>(STORAGE_KEY_EXPENSES);
  const exists = current.some((e) => e.id === expense.id);
  const updated = exists
    ? current.map((e) => (e.id === expense.id ? expense : e))
    : [expense, ...current];
  setLocal(STORAGE_KEY_EXPENSES, updated);
}

export async function updateMidFinanceProjectExpense(
  id: string,
  updates: Partial<MidFinanceProjectExpense>,
  newReceiptFile?: File
): Promise<void> {
  const now = new Date().toISOString();
  let receiptUrl = updates.receipt_url;
  let receiptName = updates.receipt_name;

  if (newReceiptFile) {
    receiptUrl = await fileToBase64(newReceiptFile);
    receiptName = newReceiptFile.name;
  }

  const payload: any = {
    ...updates,
    updated_at: now,
  };
  if (receiptUrl !== undefined) payload.receipt_url = receiptUrl;
  if (receiptName !== undefined) payload.receipt_name = receiptName;

  try {
    await supabase
      .from('mid_finance_project_expenses')
      .update(payload)
      .eq('id', id);
  } catch {}

  const current = getLocal<MidFinanceProjectExpense>(STORAGE_KEY_EXPENSES);
  const updated = current.map((e) =>
    e.id === id ? { ...e, ...payload, updated_at: now } : e
  );
  setLocal(STORAGE_KEY_EXPENSES, updated);
}

export async function deleteMidFinanceProjectExpense(
  id: string,
  projectId: string
): Promise<void> {
  try {
    await supabase
      .from('mid_finance_project_expenses')
      .delete()
      .eq('id', id);
  } catch {}

  const current = getLocal<MidFinanceProjectExpense>(STORAGE_KEY_EXPENSES);
  setLocal(
    STORAGE_KEY_EXPENSES,
    current.filter((e) => e.id !== id)
  );
}
