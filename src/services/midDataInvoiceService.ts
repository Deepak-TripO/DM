import { supabase } from '@/lib/supabase/client';

export type MidDataInvoiceProjectType = 'student_project' | 'project';

export const INVOICE_PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Net Banking',
  'Other',
] as const;

export type InvoicePaymentMethod = (typeof INVOICE_PAYMENT_METHODS)[number];

/**
 * Sentinel indicating the built-in logo from the supplied invoice template image should be used.
 */
export const DEFAULT_TEMPLATE_LOGO_SENTINEL = '__DEFAULT_SUPPLIED_TEMPLATE_LOGO__';

// Prefix of the legacy solid-fill MID logo data URL so old cached snapshots are automatically upgraded
const LEGACY_MID_LOGO_MARKER = 'iVBORw0KGgoAAAANSUhEUgAABAAAAAHGCAY';

export interface MidDataInvoiceTemplate {
  task_id: string;
  company_name: string;
  company_logo?: string | null;
  company_address: string;
  company_email?: string;
  company_website?: string;
  terms_and_conditions: string;
  updated_at: string;
}

export interface MidDataInvoiceItem {
  item_name: string;
  amount: number;
}

export interface MidDataInvoiceProjectSnapshot {
  project_type: MidDataInvoiceProjectType;
  project_id: string;
  primary_name: string;
  secondary_name?: string;
  college_name?: string;
  studying_year?: string;
  location?: string;
  mobile_number?: string;
  project_domain?: string;
  items?: MidDataInvoiceItem[];
}

export interface MidDataInvoiceRecord {
  id: string;
  task_id: string;
  invoice_number: string;
  invoice_date: string;
  project_type: MidDataInvoiceProjectType;
  project_id: string;
  project_snapshot: MidDataInvoiceProjectSnapshot;
  item_name: string;
  amount: number;
  items: MidDataInvoiceItem[];
  payment_method: InvoicePaymentMethod;
  payment_method_custom?: string | null;
  template_snapshot: MidDataInvoiceTemplate;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateMidDataInvoiceInput {
  invoice_date: string;
  project_type: MidDataInvoiceProjectType;
  project_id: string;
  project_snapshot: MidDataInvoiceProjectSnapshot;
  items: MidDataInvoiceItem[];
  payment_method: InvoicePaymentMethod;
  payment_method_custom?: string;
  template_snapshot: MidDataInvoiceTemplate;
}

const TEMPLATE_KEY_PREFIX = 'dm_mid_data_invoice_template_v2_';
const LEGACY_TEMPLATE_KEY_PREFIX = 'dm_mid_data_invoice_template_';
const INVOICES_KEY_PREFIX = 'dm_mid_data_invoices_';
const USER_SETTINGS_TEMPLATE_KEY = 'mid_data_invoice_template_v2';
const USER_SETTINGS_INVOICES_KEY = 'mid_data_invoices_v1';

export const DEFAULT_TEMPLATE_DEFAULTS = {
  company_name: 'MID Technology\nPrivate Limited',
  company_logo: DEFAULT_TEMPLATE_LOGO_SENTINEL,
  company_address: '123, Tech Park, Coimbatore,\nTamil Nadu – 641001, India',
  company_email: 'info@midtechnology.com',
  company_website: 'www.midtechnology.com',
  terms_and_conditions:
    '1. Payment received successfully.\n2. No refunds except as per company policy.\n3. Please keep this invoice for future reference.',
} as const;

function isUUID(val?: string | null): boolean {
  return !!val && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);
}

function getLocalItem<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function setLocalItem<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function removeLocalItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function isLegacyLogoValue(logo?: string | null): boolean {
  return !!logo && logo.includes(LEGACY_MID_LOGO_MARKER);
}

export function sanitizeTemplateLogo(logo?: string | null): string | null {
  if (logo === undefined) return DEFAULT_TEMPLATE_LOGO_SENTINEL;
  if (isLegacyLogoValue(logo)) return DEFAULT_TEMPLATE_LOGO_SENTINEL;
  return logo;
}

