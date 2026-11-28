import { supabase } from '@/lib/supabase/client';

export interface StudentProjectEntry {
  id: string;
  task_id: string;
  student_name: string;
  mobile_number: string;
  college_name: string;
  studying_year: string;
  location: string;
  project_domain: string;
  project_title: string;
  budget: number;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentProjectInput {
  student_name: string;
  mobile_number: string;
  college_name: string;
  studying_year: string;
  location: string;
  project_domain: string;
  project_title: string;
  budget: number;
}

export interface StudentProjectPaymentSchedule {
  id: string;
  student_project_id: string;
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

export interface StudentProjectDocument {
  id: string;
  student_project_id: string;
  name: string;
  file_type?: string;
  file_size?: number;
  file_data?: string;
  created_at: string;
}

export interface StudentProjectInvoice {
  id: string;
  student_project_id: string;
  name: string;
  invoice_number?: string;
  invoice_date?: string;
  amount?: number;
  file_type?: string;
  file_size?: number;
  file_data?: string;
  created_at: string;
}

export interface StudentProjectExpense {
  id: string;
  student_project_id: string;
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

const STORAGE_KEY_PREFIX = 'dm_mid_data_student_projects_';
const STORAGE_KEY_PAYMENTS = 'dm_mid_data_sp_payments';
const STORAGE_KEY_DOCS = 'dm_mid_data_sp_documents';
const STORAGE_KEY_INVOICES = 'dm_mid_data_sp_invoices';
const STORAGE_KEY_EXPENSES = 'dm_mid_data_sp_expenses';

function getLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function setLocalList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}

function isUUID(val?: string | null): boolean {
  return !!val && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);
}

function normalizeRow(row: StudentProjectEntry): StudentProjectEntry {
  return {
    ...row,
    budget: Number(row.budget || 0),
  };
}

// ==========================================
// 1. STUDENT PROJECT FOLDERS
// ==========================================

/** Fetches Student Project folder entries for MID DATA from Supabase with localStorage fallback. */
export async function getStudentProjectEntries(
  taskId: string,
  search?: string
): Promise<StudentProjectEntry[]> {
  let entries: StudentProjectEntry[] = [];

  if (isUUID(taskId)) {
    try {
      const { data, error } = await supabase
        .from('mid_data_student_projects')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const dbEntries = (data as StudentProjectEntry[]).map(normalizeRow);
        const localEntries = getLocalList<StudentProjectEntry>(`${STORAGE_KEY_PREFIX}${taskId}`).map(
          normalizeRow
        );
        const localMap = new Map(localEntries.map((e) => [e.id, e]));

        const merged = dbEntries.map((dbEntry) => {
          const local = localMap.get(dbEntry.id);
          if (local && local.updated_at > dbEntry.updated_at) {
            return local;
          }
          return dbEntry;
        });

        const dbIds = new Set(dbEntries.map((d) => d.id));
        localEntries.forEach((loc) => {
          if (!dbIds.has(loc.id)) {
            merged.unshift(loc);
          }
        });

        entries = merged.sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      } else {
        entries = getLocalList<StudentProjectEntry>(`${STORAGE_KEY_PREFIX}${taskId}`).map(normalizeRow);
      }
    } catch {
      entries = getLocalList<StudentProjectEntry>(`${STORAGE_KEY_PREFIX}${taskId}`).map(normalizeRow);
    }
  } else {
    entries = getLocalList<StudentProjectEntry>(`${STORAGE_KEY_PREFIX}${taskId}`).map(normalizeRow);
  }

  if (!search || !search.trim()) {
    return entries;
  }

  const q = search.trim().toLowerCase();
  return entries.filter((entry) =>
    [
      entry.student_name,
      entry.mobile_number,
      entry.college_name,
      entry.studying_year,
      entry.location,
      entry.project_domain,
      entry.project_title,
      String(entry.budget),
    ].some((field) => field && field.toLowerCase().includes(q))
  );
}

