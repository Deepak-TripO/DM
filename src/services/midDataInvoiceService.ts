import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';
import {
  getMidFinanceEntries,
  createMidFinanceEntry,
  updateMidFinanceEntry,
  deleteMidFinanceEntry,
} from '@/services/midFinanceService';

export type MidDataInvoiceProjectType =
  | 'student_project'
  | 'project'
  | 'maintenance'
  | 'manual'
  | 'meta';
export type MidDataInvoiceStatus = 'Paid' | 'Partial' | 'Unpaid';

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
  quantity?: number;
  rate?: number;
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
  email?: string;
  project_domain?: string;
  items?: MidDataInvoiceItem[];
  finance_description?: string;
  finance_entry_id?: string;
  maintenance_id?: string;
  maintenance_code?: string;
  meta_folder_id?: string;
  meta_project?: string;
  company_logo_url?: string;
  paid_amount?: number;
  invoice_status?: MidDataInvoiceStatus;
  due_date?: string;
  invoice_title?: string;
  discount?: number;
  tax_percent?: number;
  tax_amount?: number;
  subtotal?: number;
  grand_total?: number;
  remaining_amount?: number;
  payment_terms?: string;
  additional_notes?: string;
  payment_date?: string;
}

export interface MidDataInvoiceRecord {
  id: string;
  task_id: string;
  invoice_number: string;
  invoice_date: string;
  project_type: MidDataInvoiceProjectType;
  project_id: string;
  maintenance_id?: string | null;
  meta_folder_id?: string | null;
  paid_amount?: number | null;
  invoice_status?: MidDataInvoiceStatus;
  project_snapshot: MidDataInvoiceProjectSnapshot;
  item_name: string;
  amount: number;
  items: MidDataInvoiceItem[];
  description?: string;
  payment_method: InvoicePaymentMethod;
  payment_method_custom?: string | null;
  template_snapshot: MidDataInvoiceTemplate;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateMidDataInvoiceInput {
  invoice_date: string;
  custom_invoice_number?: string;
  project_type: MidDataInvoiceProjectType;
  project_id: string;
  maintenance_id?: string | null;
  meta_folder_id?: string | null;
  paid_amount?: number | null;
  invoice_status?: MidDataInvoiceStatus;
  grand_total?: number;
  project_snapshot: MidDataInvoiceProjectSnapshot;
  items: MidDataInvoiceItem[];
  description?: string;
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
    const sessionUser = await getSessionUser();
    const uid = sessionUser?.id;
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
    const uid = isUUID(userId) ? userId : (await getSessionUser())?.id;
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
        ...(it.quantity != null ? { quantity: Number(it.quantity) } : {}),
        ...(it.rate != null ? { rate: Number(it.rate) } : {}),
      }))
    : null;

  const explicitItems = Array.isArray((row as Partial<MidDataInvoiceRecord>).items)
    ? (row as MidDataInvoiceRecord).items.map((it) => ({
        item_name: String(it.item_name || ''),
        amount: Number(it.amount || 0),
        ...(it.quantity != null ? { quantity: Number(it.quantity) } : {}),
        ...(it.rate != null ? { rate: Number(it.rate) } : {}),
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

  const extractedDescription =
    typeof (row as Partial<MidDataInvoiceRecord>).description === 'string'
      ? (row as MidDataInvoiceRecord).description
      : typeof row.project_snapshot?.finance_description === 'string'
        ? row.project_snapshot.finance_description
        : '';

  const totalAmt = Number(row.amount || 0);
  const rawPaid =
    row.paid_amount != null
      ? Number(row.paid_amount)
      : row.project_snapshot?.paid_amount != null
        ? Number(row.project_snapshot.paid_amount)
        : totalAmt;
  const clampedPaid = Math.max(0, Math.min(totalAmt, Number.isFinite(rawPaid) ? rawPaid : 0));
  const derivedStatus: MidDataInvoiceStatus =
    row.invoice_status ||
    row.project_snapshot?.invoice_status ||
    (totalAmt <= 0 || clampedPaid >= totalAmt
      ? 'Paid'
      : clampedPaid > 0
        ? 'Partial'
        : 'Unpaid');

  return {
    ...row,
    maintenance_id:
      row.maintenance_id ??
      row.project_snapshot?.maintenance_id ??
      (row.project_type === 'maintenance' ? row.project_id : null),
    meta_folder_id:
      row.meta_folder_id ??
      row.project_snapshot?.meta_folder_id ??
      (row.project_type === 'meta' ? row.project_id : null),
    paid_amount: clampedPaid,
    invoice_status: derivedStatus,
    amount: totalAmt,
    items,
    description: extractedDescription,
    template_snapshot: normalizedSnapshot,
  };
}

export function buildNextInvoiceNumber(existing: MidDataInvoiceRecord[], invoiceDate: string): string {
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
    const uid = isUUID(userId) ? userId : (await getSessionUser())?.id;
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

  const fetchRemotePref = async (): Promise<MidDataInvoiceRecord[]> => {
    try {
      const sessionUser = await getSessionUser();
      const uid = sessionUser?.id;
      if (uid) {
        const { data: settingsRow } = await supabase
          .from('user_settings')
          .select('preferences')
          .eq('user_id', uid)
          .maybeSingle();
        const prefs = (settingsRow?.preferences || {}) as Record<string, any>;
        const rawMap = (prefs[USER_SETTINGS_INVOICES_KEY] || {}) as Record<string, MidDataInvoiceRecord[]>;
        if (Array.isArray(rawMap[taskId])) {
          return rawMap[taskId].map(normalizeInvoiceRow);
        }
      }
    } catch {
      // Ignore settings lookup errors
    }
    return [];
  };

  const fetchDbList = async (): Promise<MidDataInvoiceRecord[]> => {
    if (!isUUID(taskId)) return [];
    try {
      const { data, error } = await supabase
        .from('mid_data_invoices')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        return (data as MidDataInvoiceRecord[]).map(normalizeInvoiceRow);
      }
    } catch {
      // Fall back to backup/local
    }
    return [];
  };

  const [remotePrefList, dbList] = await Promise.all([fetchRemotePref(), fetchDbList()]);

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
  const seenIds = new Set<string>();
  return all.filter((inv) => {
    if (
      !inv.id ||
      !inv.project_id ||
      inv.project_type !== projectType ||
      inv.project_id !== projectId ||
      seenIds.has(inv.id)
    ) {
      return false;
    }
    seenIds.add(inv.id);
    return true;
  });
}

const INVOICE_FINANCE_LINK_PREFIX = '__MDLNK__:';
const activeInvoiceFinanceSyncs = new Map<string, Promise<string | null>>();

export function getInvoiceFinanceLinkCategory(invoiceId: string): string {
  return `${INVOICE_FINANCE_LINK_PREFIX}${invoiceId}`;
}

/**
 * Creates or updates the MID DATA -> Finance Incoming transaction linked to a saved invoice.
 * Ensures exactly one Finance transaction exists per unique invoice ID.
 */
async function syncInvoiceToMidDataFinance(
  taskId: string,
  invoice: MidDataInvoiceRecord,
  userId?: string
): Promise<string | null> {
  const inflight = activeInvoiceFinanceSyncs.get(invoice.id);
  if (inflight) {
    return inflight;
  }

  const runSync = async (): Promise<string | null> => {
    const linkCategory = getInvoiceFinanceLinkCategory(invoice.id);
    const companyName = (invoice.project_snapshot?.primary_name || '').trim() || 'General';
    const rawDesc = (
      invoice.description ??
      invoice.project_snapshot?.finance_description ??
      ''
    ).trim();
    const isMaintenance = invoice.project_type === 'maintenance';
    const isManual = invoice.project_type === 'manual';
    const isMeta = invoice.project_type === 'meta';
    const mntCode = invoice.project_snapshot?.maintenance_code;
    const metaProject = invoice.project_snapshot?.meta_project;
    const manualTitle = invoice.project_snapshot?.invoice_title;
    const descriptionText = isMaintenance
      ? [
          mntCode ? `[Maintenance ${mntCode}]` : '[Maintenance]',
          rawDesc,
        ]
          .filter(Boolean)
          .join(' ')
      : isMeta
        ? [
            metaProject ? `[Meta · ${metaProject}]` : '[Meta]',
            rawDesc,
          ]
            .filter(Boolean)
            .join(' ')
        : isManual
          ? ['[Manual]', manualTitle, rawDesc].filter(Boolean).join(' ')
          : rawDesc;
    const finalAmount = Number(invoice.amount || 0);

    const existingEntries = await getMidFinanceEntries(taskId);
    const linkedIdFromSnapshot = invoice.project_snapshot?.finance_entry_id;
    const existingLinked =
      existingEntries.find((entry) => entry.category === linkCategory) ||
      (linkedIdFromSnapshot
        ? existingEntries.find((entry) => entry.id === linkedIdFromSnapshot)
        : undefined);

    if (existingLinked) {
      await updateMidFinanceEntry(existingLinked.id, {
        date: invoice.invoice_date,
        company_name: companyName,
        item: companyName,
        category: linkCategory,
        description: descriptionText,
        person: 'Incoming',
        amount: finalAmount,
        incoming_amount: finalAmount,
        outgoing_amount: null,
        deepak_amount: finalAmount,
        elumugam_amount: null,
      });
      return existingLinked.id;
    }

    const createdFinanceEntry = await createMidFinanceEntry({
      task_id: taskId,
      date: invoice.invoice_date,
      company_name: companyName,
      item: companyName,
      category: linkCategory,
      description: descriptionText,
      person: 'Incoming',
      amount: finalAmount,
      incoming_amount: finalAmount,
      outgoing_amount: null,
      deepak_amount: finalAmount,
      elumugam_amount: null,
      created_by: isUUID(userId) ? userId : undefined,
    });

    return createdFinanceEntry.id;
  };

  const promise = runSync().finally(() => {
    activeInvoiceFinanceSyncs.delete(invoice.id);
  });
  activeInvoiceFinanceSyncs.set(invoice.id, promise);
  return promise;
}

/**
 * Creates a new generated invoice independently without modifying original project or student records,
 * and automatically creates the linked Incoming transaction in MID DATA -> Finance.
 */
export async function createMidDataInvoice(
  taskId: string,
  input: CreateMidDataInvoiceInput,
  userId?: string
): Promise<MidDataInvoiceRecord> {
  const existing = await getMidDataInvoices(taskId);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const resolvedProjectId =
    input.project_type === 'manual' && !isUUID(input.project_id) ? id : input.project_id;
  const customNum = input.custom_invoice_number?.trim();
  if (customNum) {
    const dup = existing.find(
      (inv) => inv.invoice_number.trim().toLowerCase() === customNum.toLowerCase()
    );
    if (dup) {
      throw new Error(`Invoice Number "${customNum}" already exists. Please use a unique number.`);
    }
  }
  const invoiceNumber = customNum || buildNextInvoiceNumber(existing, input.invoice_date);
  const normalizedItems = input.items.map((it) => ({
    item_name: it.item_name.trim(),
    amount: Number(it.amount),
    ...(it.quantity != null ? { quantity: Number(it.quantity) } : {}),
    ...(it.rate != null ? { rate: Number(it.rate) } : {}),
  }));
  const itemsTotal = normalizedItems.reduce((sum, it) => sum + it.amount, 0);
  const totalAmount =
    input.project_type === 'manual' && input.grand_total != null
      ? Math.max(0, Number(Number(input.grand_total).toFixed(2)))
      : itemsTotal;
  const primaryItemSummary =
    normalizedItems.length === 1
      ? normalizedItems[0].item_name
      : normalizedItems.map((it) => it.item_name).join(', ');
  const descriptionText = (input.description || '').trim();
  const maintenanceId =
    input.maintenance_id ??
    (input.project_type === 'maintenance' ? resolvedProjectId : null);
  const metaFolderId =
    input.meta_folder_id ??
    (input.project_type === 'meta' ? resolvedProjectId : null);
  const resolvedPaid =
    input.paid_amount != null
      ? Math.max(0, Math.min(totalAmount, Number(input.paid_amount)))
      : totalAmount;
  const resolvedStatus: MidDataInvoiceStatus =
    input.invoice_status ||
    (totalAmount <= 0 || resolvedPaid >= totalAmount
      ? 'Paid'
      : resolvedPaid > 0
        ? 'Partial'
        : 'Unpaid');
  const snapshotWithItems: MidDataInvoiceProjectSnapshot = {
    ...input.project_snapshot,
    project_id: resolvedProjectId,
    items: normalizedItems,
    finance_description: descriptionText,
    ...(maintenanceId ? { maintenance_id: maintenanceId } : {}),
    ...(metaFolderId ? { meta_folder_id: metaFolderId } : {}),
    paid_amount: resolvedPaid,
    invoice_status: resolvedStatus,
    ...(input.project_type === 'manual'
      ? {
          grand_total: totalAmount,
          remaining_amount: Math.max(0, Number((totalAmount - resolvedPaid).toFixed(2))),
        }
      : {}),
  };

  let record: MidDataInvoiceRecord = {
    id,
    task_id: taskId,
    invoice_number: invoiceNumber,
    invoice_date: input.invoice_date,
    project_type: input.project_type,
    project_id: resolvedProjectId,
    maintenance_id: maintenanceId,
    meta_folder_id: metaFolderId,
    paid_amount: resolvedPaid,
    invoice_status: resolvedStatus,
    project_snapshot: snapshotWithItems,
    item_name: primaryItemSummary,
    amount: totalAmount,
    items: normalizedItems,
    description: descriptionText,
    payment_method: input.payment_method,
    payment_method_custom:
      input.payment_method === 'Other' ? input.payment_method_custom?.trim() || null : null,
    template_snapshot: normalizeTemplate(taskId, input.template_snapshot),
    created_by: isUUID(userId) ? userId : null,
    created_at: now,
    updated_at: now,
  };

  let nextLocalList = [record, ...existing];
  setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);

  if (isUUID(taskId) && isUUID(resolvedProjectId)) {
    const insertPayload: Record<string, unknown> = {
      id: record.id,
      task_id: taskId,
      invoice_number: record.invoice_number,
      invoice_date: record.invoice_date,
      project_type: record.project_type,
      project_id: record.project_id,
      maintenance_id: maintenanceId,
      meta_folder_id: metaFolderId,
      paid_amount: resolvedPaid,
      invoice_status: resolvedStatus,
      project_snapshot: snapshotWithItems,
      item_name: record.item_name,
      amount: record.amount,
      payment_method: record.payment_method,
      payment_method_custom: record.payment_method_custom,
      template_snapshot: record.template_snapshot,
      created_by: record.created_by,
    };

    let { data, error } = await supabase
      .from('mid_data_invoices')
      .insert(insertPayload)
      .select('*')
      .single();

    // Fallback cleanly if optional migration columns aren't added yet
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      delete insertPayload.maintenance_id;
      delete insertPayload.meta_folder_id;
      delete insertPayload.paid_amount;
      delete insertPayload.invoice_status;
      const retry = await supabase
        .from('mid_data_invoices')
        .insert(insertPayload)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error && error.code === '23514') {
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, existing);
      if (input.project_type === 'meta') {
        throw new Error(
          'Database setup required for Meta invoices: Run migration 066_mid_data_meta_project_and_finance.sql in Supabase SQL Editor.'
        );
      }
      if (input.project_type === 'manual') {
        throw new Error(
          'Database setup required for Manual invoices: Run migration 065_mid_data_manual_invoices.sql in Supabase SQL Editor.'
        );
      }
    }

    if (error && error.code === '23505') {
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, existing);
      throw new Error(`Invoice Number "${record.invoice_number}" already exists.`);
    }

    if (!error && data) {
      record = normalizeInvoiceRow({
        ...(data as MidDataInvoiceRecord),
        description: descriptionText,
        template_snapshot: record.template_snapshot,
      });
      nextLocalList = [record, ...existing];
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);
    }
  }

  // Create linked Finance entry only after the invoice has been saved
  try {
    const financeEntryId = await syncInvoiceToMidDataFinance(taskId, record, userId);
    if (financeEntryId && financeEntryId !== record.project_snapshot.finance_entry_id) {
      const linkedSnapshot: MidDataInvoiceProjectSnapshot = {
        ...record.project_snapshot,
        finance_entry_id: financeEntryId,
      };
      record = {
        ...record,
        project_snapshot: linkedSnapshot,
      };
      nextLocalList = nextLocalList.map((inv) => (inv.id === record.id ? record : inv));
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);

      if (isUUID(taskId) && isUUID(record.id)) {
        await supabase
          .from('mid_data_invoices')
          .update({ project_snapshot: linkedSnapshot })
          .eq('id', record.id);
      }
    }
  } catch {
    // Do not roll back or duplicate the already-saved invoice
  }

  await syncInvoicesToUserSettings(taskId, nextLocalList, userId);
  return record;
}