export function getDefaultInvoiceTemplate(taskId: string): MidDataInvoiceTemplate {
  return {
    task_id: taskId,
    ...DEFAULT_TEMPLATE_DEFAULTS,
    updated_at: '',
  };
}

function normalizeTemplate(
  taskId: string,
  raw: Partial<MidDataInvoiceTemplate> | null | undefined
): MidDataInvoiceTemplate {
  if (!raw) return getDefaultInvoiceTemplate(taskId);

  const sanitizedLogo = sanitizeTemplateLogo(raw.company_logo);
  const rawName = (raw.company_name || '').trim();
  const normalizedName =
    rawName === 'MID Technology Private Limited'
      ? DEFAULT_TEMPLATE_DEFAULTS.company_name
      : raw.company_name ?? DEFAULT_TEMPLATE_DEFAULTS.company_name;

  return {
    task_id: taskId,
    company_name: normalizedName,
    company_logo: sanitizedLogo,
    company_address: raw.company_address ?? DEFAULT_TEMPLATE_DEFAULTS.company_address,
    company_email: raw.company_email ?? DEFAULT_TEMPLATE_DEFAULTS.company_email,
    company_website: raw.company_website ?? DEFAULT_TEMPLATE_DEFAULTS.company_website,
    terms_and_conditions: raw.terms_and_conditions ?? DEFAULT_TEMPLATE_DEFAULTS.terms_and_conditions,
    updated_at: raw.updated_at || '',
  };
}

/**
 * Reads the active MID DATA invoice template from Supabase, user_settings backup, or localStorage.
 * Automatically upgrades any legacy cached template logo references to the supplied template image.
 */