/** Creates and persists a new Student Project folder entry for MID DATA. */
export async function createStudentProjectEntry(
  taskId: string,
  input: StudentProjectInput,
  userId?: string
): Promise<StudentProjectEntry> {
  const now = new Date().toISOString();
  const newEntry: StudentProjectEntry = {
    id: crypto.randomUUID(),
    task_id: taskId,
    student_name: input.student_name.trim(),
    mobile_number: input.mobile_number.trim(),
    college_name: input.college_name.trim(),
    studying_year: input.studying_year.trim(),
    location: input.location.trim(),
    project_domain: input.project_domain.trim(),
    project_title: input.project_title.trim(),
    budget: Number(input.budget),
    created_by: userId || null,
    created_at: now,
    updated_at: now,
  };

  const storageKey = `${STORAGE_KEY_PREFIX}${taskId}`;
  const local = getLocalList<StudentProjectEntry>(storageKey);
  local.unshift(newEntry);
  setLocalList(storageKey, local);

  if (!isUUID(taskId)) {
    return newEntry;
  }

  try {
    const { data, error } = await supabase
      .from('mid_data_student_projects')
      .insert({
        id: newEntry.id,
        task_id: taskId,
        student_name: newEntry.student_name,
        mobile_number: newEntry.mobile_number,
        college_name: newEntry.college_name,
        studying_year: newEntry.studying_year,
        location: newEntry.location,
        project_domain: newEntry.project_domain,
        project_title: newEntry.project_title,
        budget: newEntry.budget,
        created_by: isUUID(userId) ? userId : null,
      })
      .select('*')
      .single();

    if (!error && data) {
      const saved = normalizeRow(data as StudentProjectEntry);
      const updated = getLocalList<StudentProjectEntry>(storageKey).map((e) =>
        e.id === newEntry.id ? saved : e
      );
      setLocalList(storageKey, updated);
      return saved;
    }
  } catch {
    // Local fallback already persisted
  }

  return newEntry;
}

/** Updates an existing Student Project entry in MID DATA and returns the updated entry. */
export async function updateStudentProjectEntry(
  taskId: string,
  entryId: string,
  input: StudentProjectInput
): Promise<StudentProjectEntry | null> {
  const now = new Date().toISOString();
  const updates = {
    student_name: input.student_name.trim(),
    mobile_number: input.mobile_number.trim(),
    college_name: input.college_name.trim(),
    studying_year: input.studying_year.trim(),
    location: input.location.trim(),
    project_domain: input.project_domain.trim(),
    project_title: input.project_title.trim(),
    budget: Number(input.budget),
    updated_at: now,
  };

  const storageKey = `${STORAGE_KEY_PREFIX}${taskId}`;
  let updatedEntry: StudentProjectEntry | null = null;
  const updatedLocal = getLocalList<StudentProjectEntry>(storageKey).map((e) => {
    if (e.id === entryId) {
      updatedEntry = { ...e, ...updates };
      return updatedEntry;
    }
    return e;
  });
  setLocalList(storageKey, updatedLocal);

  try {
    const { data, error } = await supabase
      .from('mid_data_student_projects')
      .update(updates)
      .eq('id', entryId)
      .select('*')
      .single();

    if (!error && data) {
      return normalizeRow(data as StudentProjectEntry);
    }
  } catch {
    // Local fallback already updated
  }

  return updatedEntry;
}

/** Updates only the budget of a Student Project folder. */
export async function updateStudentProjectBudget(
  taskId: string,
  entryId: string,
  budget: number
): Promise<void> {
  const now = new Date().toISOString();
  const storageKey = `${STORAGE_KEY_PREFIX}${taskId}`;
  const updatedLocal = getLocalList<StudentProjectEntry>(storageKey).map((e) =>
    e.id === entryId ? { ...e, budget, updated_at: now } : e
  );
  setLocalList(storageKey, updatedLocal);

  try {
    await supabase
      .from('mid_data_student_projects')
      .update({ budget, updated_at: now })
      .eq('id', entryId);
  } catch {
    // Ignore DB fallback error
  }
}