/**
 * Updates an existing generated invoice and updates its linked MID DATA -> Finance transaction
 * without creating duplicate Finance entries.
 */
export async function updateMidDataInvoice(
  taskId: string,
  invoiceId: string,
  input: CreateMidDataInvoiceInput,
  userId?: string
): Promise<MidDataInvoiceRecord> {
  const existing = await getMidDataInvoices(taskId);
  const previous = existing.find((inv) => inv.id === invoiceId);
  if (!previous) {
    throw new Error('Invoice not found.');
  }

  const now = new Date().toISOString();
  const resolvedProjectId =
    input.project_type === 'manual' && !isUUID(input.project_id)
      ? previous.project_id || invoiceId
      : input.project_id;
  const customNum = input.custom_invoice_number?.trim();
  if (customNum) {
    const dup = existing.find(
      (inv) =>
        inv.id !== invoiceId &&
        inv.invoice_number.trim().toLowerCase() === customNum.toLowerCase()
    );
    if (dup) {
      throw new Error(`Invoice Number "${customNum}" already exists. Please use a unique number.`);
    }
  }
  const invoiceNumber = customNum || previous.invoice_number;
  const normalizedItems = input.items.map((it) => ({
    item_name: it.item_name.trim(),
    amount: Number(it.amount),
    ...(it.quantity != null ? { quantity: Number(it.quantity) } : {}),
    ...(it.rate != null ? { rate: Number(it.rate) } : {}),
  }));
  const itemsTotal = normalizedItems.reduce((sum, it) => sum + it.amount, 0);
  const totalAmount =
    input.project_type === 'manual' && input.grand_total != null
      ? Math.max(0, Number(Number(input.grand_total).toFixed(2)))
      : itemsTotal;
  const primaryItemSummary =
    normalizedItems.length === 1
      ? normalizedItems[0].item_name
      : normalizedItems.map((it) => it.item_name).join(', ');
  const descriptionText = (input.description || '').trim();
  const maintenanceId =
    input.maintenance_id ??
    (input.project_type === 'maintenance' ? resolvedProjectId : null);
  const metaFolderId =
    input.meta_folder_id ??
    (input.project_type === 'meta' ? resolvedProjectId : null);
  const resolvedPaid =
    input.paid_amount != null
      ? Math.max(0, Math.min(totalAmount, Number(input.paid_amount)))
      : previous.paid_amount != null
        ? Math.max(0, Math.min(totalAmount, Number(previous.paid_amount)))
        : totalAmount;
  const resolvedStatus: MidDataInvoiceStatus =
    input.invoice_status ||
    (totalAmount <= 0 || resolvedPaid >= totalAmount
      ? 'Paid'
      : resolvedPaid > 0
        ? 'Partial'
        : 'Unpaid');
  const snapshotWithItems: MidDataInvoiceProjectSnapshot = {
    ...input.project_snapshot,
    project_id: resolvedProjectId,
    items: normalizedItems,
    finance_description: descriptionText,
    finance_entry_id: previous.project_snapshot?.finance_entry_id,
    ...(maintenanceId ? { maintenance_id: maintenanceId } : {}),
    ...(metaFolderId ? { meta_folder_id: metaFolderId } : {}),
    paid_amount: resolvedPaid,
    invoice_status: resolvedStatus,
    ...(input.project_type === 'manual'
      ? {
          grand_total: totalAmount,
          remaining_amount: Math.max(0, Number((totalAmount - resolvedPaid).toFixed(2))),
        }
      : {}),
  };

  let updatedRecord: MidDataInvoiceRecord = {
    ...previous,
    invoice_number: invoiceNumber,
    invoice_date: input.invoice_date,
    project_type: input.project_type,
    project_id: resolvedProjectId,
    maintenance_id: maintenanceId,
    meta_folder_id: metaFolderId,
    paid_amount: resolvedPaid,
    invoice_status: resolvedStatus,
    project_snapshot: snapshotWithItems,
    item_name: primaryItemSummary,
    amount: totalAmount,
    items: normalizedItems,
    description: descriptionText,
    payment_method: input.payment_method,
    payment_method_custom:
      input.payment_method === 'Other' ? input.payment_method_custom?.trim() || null : null,
    template_snapshot: normalizeTemplate(taskId, input.template_snapshot),
    updated_at: now,
  };

  let nextLocalList = existing.map((inv) => (inv.id === invoiceId ? updatedRecord : inv));
  setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);

  if (isUUID(taskId) && isUUID(invoiceId)) {
    const updatePayload: Record<string, unknown> = {
      invoice_number: updatedRecord.invoice_number,
      invoice_date: updatedRecord.invoice_date,
      project_type: updatedRecord.project_type,
      project_id: updatedRecord.project_id,
      maintenance_id: maintenanceId,
      meta_folder_id: metaFolderId,
      paid_amount: resolvedPaid,
      invoice_status: resolvedStatus,
      project_snapshot: snapshotWithItems,
      item_name: updatedRecord.item_name,
      amount: updatedRecord.amount,
      payment_method: updatedRecord.payment_method,
      payment_method_custom: updatedRecord.payment_method_custom,
      template_snapshot: updatedRecord.template_snapshot,
      updated_at: now,
    };

    let { data, error } = await supabase
      .from('mid_data_invoices')
      .update(updatePayload)
      .eq('id', invoiceId)
      .select('*')
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      delete updatePayload.maintenance_id;
      delete updatePayload.meta_folder_id;
      delete updatePayload.paid_amount;
      delete updatePayload.invoice_status;
      const retry = await supabase
        .from('mid_data_invoices')
        .update(updatePayload)
        .eq('id', invoiceId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error && error.code === '23514') {
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, existing);
      if (input.project_type === 'meta') {
        throw new Error(
          'Database setup required for Meta invoices: Run migration 066_mid_data_meta_project_and_finance.sql in Supabase SQL Editor.'
        );
      }
      if (input.project_type === 'manual') {
        throw new Error(
          'Database setup required for Manual invoices: Run migration 065_mid_data_manual_invoices.sql in Supabase SQL Editor.'
        );
      }
    }

    if (error && error.code === '23505') {
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, existing);
      throw new Error(`Invoice Number "${updatedRecord.invoice_number}" already exists.`);
    }

    if (!error && data) {
      updatedRecord = normalizeInvoiceRow({
        ...(data as MidDataInvoiceRecord),
        description: descriptionText,
        template_snapshot: updatedRecord.template_snapshot,
      });
      nextLocalList = existing.map((inv) => (inv.id === invoiceId ? updatedRecord : inv));
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);
    }
  }

  try {
    const financeEntryId = await syncInvoiceToMidDataFinance(taskId, updatedRecord, userId);
    if (
      financeEntryId &&
      financeEntryId !== updatedRecord.project_snapshot.finance_entry_id
    ) {
      const linkedSnapshot: MidDataInvoiceProjectSnapshot = {
        ...updatedRecord.project_snapshot,
        finance_entry_id: financeEntryId,
      };
      updatedRecord = {
        ...updatedRecord,
        project_snapshot: linkedSnapshot,
      };
      nextLocalList = nextLocalList.map((inv) =>
        inv.id === updatedRecord.id ? updatedRecord : inv
      );
      setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextLocalList);

      if (isUUID(taskId) && isUUID(updatedRecord.id)) {
        await supabase
          .from('mid_data_invoices')
          .update({ project_snapshot: linkedSnapshot })
          .eq('id', updatedRecord.id);
      }
    }
  } catch {
    // Preserve updated invoice even if remote finance sync fails
  }

  await syncInvoicesToUserSettings(taskId, nextLocalList, userId);
  return updatedRecord;
}