export async function getMidDataInvoiceTemplate(taskId: string): Promise<MidDataInvoiceTemplate> {
  removeLocalItem(`${LEGACY_TEMPLATE_KEY_PREFIX}${taskId}`);
  const local = getLocalItem<MidDataInvoiceTemplate>(`${TEMPLATE_KEY_PREFIX}${taskId}`);

  let remotePrefTemplate: MidDataInvoiceTemplate | null = null;
  try {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData?.user?.id;
    if (uid) {
      const { data: settingsRow } = await supabase
        .from('user_settings')
        .select('preferences')
        .eq('user_id', uid)
        .maybeSingle();

      const prefs = (settingsRow?.preferences || {}) as Record<string, any>;
      const storedMap = (prefs[USER_SETTINGS_TEMPLATE_KEY] || {}) as Record<string, MidDataInvoiceTemplate>;
      if (storedMap[taskId]) {
        remotePrefTemplate = normalizeTemplate(taskId, storedMap[taskId]);
      }
    }
  } catch {
    // Ignore settings lookup errors
  }

  if (isUUID(taskId)) {
    try {
      const { data, error } = await supabase
        .from('mid_data_invoice_templates')
        .select('*')
        .eq('task_id', taskId)
        .maybeSingle();

      if (!error && data) {
        const rawDb = data as Partial<MidDataInvoiceTemplate>;
        const dbTemplate = normalizeTemplate(taskId, {
          ...rawDb,
          company_email: rawDb.company_email ?? remotePrefTemplate?.company_email ?? local?.company_email,
          company_website:
            rawDb.company_website ?? remotePrefTemplate?.company_website ?? local?.company_website,
        });
        const bestBackupUpdatedAt =
          (remotePrefTemplate?.updated_at || '') >= (local?.updated_at || '')
            ? remotePrefTemplate?.updated_at || ''
            : local?.updated_at || '';

        if (!bestBackupUpdatedAt || (dbTemplate.updated_at && dbTemplate.updated_at >= bestBackupUpdatedAt)) {
          setLocalItem(`${TEMPLATE_KEY_PREFIX}${taskId}`, dbTemplate);
          return dbTemplate;
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (remotePrefTemplate) {
    if (!local || (remotePrefTemplate.updated_at && remotePrefTemplate.updated_at >= (local.updated_at || ''))) {
      setLocalItem(`${TEMPLATE_KEY_PREFIX}${taskId}`, remotePrefTemplate);
      return remotePrefTemplate;
    }
  }

  return normalizeTemplate(taskId, local);
}

/**
 * Saves the MID DATA invoice template to localStorage, user_settings, and mid_data_invoice_templates.
 */
export async function saveMidDataInvoiceTemplate(
  taskId: string,
  template: {
    company_name: string;
    company_logo?: string | null;
    company_address: string;
    company_email?: string;
    company_website?: string;
    terms_and_conditions: string;
  },
  userId?: string
): Promise<MidDataInvoiceTemplate> {
  const now = new Date().toISOString();
  const saved: MidDataInvoiceTemplate = {
    task_id: taskId,
    company_name: template.company_name.trim(),
    company_logo: sanitizeTemplateLogo(template.company_logo),
    company_address: template.company_address.trim(),
    company_email: (template.company_email ?? DEFAULT_TEMPLATE_DEFAULTS.company_email).trim(),
    company_website: (template.company_website ?? DEFAULT_TEMPLATE_DEFAULTS.company_website).trim(),
    terms_and_conditions: template.terms_and_conditions.trim(),
    updated_at: now,
  };

  removeLocalItem(`${LEGACY_TEMPLATE_KEY_PREFIX}${taskId}`);
  setLocalItem(`${TEMPLATE_KEY_PREFIX}${taskId}`, saved);

  if (isUUID(taskId)) {
    try {
      await supabase.from('mid_data_invoice_templates').upsert(
        {
          task_id: taskId,
          company_name: saved.company_name,
          company_logo: saved.company_logo,
          company_address: saved.company_address,
          terms_and_conditions: saved.terms_and_conditions,
          updated_by: isUUID(userId) ? userId : null,
          updated_at: now,
        },
        { onConflict: 'task_id' }
      );
    } catch {
      // Fallback already saved locally and below
    }
  }

  try {
    const uid = isUUID(userId) ? userId : (await supabase.auth.getUser()).data?.user?.id;
    if (uid) {
      const { data: settingsRow } = await supabase
        .from('user_settings')
        .select('preferences')
        .eq('user_id', uid)
        .maybeSingle();

      const existingPrefs = (settingsRow?.preferences as Record<string, any>) || {};
      const existingTemplates = (existingPrefs[USER_SETTINGS_TEMPLATE_KEY] || {}) as Record<
        string,
        MidDataInvoiceTemplate
      >;

      await supabase.from('user_settings').upsert(
        {
          user_id: uid,
          preferences: {
            ...existingPrefs,
            [USER_SETTINGS_TEMPLATE_KEY]: {
              ...existingTemplates,
              [taskId]: saved,
            },
          },
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
    }
  } catch {
    // Local fallback already persisted
  }

  return saved;
}

function normalizeInvoiceRow(row: MidDataInvoiceRecord): MidDataInvoiceRecord {
  const normalizedSnapshot = row.template_snapshot
    ? normalizeTemplate(row.task_id, row.template_snapshot)
    : getDefaultInvoiceTemplate(row.task_id);

  const snapshotItems = Array.isArray(row.project_snapshot?.items)
    ? row.project_snapshot.items.map((it) => ({
        item_name: String(it.item_name || ''),
        amount: Number(it.amount || 0),
      }))
    : null;

  const explicitItems = Array.isArray((row as Partial<MidDataInvoiceRecord>).items)
    ? (row as MidDataInvoiceRecord).items.map((it) => ({
        item_name: String(it.item_name || ''),
        amount: Number(it.amount || 0),
      }))
    : null;

  const items: MidDataInvoiceItem[] =
    (explicitItems && explicitItems.length > 0 ? explicitItems : null) ||
    (snapshotItems && snapshotItems.length > 0 ? snapshotItems : null) || [
      {
        item_name: row.item_name || '',
        amount: Number(row.amount || 0),
      },
    ];

  return {
    ...row,
    amount: Number(row.amount || 0),
    items,
    template_snapshot: normalizedSnapshot,
  };
}

function buildNextInvoiceNumber(existing: MidDataInvoiceRecord[], invoiceDate: string): string {
  const year =
    (invoiceDate || new Date().toISOString().slice(0, 10)).slice(0, 4) ||
    String(new Date().getFullYear());
  const prefix = `MID-INV-${year}-`;
  let maxSeq = 0;

  existing.forEach((inv) => {
    if (inv.invoice_number?.startsWith(prefix)) {
      const num = parseInt(inv.invoice_number.slice(prefix.length), 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  });

  const nextSeq = String(Math.max(existing.length + 1, maxSeq + 1)).padStart(3, '0');
  return `${prefix}${nextSeq}`;
}

async function syncInvoicesToUserSettings(
  taskId: string,
  invoices: MidDataInvoiceRecord[],
  userId?: string
): Promise<void> {
  try {
    const uid = isUUID(userId) ? userId : (await supabase.auth.getUser()).data?.user?.id;
    if (!uid) return;

    const { data: settingsRow } = await supabase
      .from('user_settings')
      .select('preferences')
      .eq('user_id', uid)
      .maybeSingle();

    const existingPrefs = (settingsRow?.preferences as Record<string, any>) || {};
    const existingByTask = (existingPrefs[USER_SETTINGS_INVOICES_KEY] || {}) as Record<
      string,
      MidDataInvoiceRecord[]
    >;

    const compactInvoices = invoices.map((inv) => {
      const logo = inv.template_snapshot?.company_logo;
      const isLargeDataLogo = typeof logo === 'string' && logo.length > 65000;
      return isLargeDataLogo
        ? {
            ...inv,
            template_snapshot: {
              ...inv.template_snapshot,
              company_logo: DEFAULT_TEMPLATE_LOGO_SENTINEL,
            },
          }
        : inv;
    });

    await supabase.from('user_settings').upsert(
      {
        user_id: uid,
        preferences: {
          ...existingPrefs,
          [USER_SETTINGS_INVOICES_KEY]: {
            ...existingByTask,
            [taskId]: compactInvoices,
          },
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  } catch {
    // Local fallback already persisted
  }
}

/**
 * Fetches generated MID DATA Admin invoices from Supabase, user_settings backup, and localStorage.
 */
export async function getMidDataInvoices(taskId: string): Promise<MidDataInvoiceRecord[]> {
  const localList = (getLocalItem<MidDataInvoiceRecord[]>(`${INVOICES_KEY_PREFIX}${taskId}`) || []).map(
    normalizeInvoiceRow
  );

  let remotePrefList: MidDataInvoiceRecord[] = [];
  try {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData?.user?.id;
    if (uid) {
      const { data: settingsRow } = await supabase
        .from('user_settings')
        .select('preferences')
        .eq('user_id', uid)
        .maybeSingle();
      const prefs = (settingsRow?.preferences || {}) as Record<string, any>;
      const rawMap = (prefs[USER_SETTINGS_INVOICES_KEY] || {}) as Record<string, MidDataInvoiceRecord[]>;
      if (Array.isArray(rawMap[taskId])) {
        remotePrefList = rawMap[taskId].map(normalizeInvoiceRow);
      }
    }
  } catch {
    // Ignore settings lookup errors
  }

  let dbList: MidDataInvoiceRecord[] = [];
  if (isUUID(taskId)) {
    try {
      const { data, error } = await supabase
        .from('mid_data_invoices')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        dbList = (data as MidDataInvoiceRecord[]).map(normalizeInvoiceRow);
      }
    } catch {
      // Fall back to backup/local
    }
  }

  const byId = new Map<string, MidDataInvoiceRecord>();
  remotePrefList.forEach((inv) => byId.set(inv.id, inv));
  localList.forEach((inv) => byId.set(inv.id, inv));
  dbList.forEach((inv) => {
    const existingLocal = byId.get(inv.id);
    // Preserve customized email/website captured on template_snapshot if SQL row omitted them
    byId.set(inv.id, {
      ...inv,
      template_snapshot: {
        ...inv.template_snapshot,
        company_email:
          inv.template_snapshot?.company_email ?? existingLocal?.template_snapshot?.company_email,
        company_website:
          inv.template_snapshot?.company_website ??
          existingLocal?.template_snapshot?.company_website,
      },
    });
  });

  const sorted = Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, sorted);
  return sorted;
}

/**
 * Fetches generated MID DATA Admin invoices belonging strictly to a specific Project or Student Project.
 */
export async function getMidDataInvoicesForProject(
  taskId: string,
  projectType: MidDataInvoiceProjectType,
  projectId: string
): Promise<MidDataInvoiceRecord[]> {
  if (!projectId) return [];
  const all = await getMidDataInvoices(taskId);
  return all.filter(
    (inv) => inv.project_type === projectType && inv.project_id === projectId
  );
}

/**
 * Creates a new generated invoice independently without modifying original project or student records.
 */
export async function createMidDataInvoice(
  taskId: string,
  input: CreateMidDataInvoiceInput,
  userId?: string
): Promise<MidDataInvoiceRecord> {
  const existing = await getMidDataInvoices(taskId);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const invoiceNumber = buildNextInvoiceNumber(existing, input.invoice_date);
  const normalizedItems = input.items.map((it) => ({
    item_name: it.item_name.trim(),
    amount: Number(it.amount),
  }));
  const totalAmount = normalizedItems.reduce((sum, it) => sum + it.amount, 0);
  const primaryItemSummary =
    normalizedItems.length === 1
      ? normalizedItems[0].item_name
      : normalizedItems.map((it) => it.item_name).join(', ');
  const snapshotWithItems: MidDataInvoiceProjectSnapshot = {
    ...input.project_snapshot,
    items: normalizedItems,
  };

  const record: MidDataInvoiceRecord = {
    id,
    task_id: taskId,
    invoice_number: invoiceNumber,
    invoice_date: input.invoice_date,
    project_type: input.project_type,
    project_id: input.project_id,
    project_snapshot: snapshotWithItems,
    item_name: primaryItemSummary,
    amount: totalAmount,
    items: normalizedItems,
    payment_method: input.payment_method,
    payment_method_custom:
      input.payment_method === 'Other' ? input.payment_method_custom?.trim() || null : null,
    template_snapshot: normalizeTemplate(taskId, input.template_snapshot),
    created_by: isUUID(userId) ? userId : null,
    created_at: now,
    updated_at: now,
  };

  const nextLocalList = [record, ...existing];
  setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);

  if (isUUID(taskId) && isUUID(input.project_id)) {
    try {
      const { data, error } = await supabase
        .from('mid_data_invoices')
        .insert({
          id: record.id,
          task_id: taskId,
          invoice_number: record.invoice_number,
          invoice_date: record.invoice_date,
          project_type: record.project_type,
          project_id: record.project_id,
          project_snapshot: snapshotWithItems,
          item_name: record.item_name,
          amount: record.amount,
          payment_method: record.payment_method,
          payment_method_custom: record.payment_method_custom,
          template_snapshot: record.template_snapshot,
          created_by: record.created_by,
        })
        .select('*')
        .single();

      if (!error && data) {
        const saved = normalizeInvoiceRow({
          ...(data as MidDataInvoiceRecord),
          template_snapshot: record.template_snapshot,
        });
        const updatedList = [saved, ...existing];
        setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, updatedList);
        await syncInvoicesToUserSettings(taskId, updatedList, userId);
        return saved;
      }
    } catch {
      // Fallback persisted below
    }
  }

  await syncInvoicesToUserSettings(taskId, nextLocalList, userId);
  return record;
}

/**
 * Deletes an invoice record from MID DATA Admin invoices only (does not touch source project records).
 */
export async function deleteMidDataInvoice(taskId: string, invoiceId: string): Promise<void> {
  const existing = getLocalItem<MidDataInvoiceRecord[]>(`${INVOICES_KEY_PREFIX}${taskId}`) || [];
  const filtered = existing.filter((inv) => inv.id !== invoiceId);
  setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, filtered);
  await syncInvoicesToUserSettings(taskId, filtered);

  if (isUUID(invoiceId)) {
    try {
      await supabase.from('mid_data_invoices').delete().eq('id', invoiceId);
    } catch {
      // Local removal already done
    }
  }
}