/** Deletes a Student Project entry and cleans up its child items. */
export async function deleteStudentProjectEntry(
  taskId: string,
  entryId: string
): Promise<void> {
  const storageKey = `${STORAGE_KEY_PREFIX}${taskId}`;
  const remaining = getLocalList<StudentProjectEntry>(storageKey).filter((e) => e.id !== entryId);
  setLocalList(storageKey, remaining);

  setLocalList(
    STORAGE_KEY_PAYMENTS,
    getLocalList<StudentProjectPaymentSchedule>(STORAGE_KEY_PAYMENTS).filter(
      (p) => p.student_project_id !== entryId
    )
  );
  setLocalList(
    STORAGE_KEY_DOCS,
    getLocalList<StudentProjectDocument>(STORAGE_KEY_DOCS).filter(
      (d) => d.student_project_id !== entryId
    )
  );
  setLocalList(
    STORAGE_KEY_INVOICES,
    getLocalList<StudentProjectInvoice>(STORAGE_KEY_INVOICES).filter(
      (i) => i.student_project_id !== entryId
    )
  );
  setLocalList(
    STORAGE_KEY_EXPENSES,
    getLocalList<StudentProjectExpense>(STORAGE_KEY_EXPENSES).filter(
      (e) => e.student_project_id !== entryId
    )
  );

  try {
    await supabase.from('mid_data_student_projects').delete().eq('id', entryId);
  } catch {
    // Local fallback already removed
  }
}

// ==========================================
// 2. PAYMENT SCHEDULES
// ==========================================

export async function getStudentProjectPayments(
  studentProjectId: string
): Promise<StudentProjectPaymentSchedule[]> {
  const localList = getLocalList<StudentProjectPaymentSchedule>(STORAGE_KEY_PAYMENTS);
  const localMap = new Map(localList.map((l) => [l.id, l]));

  try {
    const { data, error } = await supabase
      .from('mid_data_student_project_payments')
      .select('*')
      .eq('student_project_id', studentProjectId)
      .order('date', { ascending: true });

    if (!error && data) {
      const remoteList = (data as StudentProjectPaymentSchedule[]).map((row) => {
        const local = localMap.get(row.id);
        return {
          ...row,
          amount: Number(row.amount || 0),
          payment_method: row.payment_method || local?.payment_method || undefined,
          payment_method_custom: row.payment_method_custom || local?.payment_method_custom || undefined,
        };
      });
      const remoteIds = new Set(remoteList.map((r) => r.id));
      const extraLocal = localList.filter(
        (p) => p.student_project_id === studentProjectId && !remoteIds.has(p.id)
      );
      return [...remoteList, ...extraLocal];
    }
  } catch {}

  return localList.filter((p) => p.student_project_id === studentProjectId);
}

export async function createStudentProjectPayment(
  data: Omit<StudentProjectPaymentSchedule, 'id' | 'created_at' | 'updated_at'>
): Promise<StudentProjectPaymentSchedule> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const newSchedule: StudentProjectPaymentSchedule = {
    ...data,
    id: newId,
    amount: Number(data.amount || 0),
    payment_method: data.payment_method || undefined,
    payment_method_custom: data.payment_method_custom || undefined,
    created_at: now,
    updated_at: now,
  };

  setLocalList(STORAGE_KEY_PAYMENTS, [
    ...getLocalList<StudentProjectPaymentSchedule>(STORAGE_KEY_PAYMENTS),
    newSchedule,
  ]);

  try {
    const { data: res, error } = await supabase
      .from('mid_data_student_project_payments')
      .insert({
        id: newId,
        student_project_id: data.student_project_id,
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

    if (!error && res) {
      return { ...res, amount: Number(res.amount || 0) } as StudentProjectPaymentSchedule;
    }
  } catch {}

  return newSchedule;
}

export async function updateStudentProjectPayment(
  id: string,
  updates: Partial<StudentProjectPaymentSchedule>
): Promise<void> {
  const now = new Date().toISOString();
  const updated = getLocalList<StudentProjectPaymentSchedule>(STORAGE_KEY_PAYMENTS).map((p) =>
    p.id === id ? { ...p, ...updates, updated_at: now } : p
  );
  setLocalList(STORAGE_KEY_PAYMENTS, updated);

  if (!isUUID(id)) {
    return;
  }

  const dbPayload: Record<string, unknown> = { updated_at: now };
  if (updates.title !== undefined) dbPayload.title = updates.title;
  if (updates.date !== undefined) dbPayload.date = updates.date;
  if (updates.amount !== undefined) dbPayload.amount = Number(updates.amount || 0);
  if (updates.status !== undefined) dbPayload.status = updates.status;
  if (updates.payment_method !== undefined) dbPayload.payment_method = updates.payment_method || null;
  if (updates.payment_method_custom !== undefined) {
    dbPayload.payment_method_custom = updates.payment_method_custom || null;
  }
  if (updates.notes !== undefined) dbPayload.notes = updates.notes || null;

  try {
    await supabase
      .from('mid_data_student_project_payments')
      .update(dbPayload)
      .eq('id', id);
  } catch {}
}

export async function deleteStudentProjectPayment(id: string): Promise<void> {
  setLocalList(
    STORAGE_KEY_PAYMENTS,
    getLocalList<StudentProjectPaymentSchedule>(STORAGE_KEY_PAYMENTS).filter((p) => p.id !== id)
  );
  try {
    await supabase.from('mid_data_student_project_payments').delete().eq('id', id);
  } catch {}
}

// ==========================================
// 3. DOCUMENTS
// ==========================================

export async function getStudentProjectDocuments(
  studentProjectId: string
): Promise<StudentProjectDocument[]> {
  try {
    const { data, error } = await supabase
      .from('mid_data_student_project_documents')
      .select('*')
      .eq('student_project_id', studentProjectId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      return data as StudentProjectDocument[];
    }
  } catch {}

  return getLocalList<StudentProjectDocument>(STORAGE_KEY_DOCS).filter(
    (d) => d.student_project_id === studentProjectId
  );
}

export async function uploadStudentProjectDocument(
  studentProjectId: string,
  file: File
): Promise<StudentProjectDocument> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const fileData = await fileToBase64(file);

  const newDoc: StudentProjectDocument = {
    id: newId,
    student_project_id: studentProjectId,
    name: file.name,
    file_type: file.type || file.name.split('.').pop() || 'file',
    file_size: file.size,
    file_data: fileData,
    created_at: now,
  };

  setLocalList(STORAGE_KEY_DOCS, [
    newDoc,
    ...getLocalList<StudentProjectDocument>(STORAGE_KEY_DOCS),
  ]);

  try {
    const { data: res, error } = await supabase
      .from('mid_data_student_project_documents')
      .insert({
        id: newId,
        student_project_id: studentProjectId,
        name: newDoc.name,
        file_type: newDoc.file_type,
        file_size: newDoc.file_size,
        file_data: newDoc.file_data,
      })
      .select('*')
      .single();

    if (!error && res) {
      return res as StudentProjectDocument;
    }
  } catch {}

  return newDoc;
}

