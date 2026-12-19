import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';
import { getLocalUserFinanceAccessMap } from '@/services/adminService';

export interface FinanceEntry {
  id: string;
  task_id: string;
  date: string;
  item: string;
  category: string;
  description: string;
  person: string;
  amount: number;
  elumugam_amount?: number | null;
  deepak_amount?: number | null;
  mid_amount?: number | null;
  is_deleted?: boolean;
  deleted_at?: string | null;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export const FINANCE_PERSON_ROLES = [
  'Deepak',
  'Elumugam',
  'MID',
  'Deepak + MID',
  'Elumugam + MID',
  'Elumugam+Deepak',
] as const;

export interface FinanceExpenseSummary {
  deepakTotal: number;
  elumugamTotal: number;
  midTotal: number;
  deepakMidTotal: number;
  elumugamMidTotal: number;
  overallTotal: number;
}

/**
 * Aggregates Finance expense totals separately per component (Deepak, Elumugam, MID)
 * plus combined role subtotals (Deepak + MID Total, Elumugam + MID Total) without double counting.
 */
export function calculateFinanceExpenseSummary(entries: FinanceEntry[]): FinanceExpenseSummary {
  let deepak = 0;
  let elumugam = 0;
  let mid = 0;
  let deepakMid = 0;
  let elumugamMid = 0;

  entries.forEach((entry) => {
    const amt = Number(entry.amount) || 0;
    const p = (entry.person || '').trim();

    if (p === 'MID') {
      const mComp = entry.mid_amount != null ? Number(entry.mid_amount) || 0 : amt;
      mid += mComp;
    } else if (p === 'Deepak + MID') {
      const dComp = entry.deepak_amount != null ? Number(entry.deepak_amount) || 0 : 0;
      const mComp =
        entry.mid_amount != null
          ? Number(entry.mid_amount) || 0
          : Math.max(0, Number((amt - dComp).toFixed(2)));
      deepak += dComp;
      mid += mComp;
      deepakMid += dComp + mComp;
    } else if (p === 'Elumugam + MID') {
      const eComp = entry.elumugam_amount != null ? Number(entry.elumugam_amount) || 0 : 0;
      const mComp =
        entry.mid_amount != null
          ? Number(entry.mid_amount) || 0
          : Math.max(0, Number((amt - eComp).toFixed(2)));
      elumugam += eComp;
      mid += mComp;
      elumugamMid += eComp + mComp;
    } else if (entry.deepak_amount != null || entry.elumugam_amount != null) {
      deepak += Number(entry.deepak_amount) || 0;
      elumugam += Number(entry.elumugam_amount) || 0;
    } else if (p === 'Deepak') {
      deepak += amt;
    } else if (p === 'Elumugam') {
      elumugam += amt;
    } else if (p === 'Elumugam+Deepak' || p === 'Elumugam + Deepak') {
      deepak += amt / 2;
      elumugam += amt / 2;
    }
  });

  return {
    deepakTotal: deepak,
    elumugamTotal: elumugam,
    midTotal: mid,
    deepakMidTotal: deepakMid,
    elumugamMidTotal: elumugamMid,
    overallTotal: deepak + elumugam + mid,
  };
}

export const DEFAULT_FINANCE_CATEGORIES = [
  'Software',
  'Document',
  'ID Card',
  'Seal',
  'PAN',
];

export const DEFAULT_CATEGORY_ITEMS: Record<string, string[]> = {
  Software: [
    'Renewal (KVM1) VPS',
    'Organisation Gmail',
    'Supabase',
    'Claude',
  ],
  Document: ['Agreement', 'Invoice', 'Report'],
  'ID Card': ['Employee ID', 'Company ID'],
  Seal: ['Company Seal', 'Office Seal'],
  PAN: ['PAN Document'],
};

export const ITEM_NAME_MAPPINGS: Record<string, string> = {
  'Microsoft 365': 'Renewal (KVM1) VPS',
  Adobe: 'Organisation Gmail',
  Antivirus: 'Supabase',
  'Cloud Storage': 'Claude',
};

export function mapLegacyItemName(name: string): string {
  return ITEM_NAME_MAPPINGS[name] || name;
}

const CATEGORIES_STORAGE_KEY = 'dm_finance_categories';
const ITEMS_STORAGE_KEY = 'dm_finance_items';

export async function getFinanceCategories(): Promise<string[]> {
  try {
    const stored = localStorage.getItem(CATEGORIES_STORAGE_KEY);
    const custom: string[] = stored ? JSON.parse(stored) : [];
    
    // Combine defaults and custom categories uniquely
    const all = Array.from(new Set([...DEFAULT_FINANCE_CATEGORIES, ...custom]));
    return all;
  } catch {
    return DEFAULT_FINANCE_CATEGORIES;
  }
}

export async function addFinanceCategory(name: string): Promise<string[]> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Category name cannot be empty');
  }

  const existing = await getFinanceCategories();
  const isDuplicate = existing.some(
    (c) => c.toLowerCase() === trimmed.toLowerCase()
  );

  if (isDuplicate) {
    throw new Error('Category already exists.');
  }

  try {
    const stored = localStorage.getItem(CATEGORIES_STORAGE_KEY);
    const custom: string[] = stored ? JSON.parse(stored) : [];
    const updatedCustom = [...custom, trimmed];
    localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(updatedCustom));

    return Array.from(new Set([...DEFAULT_FINANCE_CATEGORIES, ...updatedCustom]));
  } catch {
    return [...existing, trimmed];
  }
}