/**
 * Updates the recorded paid amount and derived status on an existing Maintenance invoice.
 */
export async function updateMaintenanceInvoicePayment(
  taskId: string,
  invoiceId: string,
  paidAmount: number,
  userId?: string
): Promise<MidDataInvoiceRecord> {
  const existing = await getMidDataInvoices(taskId);
  const target = existing.find((inv) => inv.id === invoiceId);
  if (!target) throw new Error('Invoice not found.');

  const totalAmt = Math.max(0, Number(target.amount || 0));
  const clampedPaid = Math.max(0, Math.min(totalAmt, Number(paidAmount || 0)));
  const status: MidDataInvoiceStatus =
    totalAmt <= 0 || clampedPaid >= totalAmt
      ? 'Paid'
      : clampedPaid > 0
        ? 'Partial'
        : 'Unpaid';

  const updatedSnapshot: MidDataInvoiceProjectSnapshot = {
    ...target.project_snapshot,
    paid_amount: clampedPaid,
    invoice_status: status,
  };
  const updated: MidDataInvoiceRecord = {
    ...target,
    paid_amount: clampedPaid,
    invoice_status: status,
    project_snapshot: updatedSnapshot,
    updated_at: new Date().toISOString(),
  };

  const nextList = existing.map((inv) => (inv.id === invoiceId ? updated : inv));
  setLocalItem(`${INVOICES_KEY_PREFIX}${taskId}`, nextList);

  if (isUUID(invoiceId)) {
    const { error } = await supabase
      .from('mid_data_invoices')
      .update({
        paid_amount: clampedPaid,
        invoice_status: status,
        project_snapshot: updatedSnapshot,
        updated_at: updated.updated_at,
      })
      .eq('id', invoiceId);
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      await supabase
        .from('mid_data_invoices')
        .update({
          project_snapshot: updatedSnapshot,
          updated_at: updated.updated_at,
        })
        .eq('id', invoiceId);
    }
  }

  await syncInvoicesToUserSettings(taskId, nextList, userId);
  return updated;
}

/**
 * Deletes an invoice record from MID DATA Admin invoices and reconciles any linked Finance row.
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

  try {
    const linkCategory = getInvoiceFinanceLinkCategory(invoiceId);
    const financeEntries = await getMidFinanceEntries(taskId);
    const linked = financeEntries.find((e) => e.category === linkCategory);
    if (linked) {
      await deleteMidFinanceEntry(linked.id);
    }
  } catch {
    // Non-blocking finance reconciliation
  }
}

/**
 * Deletes all invoices (and their linked Finance rows) belonging to a deleted Meta folder.
 */
export async function deleteInvoicesForMetaFolder(
  taskId: string,
  metaFolderId: string
): Promise<void> {
  if (!taskId || !metaFolderId) return;
  const allInvoices = await getMidDataInvoices(taskId);
  const matching = allInvoices.filter(
    (inv) =>
      inv.project_type === 'meta' &&
      (inv.meta_folder_id === metaFolderId || inv.project_id === metaFolderId)
  );
  for (const inv of matching) {
    await deleteMidDataInvoice(taskId, inv.id);
  }
}