export async function deleteStudentProjectDocument(id: string): Promise<void> {
  setLocalList(
    STORAGE_KEY_DOCS,
    getLocalList<StudentProjectDocument>(STORAGE_KEY_DOCS).filter((d) => d.id !== id)
  );
  try {
    await supabase.from('mid_data_student_project_documents').delete().eq('id', id);
  } catch {}
}

// ==========================================
// 4. INVOICES
// ==========================================

export async function getStudentProjectInvoices(
  studentProjectId: string
): Promise<StudentProjectInvoice[]> {
  try {
    const { data, error } = await supabase
      .from('mid_data_student_project_invoices')
      .select('*')
      .eq('student_project_id', studentProjectId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      return (data as StudentProjectInvoice[]).map((row) => ({
        ...row,
        amount: Number(row.amount || 0),
      }));
    }
  } catch {}

  return getLocalList<StudentProjectInvoice>(STORAGE_KEY_INVOICES).filter(
    (i) => i.student_project_id === studentProjectId
  );
}

export async function uploadStudentProjectInvoice(
  studentProjectId: string,
  file: File,
  meta?: { invoice_date?: string; amount?: number }
): Promise<StudentProjectInvoice> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const fileData = await fileToBase64(file);

  const newInvoice: StudentProjectInvoice = {
    id: newId,
    student_project_id: studentProjectId,
    name: file.name,
    invoice_date: meta?.invoice_date || now.split('T')[0],
    amount: Number(meta?.amount || 0),
    file_type: file.type || file.name.split('.').pop() || 'pdf',
    file_size: file.size,
    file_data: fileData,
    created_at: now,
  };

  setLocalList(STORAGE_KEY_INVOICES, [
    newInvoice,
    ...getLocalList<StudentProjectInvoice>(STORAGE_KEY_INVOICES),
  ]);

  try {
    const { data: res, error } = await supabase
      .from('mid_data_student_project_invoices')
      .insert({
        id: newId,
        student_project_id: studentProjectId,
        name: newInvoice.name,
        invoice_date: newInvoice.invoice_date,
        amount: newInvoice.amount,
        file_type: newInvoice.file_type,
        file_size: newInvoice.file_size,
        file_data: newInvoice.file_data,
      })
      .select('*')
      .single();

    if (!error && res) {
      return { ...res, amount: Number(res.amount || 0) } as StudentProjectInvoice;
    }
  } catch {}

  return newInvoice;
}