export async function deleteFinanceCategory(categoryName: string): Promise<string[]> {
  try {
    const stored = localStorage.getItem(CATEGORIES_STORAGE_KEY);
    const custom: string[] = stored ? JSON.parse(stored) : [];
    const updatedCustom = custom.filter(
      (c) => c.toLowerCase() !== categoryName.toLowerCase()
    );
    localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(updatedCustom));
    return Array.from(new Set([...DEFAULT_FINANCE_CATEGORIES.filter(c => c !== categoryName), ...updatedCustom]));
  } catch {
    return DEFAULT_FINANCE_CATEGORIES;
  }
}

export async function getFinanceItems(category: string): Promise<string[]> {
  if (!category) return [];
  try {
    const stored = localStorage.getItem(ITEMS_STORAGE_KEY);
    const customMap: Record<string, string[]> = stored ? JSON.parse(stored) : {};
    const defaults = DEFAULT_CATEGORY_ITEMS[category] || [];
    const custom = customMap[category] || [];
    return Array.from(new Set([...defaults, ...custom]));
  } catch {
    return DEFAULT_CATEGORY_ITEMS[category] || [];
  }
}

export async function addFinanceItem(category: string, itemName: string): Promise<string[]> {
  const trimmed = itemName.trim();
  if (!trimmed) {
    throw new Error('Item name cannot be empty');
  }
  if (!category) {
    throw new Error('Category must be selected');
  }

  const existing = await getFinanceItems(category);
  const isDuplicate = existing.some((i) => i.toLowerCase() === trimmed.toLowerCase());
  if (isDuplicate) {
    throw new Error('Item already exists in this category.');
  }

  try {
    const stored = localStorage.getItem(ITEMS_STORAGE_KEY);
    const customMap: Record<string, string[]> = stored ? JSON.parse(stored) : {};
    const categoryCustom = customMap[category] || [];
    const updatedCustom = [...categoryCustom, trimmed];
    customMap[category] = updatedCustom;
    localStorage.setItem(ITEMS_STORAGE_KEY, JSON.stringify(customMap));

    const defaults = DEFAULT_CATEGORY_ITEMS[category] || [];
    return Array.from(new Set([...defaults, ...updatedCustom]));
  } catch {
    return [...existing, trimmed];
  }
}

export async function deleteFinanceItem(category: string, itemName: string): Promise<string[]> {
  try {
    const stored = localStorage.getItem(ITEMS_STORAGE_KEY);
    const customMap: Record<string, string[]> = stored ? JSON.parse(stored) : {};
    const categoryCustom = customMap[category] || [];
    const updatedCustom = categoryCustom.filter((i) => i !== itemName);
    customMap[category] = updatedCustom;
    localStorage.setItem(ITEMS_STORAGE_KEY, JSON.stringify(customMap));

    const defaults = (DEFAULT_CATEGORY_ITEMS[category] || []).filter((i) => i !== itemName);
    return Array.from(new Set([...defaults, ...updatedCustom]));
  } catch {
    return (DEFAULT_CATEGORY_ITEMS[category] || []).filter((i) => i !== itemName);
  }
}

const ENTRIES_STORAGE_KEY = 'dm_finance_entries_data';
const MID_AMOUNTS_STORAGE_KEY = 'dm_finance_mid_amounts';
const USER_SETTINGS_FINANCE_MID_KEY = 'finance_entry_mid_amounts';

function getLocalMidAmountMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(MID_AMOUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function setLocalMidAmountMap(map: Record<string, number>): void {
  try {
    localStorage.setItem(MID_AMOUNTS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

async function getRemoteMidAmountMap(): Promise<Record<string, number>> {
  try {
    const user = await getSessionUser();
    if (!user) return {};
    const { data: settingsRow } = await supabase
      .from('user_settings')
      .select('preferences')
      .eq('user_id', user.id)
      .maybeSingle();
    const prefs = (settingsRow?.preferences || {}) as Record<string, unknown>;
    const rawMap = prefs[USER_SETTINGS_FINANCE_MID_KEY];
    return rawMap && typeof rawMap === 'object' ? (rawMap as Record<string, number>) : {};
  } catch {
    return {};
  }
}

async function syncMidAmountBackup(entryId: string, midAmount: number | null | undefined): Promise<void> {
  const localMap = getLocalMidAmountMap();
  if (midAmount != null) {
    localMap[entryId] = Number(midAmount);
  } else {
    delete localMap[entryId];
  }
  setLocalMidAmountMap(localMap);

  try {
    const user = await getSessionUser();
    if (!user) return;
    const { data: settingsRow } = await supabase
      .from('user_settings')
      .select('preferences')
      .eq('user_id', user.id)
      .maybeSingle();
    const existingPrefs = (settingsRow?.preferences as Record<string, any>) || {};
    const existingMidMap = {
      ...((existingPrefs[USER_SETTINGS_FINANCE_MID_KEY] || {}) as Record<string, number>),
    };
    if (midAmount != null) {
      existingMidMap[entryId] = Number(midAmount);
    } else {
      delete existingMidMap[entryId];
    }

    await supabase.from('user_settings').upsert(
      {
        user_id: user.id,
        preferences: {
          ...existingPrefs,
          [USER_SETTINGS_FINANCE_MID_KEY]: existingMidMap,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  } catch {
    // Local map already updated
  }
}

function normalizeFinanceEntry(row: any, midMap: Record<string, number> = {}): FinanceEntry {
  const p = (row.person || '').trim();
  const totalAmt = Number(row.amount || 0);
  const dAmt = row.deepak_amount != null ? Number(row.deepak_amount) : null;
  const eAmt = row.elumugam_amount != null ? Number(row.elumugam_amount) : null;

  let mAmt: number | null =
    row.mid_amount != null
      ? Number(row.mid_amount)
      : midMap[row.id] != null
        ? Number(midMap[row.id])
        : null;

  if (mAmt == null) {
    if (p === 'MID') {
      mAmt = totalAmt;
    } else if (p === 'Deepak + MID') {
      mAmt = dAmt != null ? Math.max(0, Number((totalAmt - dAmt).toFixed(2))) : totalAmt;
    } else if (p === 'Elumugam + MID') {
      mAmt = eAmt != null ? Math.max(0, Number((totalAmt - eAmt).toFixed(2))) : totalAmt;
    }
  }

  return {
    ...row,
    item: mapLegacyItemName(row.item),
    amount: totalAmt,
    elumugam_amount: eAmt,
    deepak_amount: dAmt,
    mid_amount: mAmt,
  } as FinanceEntry;
}

function loadStoredFinanceEntries(): FinanceEntry[] {
  try {
    const stored = localStorage.getItem(ENTRIES_STORAGE_KEY);
    if (stored) return JSON.parse(stored);
  } catch {}
  return [];
}

let memoryFinanceEntries: FinanceEntry[] = loadStoredFinanceEntries();

function saveMemoryEntries() {
  try {
    localStorage.setItem(ENTRIES_STORAGE_KEY, JSON.stringify(memoryFinanceEntries));
  } catch {}
}

function isUUID(val: string): boolean {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);
}

export async function getFinanceEntries(
  taskId: string,
  search?: string,
  categoryFilter?: string
): Promise<FinanceEntry[]> {
  const user = await getSessionUser();
  if (!user) return [];

  // Data Security Check: Verify user is Admin or explicitly authorized for Finance in task_access
  let isAuthorized = false;
  if (user.email?.toLowerCase() === 'admin@dm.com') {
    isAuthorized = true;
  } else {
    try {
      const { data: rpcAdmin } = await supabase.rpc('is_admin', { uid: user.id });
      if (rpcAdmin === true) {
        isAuthorized = true;
      } else {
        const { data: accessRows } = await supabase
          .from('task_access')
          .select('task_id')
          .eq('user_id', user.id);

        if (accessRows && accessRows.length > 0) {
          const { data: financeFolder } = await supabase
            .from('folders')
            .select('id')
            .ilike('name', 'finance')
            .is('parent_id', null)
            .is('deleted_at', null)
            .maybeSingle();

          if (financeFolder && accessRows.some((a: any) => a.task_id === financeFolder.id)) {
            isAuthorized = true;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  if (!isAuthorized) {
    console.warn('Blocked unauthorized request for Finance data.');
    return [];
  }

  try {
    let query = supabase
      .from('finance_entries')
      .select('*')
      .order('date', { ascending: false });

    if (taskId && isUUID(taskId)) {
      query = query.or(`task_id.eq.${taskId},task_id.is.null`);
    }

    if (categoryFilter && categoryFilter !== 'All') {
      query = query.eq('category', categoryFilter);
    }

    if (search) {
      query = query.or(
        `item.ilike.%${search}%,description.ilike.%${search}%,person.ilike.%${search}%,category.ilike.%${search}%`
      );
    }

    const [{ data, error }, remoteMidMap] = await Promise.all([
      query,
      getRemoteMidAmountMap(),
    ]);

    if (error) {
      console.error('Database query error in getFinanceEntries:', error);
      return filterMemoryEntries(taskId, search, categoryFilter);
    }

    if (!data) {
      return filterMemoryEntries(taskId, search, categoryFilter);
    }

    const activeRows = (data || []).filter((row: any) => !row.is_deleted);
    const localMidMap = getLocalMidAmountMap();
    const combinedMidMap = { ...remoteMidMap, ...localMidMap };

    return activeRows.map((row: any) => normalizeFinanceEntry(row, combinedMidMap));
  } catch (err) {
    console.error('Unexpected error fetching finance entries:', err);
    return filterMemoryEntries(taskId, search, categoryFilter);
  }
}

function filterMemoryEntries(
  taskId: string,
  search?: string,
  categoryFilter?: string
): FinanceEntry[] {
  const localMidMap = getLocalMidAmountMap();
  let list = memoryFinanceEntries
    .filter((e) => !e.is_deleted)
    .map((e) => normalizeFinanceEntry(e, localMidMap));

  if (taskId && isUUID(taskId)) {
    list = list.filter(
      (e) => !e.task_id || e.task_id === taskId
    );
  }

  if (categoryFilter && categoryFilter !== 'All') {
    list = list.filter((e) => e.category === categoryFilter);
  }

  if (search) {
    const q = search.toLowerCase();
    list = list.filter(
      (e) =>
        e.item.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.person.toLowerCase().includes(q) ||
        (e.description && e.description.toLowerCase().includes(q)) ||
        e.date.includes(q)
    );
  }

  return list;
}

export async function createFinanceEntry(
  entry: Omit<FinanceEntry, 'id' | 'created_at' | 'updated_at'>
): Promise<FinanceEntry> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const user = await getSessionUser();
  const createdBy = entry.created_by || user?.id || 'anonymous';
  const targetTaskId = isUUID(entry.task_id) ? entry.task_id : null;

  // Server-side / Service-level check: Verify admin permission or user finance entry lock
  if (user) {
    const isDefaultAdmin = user.email?.toLowerCase() === 'admin@dm.com';
    if (!isDefaultAdmin) {
      const { data: rpcAdmin, error: rpcErr } = await supabase.rpc('is_admin', { uid: user.id });
      const isRpcNonAdmin = !rpcErr && rpcAdmin === false;
      let isAdmin = !rpcErr && rpcAdmin === true;

      if (rpcErr) {
        const { data: adminData } = await supabase
          .from('admin_users')
          .select('user_id')
          .eq('user_id', user.id)
          .maybeSingle();
        isAdmin = Boolean(adminData);
      }

      if (isRpcNonAdmin || !isAdmin) {
        // Check if user finance_entry_access is locked (Supabase DB or local storage)
        let isLocked = false;
        try {
          const { data: permData, error: permError } = await supabase
            .from('user_permissions')
            .select('finance_entry_access')
            .eq('user_id', user.id)
            .maybeSingle();

          if (!permError && permData) {
            isLocked = permData.finance_entry_access === 'locked';
          } else {
            const localMap = getLocalUserFinanceAccessMap();
            isLocked = localMap[user.id] === 'locked';
          }
        } catch {
          const localMap = getLocalUserFinanceAccessMap();
          isLocked = localMap[user.id] === 'locked';
        }

        if (isLocked) {
          throw new Error('Finance entry access is locked by administrator.');
        }
      }
    }
  }

  const newRecord: FinanceEntry = {
    ...entry,
    id: newId,
    task_id: targetTaskId || entry.task_id,
    amount: Number(entry.amount),
    elumugam_amount: entry.elumugam_amount != null ? Number(entry.elumugam_amount) : null,
    deepak_amount: entry.deepak_amount != null ? Number(entry.deepak_amount) : null,
    mid_amount: entry.mid_amount != null ? Number(entry.mid_amount) : null,
    is_deleted: false,
    created_by: createdBy,
    created_at: now,
    updated_at: now,
  };

  await syncMidAmountBackup(newId, newRecord.mid_amount);

  try {
    const { data, error } = await supabase
      .from('finance_entries')
      .insert({
        id: newId,
        task_id: targetTaskId,
        date: entry.date,
        item: entry.item,
        category: entry.category,
        description: entry.description,
        person: entry.person,
        amount: entry.amount,
        elumugam_amount: entry.elumugam_amount,
        deepak_amount: entry.deepak_amount,
        is_deleted: false,
        created_by: createdBy,
      })
      .select('*')
      .single();

    if (error) {
      const errStatus = (error as any)?.status;
      if (
        error.code === '42501' ||
        errStatus === 403 ||
        error.message?.includes('policy') ||
        error.message?.includes('permission')
      ) {
        throw new Error('Finance entry access is locked by administrator.');
      }
      memoryFinanceEntries.unshift(newRecord);
      saveMemoryEntries();
      return newRecord;
    }

    if (!data) {
      memoryFinanceEntries.unshift(newRecord);
      saveMemoryEntries();
      return newRecord;
    }

    return normalizeFinanceEntry(data, {
      ...(newRecord.mid_amount != null ? { [newId]: newRecord.mid_amount } : {}),
    });
  } catch (err: any) {
    if (
      err.message === 'Finance entry access is locked by administrator.' ||
      err.message === 'Only administrators can add finance entries.'
    ) {
      throw err;
    }
    memoryFinanceEntries.unshift(newRecord);
    saveMemoryEntries();
    return newRecord;
  }
}

export async function updateFinanceEntry(
  id: string,
  updates: Partial<Omit<FinanceEntry, 'id' | 'task_id'>>
): Promise<void> {
  const { mid_amount, ...dbUpdates } = updates;
  if ('mid_amount' in updates) {
    await syncMidAmountBackup(id, mid_amount ?? null);
  }

  try {
    const { error } = await supabase
      .from('finance_entries')
      .update({
        ...dbUpdates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) {
      updateMemoryEntry(id, updates);
    }
  } catch {
    updateMemoryEntry(id, updates);
  }
}

function updateMemoryEntry(
  id: string,
  updates: Partial<Omit<FinanceEntry, 'id' | 'task_id'>>
) {
  memoryFinanceEntries = memoryFinanceEntries.map((e) =>
    e.id === id ? { ...e, ...updates, updated_at: new Date().toISOString() } : e
  );
  saveMemoryEntries();
}

export async function deleteFinanceEntry(id: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    const { error } = await supabase
      .from('finance_entries')
      .update({
        is_deleted: true,
        deleted_at: now,
      })
      .eq('id', id);

    if (error) {
      memoryFinanceEntries = memoryFinanceEntries.map((e) =>
        e.id === id ? { ...e, is_deleted: true, deleted_at: now } : e
      );
      saveMemoryEntries();
    }
  } catch {
    memoryFinanceEntries = memoryFinanceEntries.map((e) =>
      e.id === id ? { ...e, is_deleted: true, deleted_at: now } : e
    );
    saveMemoryEntries();
  }
}

export async function getTrashFinanceEntries(): Promise<FinanceEntry[]> {
  try {
    const { data, error } = await supabase
      .from('finance_entries')
      .select('*')
      .eq('is_deleted', true)
      .order('deleted_at', { ascending: false });

    if (error || !data) {
      return memoryFinanceEntries
        .filter((e) => e.is_deleted)
        .map((e) => ({ ...e, item: mapLegacyItemName(e.item) }));
    }

    return (data || []).map((row: any) => ({
      ...row,
      item: mapLegacyItemName(row.item),
      amount: Number(row.amount || 0),
      elumugam_amount: row.elumugam_amount != null ? Number(row.elumugam_amount) : null,
      deepak_amount: row.deepak_amount != null ? Number(row.deepak_amount) : null,
    })) as FinanceEntry[];
  } catch {
    return memoryFinanceEntries
      .filter((e) => e.is_deleted)
      .map((e) => ({ ...e, item: mapLegacyItemName(e.item) }));
  }
}

export async function restoreFinanceEntry(id: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('finance_entries')
      .update({
        is_deleted: false,
        deleted_at: null,
      })
      .eq('id', id);

    if (error) {
      memoryFinanceEntries = memoryFinanceEntries.map((e) =>
        e.id === id ? { ...e, is_deleted: false, deleted_at: null } : e
      );
      saveMemoryEntries();
    }
  } catch {
    memoryFinanceEntries = memoryFinanceEntries.map((e) =>
      e.id === id ? { ...e, is_deleted: false, deleted_at: null } : e
    );
    saveMemoryEntries();
  }
}

export async function permanentDeleteFinanceEntry(id: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('finance_entries')
      .delete()
      .eq('id', id);

    if (error) {
      memoryFinanceEntries = memoryFinanceEntries.filter((e) => e.id !== id);
      saveMemoryEntries();
    }
  } catch {
    memoryFinanceEntries = memoryFinanceEntries.filter((e) => e.id !== id);
    saveMemoryEntries();
  }
}

export function subscribeToFinanceChange(onUpdate: () => void) {
  const channel = supabase
    .channel('global-finance-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'finance_entries' },
      () => {
        onUpdate();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