export async function deleteStudentProjectInvoice(id: string): Promise<void> {
  setLocalList(
    STORAGE_KEY_INVOICES,
    getLocalList<StudentProjectInvoice>(STORAGE_KEY_INVOICES).filter((i) => i.id !== id)
  );
  try {
    await supabase.from('mid_data_student_project_invoices').delete().eq('id', id);
  } catch {}
}

// ==========================================
// 5. EXPENSES
// ==========================================

export async function getStudentProjectExpenses(
  studentProjectId: string
): Promise<StudentProjectExpense[]> {
  try {
    const { data, error } = await supabase
      .from('mid_data_student_project_expenses')
      .select('*')
      .eq('student_project_id', studentProjectId)
      .order('date', { ascending: false });

    if (!error && data) {
      return (data as StudentProjectExpense[]).map((row) => ({
        ...row,
        amount: Number(row.amount || 0),
      }));
    }
  } catch {}

  return getLocalList<StudentProjectExpense>(STORAGE_KEY_EXPENSES).filter(
    (e) => e.student_project_id === studentProjectId
  );
}

export async function createStudentProjectExpense(
  data: Omit<StudentProjectExpense, 'id' | 'created_at' | 'updated_at'>,
  receiptFile?: File
): Promise<StudentProjectExpense> {
  const newId = crypto.randomUUID();
  const now = new Date().toISOString();

  let receiptUrl: string | undefined;
  let receiptName: string | undefined;
  if (receiptFile) {
    receiptUrl = await fileToBase64(receiptFile);
    receiptName = receiptFile.name;
  }

  const newExpense: StudentProjectExpense = {
    ...data,
    id: newId,
    amount: Number(data.amount || 0),
    receipt_name: receiptName || data.receipt_name,
    receipt_url: receiptUrl || data.receipt_url,
    created_at: now,
    updated_at: now,
  };

  setLocalList(STORAGE_KEY_EXPENSES, [
    newExpense,
    ...getLocalList<StudentProjectExpense>(STORAGE_KEY_EXPENSES),
  ]);

  try {
    const { data: res, error } = await supabase
      .from('mid_data_student_project_expenses')
      .insert({
        id: newId,
        student_project_id: data.student_project_id,
        title: data.title.trim(),
        category: (data.category || 'General').trim(),
        description: data.description?.trim() || null,
        date: data.date,
        amount: newExpense.amount,
        receipt_name: newExpense.receipt_name || null,
        receipt_url: newExpense.receipt_url || null,
      })
      .select('*')
      .single();

    if (!error && res) {
      return { ...res, amount: Number(res.amount || 0) } as StudentProjectExpense;
    }
  } catch {}

  return newExpense;
}

export async function updateStudentProjectExpense(
  id: string,
  updates: Partial<StudentProjectExpense>,
  newReceiptFile?: File
): Promise<void> {
  const now = new Date().toISOString();
  let receiptUrl = updates.receipt_url;
  let receiptName = updates.receipt_name;
  if (newReceiptFile) {
    receiptUrl = await fileToBase64(newReceiptFile);
    receiptName = newReceiptFile.name;
  }

  const payload: Partial<StudentProjectExpense> = {
    ...updates,
    updated_at: now,
  };
  if (receiptUrl !== undefined) payload.receipt_url = receiptUrl;
  if (receiptName !== undefined) payload.receipt_name = receiptName;

  const updated = getLocalList<StudentProjectExpense>(STORAGE_KEY_EXPENSES).map((e) =>
    e.id === id ? { ...e, ...payload } : e
  );
  setLocalList(STORAGE_KEY_EXPENSES, updated);

  try {
    await supabase.from('mid_data_student_project_expenses').update(payload).eq('id', id);
  } catch {}
}

export async function deleteStudentProjectExpense(id: string): Promise<void> {
  setLocalList(
    STORAGE_KEY_EXPENSES,
    getLocalList<StudentProjectExpense>(STORAGE_KEY_EXPENSES).filter((e) => e.id !== id)
  );
  try {
    await supabase.from('mid_data_student_project_expenses').delete().eq('id', id);
  } catch {}
}
