import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';
import {
  calculateFinanceExpenseSummary,
  getFinanceEntries,
  type FinanceEntry,
  type FinanceExpenseSummary,
} from '@/services/financeService';
import {
  getMidFinanceEntries,
  mapMidPersonClassification,
  type MidFinanceEntry,
} from '@/services/midFinanceService';
import { getActiveTasks } from '@/services/taskService';

export const DEFAULT_FINANCE_EMAIL_FROM = 'admin@dm.com';
export const DEFAULT_FINANCE_EMAIL_TO = 'tripoexecutivelead@gmail.com';
export const DEFAULT_FINANCE_EMAIL_SUBJECT = 'This Month Finance Report';

export interface FinanceEmailTemplateSettings {
  from_email: string;
  to_email: string;
  subject: string;
  custom_body: string | null;
  auto_send_enabled: boolean;
  schedule_day_mode: 'last_day' | 'custom_day';
  schedule_day_of_month: number | null;
  schedule_time_ist: string; // HH:MM (24-hour Asia/Kolkata)
  updated_at?: string;
}

export interface FinanceEmailHistoryRecord {
  id: string;
  sent_at: string;
  from_email: string;
  to_email: string;
  subject: string;
  report_month: string;
  report_year: number;
  report_month_num: number;
  trigger_type: 'Manual' | 'Automatic';
  status: 'Processing' | 'Success' | 'Failed';
  attempt_number: number;
  provider_name?: string | null;
  provider_message_id?: string | null;
  error_message?: string | null;
}

export interface FinanceEmailProviderStatus {
  reachable: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none' | 'unknown';
  smtpFromEmail?: string | null;
  allowedSenders: string[];
  missingItems: string[];
  statusError?: string;
}

export interface FinanceCategoryReportRow {
  category: string;
  count: number;
  income: number;
  expenses: number;
  net: number;
}

export interface FinancePeriodReportSummary {
  entries: FinanceEntry[];
  componentSummary: FinanceExpenseSummary;
  totalIncome: number;
  totalExpenses: number;
  balance: number;
  categories: FinanceCategoryReportRow[];
}

export interface FinanceKolkataPeriodInfo {
  reportMonth: string; // YYYY-MM
  year: number;
  month: number;
  monthLabel: string;
  reportingPeriod: string;
  generatedAtDisplay: string;
}

export interface MidFinancePeriodReportSummary {
  entries: MidFinanceEntry[];
  incomingTotal: number;
  outgoingTotal: number;
  overallTotal: number;
  netFlow: number;
}

export interface FinanceEmailPreviewReport {
  context: FinanceKolkataPeriodInfo;
  monthly: FinancePeriodReportSummary;
  overall: FinancePeriodReportSummary;
  midMonthly: MidFinancePeriodReportSummary;
  midOverall: MidFinancePeriodReportSummary;
  defaultBody: string;
}

const LOCAL_SETTINGS_KEY = 'dm_finance_email_template_settings';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function isValidFinanceEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function getDefaultFinanceEmailSettings(): FinanceEmailTemplateSettings {
  return {
    from_email: DEFAULT_FINANCE_EMAIL_FROM,
    to_email: DEFAULT_FINANCE_EMAIL_TO,
    subject: DEFAULT_FINANCE_EMAIL_SUBJECT,
    custom_body: null,
    auto_send_enabled: true,
    schedule_day_mode: 'last_day',
    schedule_day_of_month: null,
    schedule_time_ist: '23:59',
  };
}

/** Computes current month and timestamps strictly in Asia/Kolkata timezone. */
export function getAsiaKolkataPeriodInfo(referenceDate: Date = new Date()): FinanceKolkataPeriodInfo {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(referenceDate);

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = Number(getPart('year'));
  const month = Number(getPart('month'));
  const day = getPart('day');
  const hour24 = Number(getPart('hour'));
  const minute = getPart('minute');
  const second = getPart('second');

  const mm = String(month).padStart(2, '0');
  const reportMonth = `${year}-${mm}`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const shortMonth = SHORT_MONTHS[month - 1] || mm;
  const fullMonth = MONTH_NAMES[month - 1] || mm;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  return {
    reportMonth,
    year,
    month,
    monthLabel: `${fullMonth} ${year}`,
    reportingPeriod: `01 ${shortMonth} ${year} – ${String(lastDay).padStart(2, '0')} ${shortMonth} ${year} (Asia/Kolkata)`,
    generatedAtDisplay: `${day} ${shortMonth} ${year}, ${String(hour12).padStart(2, '0')}:${minute}:${second} ${ampm} IST`,
  };
}

function isIncomeFinanceEntry(entry: FinanceEntry): boolean {
  const cat = (entry.category || '').trim().toLowerCase();
  const person = (entry.person || '').trim().toLowerCase();
  return (
    cat === 'income' ||
    cat === 'incoming' ||
    cat.startsWith('income ') ||
    person === 'incoming' ||
    person === 'income'
  );
}

function summarizeFinanceEntries(entries: FinanceEntry[]): FinancePeriodReportSummary {
  const sorted = [...entries].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  const incomeEntries = sorted.filter(isIncomeFinanceEntry);
  const expenseEntries = sorted.filter((e) => !isIncomeFinanceEntry(e));

  const componentSummary = calculateFinanceExpenseSummary(expenseEntries);
  const totalIncome = incomeEntries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalExpenses =
    componentSummary.overallTotal > 0 || expenseEntries.length === 0
      ? componentSummary.overallTotal
      : expenseEntries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const balance = totalIncome - totalExpenses;

  const categoryMap = new Map<string, FinanceCategoryReportRow>();
  for (const entry of sorted) {
    const catName = (entry.category || 'Uncategorized').trim() || 'Uncategorized';
    const curr = categoryMap.get(catName) || {
      category: catName,
      count: 0,
      income: 0,
      expenses: 0,
      net: 0,
    };
    const amt = Number(entry.amount) || 0;
    curr.count += 1;
    if (isIncomeFinanceEntry(entry)) {
      curr.income += amt;
    } else {
      curr.expenses += amt;
    }
    curr.net = curr.income - curr.expenses;
    categoryMap.set(catName, curr);
  }

  return {
    entries: sorted,
    componentSummary,
    totalIncome,
    totalExpenses,
    balance,
    categories: Array.from(categoryMap.values()).sort(
      (a, b) => b.expenses + b.income - (a.expenses + a.income)
    ),
  };
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function formatInrPdf(amount: number): string {
  const n = Number(amount) || 0;
  const sign = n < 0 ? '-' : '';
  return `${sign}Rs. ${Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function summarizeMidFinanceEntries(entries: MidFinanceEntry[]): MidFinancePeriodReportSummary {
  const sorted = [...entries].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  let incoming = 0;
  let outgoing = 0;

  for (const entry of sorted) {
    const amt = Number(entry.amount) || 0;
    const p = (entry.person || '').trim();
    if (entry.incoming_amount != null || entry.outgoing_amount != null) {
      incoming += Number(entry.incoming_amount) || 0;
      outgoing += Number(entry.outgoing_amount) || 0;
    } else if (entry.deepak_amount != null || entry.elumugam_amount != null) {
      incoming += Number(entry.deepak_amount) || 0;
      outgoing += Number(entry.elumugam_amount) || 0;
    } else if (p === 'Incoming' || p === 'Deepak') {
      incoming += amt;
    } else if (p === 'Outgoing' || p === 'Elumugam') {
      outgoing += amt;
    } else if (
      p === 'Incoming + Outgoing' ||
      p === 'Incoming+Outgoing' ||
      p === 'Elumugam+Deepak' ||
      p === 'Elumugam + Deepak'
    ) {
      incoming += amt / 2;
      outgoing += amt / 2;
    } else {
      incoming += amt;
    }
  }

  return {
    entries: sorted,
    incomingTotal: incoming,
    outgoingTotal: outgoing,
    overallTotal: incoming + outgoing,
    netFlow: incoming - outgoing,
  };
}

export function buildDefaultFinanceEmailBody(
  context: FinanceKolkataPeriodInfo,
  monthly: FinancePeriodReportSummary,
  overall: FinancePeriodReportSummary,
  midMonthly?: MidFinancePeriodReportSummary,
  midOverall?: MidFinancePeriodReportSummary
): string {
  const lines: string[] = [
    'Hello Team,',
    '',
    `Please find below the ${context.monthLabel} Finance Report and MID DATA Finance Report along with the two attached PDF reports.`,
    '',
    'REPORT DETAILS',
    `Reporting Period: ${context.reportingPeriod}`,
    `Generated On: ${context.generatedAtDisplay}`,
    '',
    `1. FINANCE TASK — CURRENT MONTH SUMMARY (${context.monthLabel})`,
    `- Total Income: ${formatInr(monthly.totalIncome)}`,
    `- Total Expenses: ${formatInr(monthly.totalExpenses)}`,
    `- Net Balance / Profit: ${formatInr(monthly.balance)}`,
    `- Transactions Count: ${monthly.entries.length}`,
    '',
    `COMPONENT BREAKDOWN (${context.monthLabel})`,
    `- Deepak Amount: ${formatInr(monthly.componentSummary.deepakTotal)}`,
    `- Elumugam Amount: ${formatInr(monthly.componentSummary.elumugamTotal)}`,
    `- MID Amount: ${formatInr(monthly.componentSummary.midTotal)}`,
    `- Deepak + MID Total: ${formatInr(monthly.componentSummary.deepakMidTotal)}`,
    `- Elumugam + MID Total: ${formatInr(monthly.componentSummary.elumugamMidTotal)}`,
    '',
    `CATEGORY-WISE DETAILS (${context.monthLabel})`,
  ];

  if (monthly.categories.length === 0) {
    lines.push(`- No transactions recorded for ${context.monthLabel}.`);
  } else {
    for (const c of monthly.categories) {
      lines.push(
        `- ${c.category} (${c.count} ${c.count === 1 ? 'entry' : 'entries'}): Income ${formatInr(c.income)} | Expenses ${formatInr(c.expenses)} | Net ${formatInr(c.net)}`
      );
    }
  }

  lines.push(
    '',
    'FINANCE TASK — OVERALL HISTORICAL SUMMARY (ALL RECORDS)',
    `- Total Historical Records: ${overall.entries.length}`,
    `- Overall Total Income: ${formatInr(overall.totalIncome)}`,
    `- Overall Total Expenses: ${formatInr(overall.totalExpenses)}`,
    `- Overall Balance / Profit: ${formatInr(overall.balance)}`
  );

  if (midMonthly && midOverall) {
    lines.push(
      '',
      `2. MID DATA FINANCE SECTION — CURRENT MONTH SUMMARY (${context.monthLabel})`,
      `- Incoming Amount: ${formatInr(midMonthly.incomingTotal)}`,
      `- Outgoing Amount: ${formatInr(midMonthly.outgoingTotal)}`,
      `- Total Amount: ${formatInr(midMonthly.overallTotal)}`,
      `- Net Flow (Incoming - Outgoing): ${formatInr(midMonthly.netFlow)}`,
      `- Transactions Count: ${midMonthly.entries.length}`,
      '',
      'MID DATA FINANCE SECTION — OVERALL HISTORICAL SUMMARY (ALL RECORDS)',
      `- Total Historical Records: ${midOverall.entries.length}`,
      `- Overall Incoming Amount: ${formatInr(midOverall.incomingTotal)}`,
      `- Overall Outgoing Amount: ${formatInr(midOverall.outgoingTotal)}`,
      `- Overall Total Amount: ${formatInr(midOverall.overallTotal)}`,
      `- Overall Net Flow: ${formatInr(midOverall.netFlow)}`
    );
  }

  lines.push(
    '',
    'ATTACHED REPORTS (PDF ONLY)',
    '1. Finance_Report.pdf',
    '2. MID_DATA_Finance_Report.pdf',
    '',
    'Regards,',
    'DM Finance Reporting'
  );

  return lines.join('\n');
}

/** Fetches the latest real Finance & MID DATA Finance database entries and generates live current-month + historical reports. */
export async function generateLiveFinanceEmailPreview(
  taskId?: string,
  fallbackEntries?: FinanceEntry[]
): Promise<FinanceEmailPreviewReport> {
  const context = getAsiaKolkataPeriodInfo(new Date());

  let financeTaskId = taskId || 'finance';
  let midDataTaskId = 'mid-finance';
  try {
    const activeTasks = await getActiveTasks();
    if (!taskId) {
      const fTask = activeTasks.find((t) => t.name.trim().toLowerCase() === 'finance');
      if (fTask) financeTaskId = fTask.id;
    }
    const midTask = activeTasks.find((t) => {
      const lower = t.name.trim().toLowerCase();
      return lower === 'mid data' || lower.replace(/\s+/g, '') === 'middata';
    });
    if (midTask) midDataTaskId = midTask.id;
  } catch {
    // Fallback to non-UUID identifiers which query all entries for authorized admins
  }

  const [latestFinanceRes, latestMidRes] = await Promise.allSettled([
    getFinanceEntries(financeTaskId, '', 'All'),
    getMidFinanceEntries(midDataTaskId, '', 'All'),
  ]);

  let latestEntries: FinanceEntry[] =
    latestFinanceRes.status === 'fulfilled'
      ? latestFinanceRes.value
      : fallbackEntries || [];

  if (latestEntries.length === 0 && fallbackEntries && fallbackEntries.length > 0) {
    latestEntries = fallbackEntries;
  }

  const latestMidEntries: MidFinanceEntry[] =
    latestMidRes.status === 'fulfilled' ? latestMidRes.value : [];

  const active = latestEntries.filter((e) => !e.is_deleted && !e.deleted_at);
  const monthlyEntries = active.filter((e) =>
    String(e.date || '').trim().startsWith(context.reportMonth)
  );

  const activeMid = latestMidEntries.filter((e) => !e.is_deleted && !e.deleted_at);
  const monthlyMidEntries = activeMid.filter((e) =>
    String(e.date || '').trim().startsWith(context.reportMonth)
  );

  const monthly = summarizeFinanceEntries(monthlyEntries);
  const overall = summarizeFinanceEntries(active);
  const midMonthly = summarizeMidFinanceEntries(monthlyMidEntries);
  const midOverall = summarizeMidFinanceEntries(activeMid);

  return {
    context,
    monthly,
    overall,
    midMonthly,
    midOverall,
    defaultBody: buildDefaultFinanceEmailBody(
      context,
      monthly,
      overall,
      midMonthly,
      midOverall
    ),
  };
}

export async function getFinanceEmailSettings(): Promise<FinanceEmailTemplateSettings> {
  const defaults = getDefaultFinanceEmailSettings();
  try {
    const { data, error } = await supabase
      .from('finance_email_settings')
      .select('*')
      .eq('id', true)
      .maybeSingle();

    if (!error && data) {
      const merged: FinanceEmailTemplateSettings = {
        from_email: data.from_email || defaults.from_email,
        to_email: data.to_email || defaults.to_email,
        subject: data.subject || defaults.subject,
        custom_body: data.custom_body ?? null,
        auto_send_enabled:
          typeof data.auto_send_enabled === 'boolean'
            ? data.auto_send_enabled
            : defaults.auto_send_enabled,
        schedule_day_mode:
          data.schedule_day_mode === 'custom_day' ? 'custom_day' : 'last_day',
        schedule_day_of_month:
          data.schedule_day_of_month != null ? Number(data.schedule_day_of_month) : null,
        schedule_time_ist: data.schedule_time_ist || '23:59',
        updated_at: data.updated_at,
      };
      try {
        localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(merged));
      } catch {}
      return merged;
    }
  } catch {}

  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (raw) {
      return { ...defaults, ...JSON.parse(raw) };
    }
  } catch {}

  return defaults;
}

export async function saveFinanceEmailSettings(
  settings: FinanceEmailTemplateSettings
): Promise<FinanceEmailTemplateSettings> {
  const fromEmail = settings.from_email.trim();
  const toEmail = settings.to_email.trim();
  const subject = settings.subject.trim() || DEFAULT_FINANCE_EMAIL_SUBJECT;

  if (!isValidFinanceEmail(fromEmail)) {
    throw new Error('Please enter a valid From Email address.');
  }
  if (!isValidFinanceEmail(toEmail)) {
    throw new Error('Please enter a valid To Email address.');
  }

  if (
    settings.schedule_day_mode === 'custom_day' &&
    (!settings.schedule_day_of_month ||
      settings.schedule_day_of_month < 1 ||
      settings.schedule_day_of_month > 28)
  ) {
    throw new Error('Custom schedule day must be between 1 and 28.');
  }

  if (!/^\d{2}:\d{2}$/.test(settings.schedule_time_ist || '')) {
    throw new Error('Please select a valid schedule time (HH:MM Asia/Kolkata).');
  }

  const sessionUser = await getSessionUser();
  const now = new Date().toISOString();

  const payload = {
    id: true,
    from_email: fromEmail,
    to_email: toEmail,
    subject,
    custom_body: settings.custom_body?.trim() ? settings.custom_body.trim() : null,
    auto_send_enabled: Boolean(settings.auto_send_enabled),
    schedule_day_mode: settings.schedule_day_mode,
    schedule_day_of_month:
      settings.schedule_day_mode === 'custom_day' ? settings.schedule_day_of_month : null,
    schedule_time_ist: settings.schedule_time_ist,
    updated_by: sessionUser?.id || null,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from('finance_email_settings')
    .upsert(payload, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'Failed to save Email Template settings.');
  }

  const saved: FinanceEmailTemplateSettings = {
    from_email: data.from_email,
    to_email: data.to_email,
    subject: data.subject,
    custom_body: data.custom_body ?? null,
    auto_send_enabled: Boolean(data.auto_send_enabled),
    schedule_day_mode: data.schedule_day_mode === 'custom_day' ? 'custom_day' : 'last_day',
    schedule_day_of_month:
      data.schedule_day_of_month != null ? Number(data.schedule_day_of_month) : null,
    schedule_time_ist: data.schedule_time_ist || '23:59',
    updated_at: data.updated_at,
  };

  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(saved));
  } catch {}

  return saved;
}

export async function getFinanceEmailHistory(): Promise<FinanceEmailHistoryRecord[]> {
  const { data, error } = await supabase
    .from('finance_email_history')
    .select('*')
    .order('sent_at', { ascending: false })
    .limit(50);

  if (error) {
    // Missing table before migration should not crash modal; bubble permission errors cleanly
    if (error.code === '42P01' || (error.message || '').includes('does not exist')) {
      return [];
    }
    throw new Error(error.message || 'Failed to fetch email sending history.');
  }

  return (data || []) as FinanceEmailHistoryRecord[];
}

async function parseEdgeFunctionError(err: unknown): Promise<string> {
  if (err && typeof err === 'object' && 'context' in err) {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.clone().json()) as { error?: string; message?: string };
        if (body?.error) return body.error;
        if (body?.message) return body.message;
      } catch {}
    }
  }
  return err instanceof Error ? err.message : 'Failed to communicate with Finance email service.';
}

export async function checkFinanceEmailProviderStatus(): Promise<FinanceEmailProviderStatus> {
  try {
    const { data, error } = await supabase.functions.invoke('finance-monthly-email-report', {
      body: { action: 'config_status' },
    });

    if (error) {
      const msg = await parseEdgeFunctionError(error);
      return {
        reachable: false,
        configured: false,
        provider: 'unknown',
        allowedSenders: [],
        missingItems: [
          'Deploy Supabase Edge Function "finance-monthly-email-report" and configure email provider secrets (RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS).',
        ],
        statusError: msg,
      };
    }

    return {
      reachable: true,
      configured: Boolean(data?.configured),
      provider: (data?.provider as FinanceEmailProviderStatus['provider']) || 'none',
      smtpFromEmail:
        typeof data?.smtpFromEmail === 'string' && data.smtpFromEmail.trim()
          ? data.smtpFromEmail.trim()
          : null,
      allowedSenders: Array.isArray(data?.allowedSenders) ? data.allowedSenders : [],
      missingItems: Array.isArray(data?.missingItems) ? data.missingItems : [],
    };
  } catch (err) {
    return {
      reachable: false,
      configured: false,
      provider: 'unknown',
      allowedSenders: [],
      missingItems: [
        'Deploy Supabase Edge Function "finance-monthly-email-report" to enable backend email sending.',
      ],
      statusError: err instanceof Error ? err.message : 'Edge Function unreachable.',
    };
  }
}

export async function sendFinanceEmailReportManual(params: {
  fromEmail: string;
  toEmail: string;
  subject: string;
  customBody: string | null;
}): Promise<{
  historyId?: string;
  provider?: string;
  monthlyCount?: number;
  overallCount?: number;
}> {
  const fromEmail = params.fromEmail.trim();
  const toEmail = params.toEmail.trim();
  const subject = params.subject.trim() || DEFAULT_FINANCE_EMAIL_SUBJECT;

  if (!isValidFinanceEmail(fromEmail)) {
    throw new Error('Please enter a valid From Email address.');
  }
  if (!isValidFinanceEmail(toEmail)) {
    throw new Error('Please enter a valid To Email address.');
  }

  const { data, error } = await supabase.functions.invoke('finance-monthly-email-report', {
    body: {
      triggerType: 'Manual',
      fromEmail,
      toEmail,
      subject,
      customBody: params.customBody?.trim() ? params.customBody.trim() : null,
    },
  });

  if (error) {
    const detailedMessage = await parseEdgeFunctionError(error);
    throw new Error(detailedMessage);
  }

  if (data?.error) {
    throw new Error(String(data.error));
  }

  if (!data?.success) {
    throw new Error('Email provider did not confirm successful delivery.');
  }

  return data;
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

/** Downloads a CSV copy of either the Monthly or Complete Historical Finance report locally. */
export function downloadFinanceEmailCsvAttachment(
  fileName: string,
  entries: FinanceEntry[]
): void {
  const headers = [
    'S.No',
    'Date',
    'Item',
    'Category',
    'Description',
    'Person',
    'Deepak Amount (INR)',
    'Elumugam Amount (INR)',
    'MID Amount (INR)',
    'Total Amount (INR)',
  ];
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...entries.map((entry, idx) =>
      [
        idx + 1,
        entry.date || '',
        entry.item || '',
        entry.category || '',
        entry.description || '',
        entry.person || '',
        entry.deepak_amount != null ? Number(entry.deepak_amount).toFixed(2) : '',
        entry.elumugam_amount != null ? Number(entry.elumugam_amount).toFixed(2) : '',
        entry.mid_amount != null ? Number(entry.mid_amount).toFixed(2) : '',
        (Number(entry.amount) || 0).toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function appendFinancePdfSection(
  doc: InstanceType<typeof import('jspdf').default>,
  autoTable: typeof import('jspdf-autotable').default,
  title: string,
  subtitle: string,
  context: FinanceKolkataPeriodInfo,
  period: FinancePeriodReportSummary
): void {
  doc.setFillColor(13, 13, 13);
  doc.rect(10, 10, 277, 22, 'F');
  doc.setDrawColor(0, 229, 240);
  doc.setLineWidth(0.6);
  doc.line(10, 32, 287, 32);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(title, 15, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(189, 189, 189);
  doc.text(`${subtitle}  |  Generated: ${context.generatedAtDisplay}`, 15, 27);

  const cards = [
    { label: 'TOTAL INCOME', val: formatInrPdf(period.totalIncome) },
    { label: 'TOTAL EXPENSES', val: formatInrPdf(period.totalExpenses) },
    { label: 'BALANCE / PROFIT', val: formatInrPdf(period.balance) },
    { label: 'DEEPAK', val: formatInrPdf(period.componentSummary.deepakTotal) },
    { label: 'ELUMUGAM', val: formatInrPdf(period.componentSummary.elumugamTotal) },
    { label: 'MID AMOUNT', val: formatInrPdf(period.componentSummary.midTotal) },
  ];

  cards.forEach((c, i) => {
    const x = 10 + i * 46.5;
    const w = 44.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, 37, w, 15, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, x + 2.5, 42);

    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(c.val, x + 2.5, 48.8);
  });

  let y = 57;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Category-Wise Breakdown', 10, y);

  autoTable(doc, {
    startY: y + 2,
    head: [['Category', 'Entries', 'Income', 'Expenses', 'Net Balance']],
    body:
      period.categories.length > 0
        ? period.categories.map((c) => [
            c.category,
            String(c.count),
            formatInrPdf(c.income),
            formatInrPdf(c.expenses),
            formatInrPdf(c.net),
          ])
        : [['No entries recorded', '0', formatInrPdf(0), formatInrPdf(0), formatInrPdf(0)]],
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    margin: { left: 10, right: 10 },
  });

  const lastY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 95;
  y = lastY + 8;
  if (y > 175) {
    doc.addPage();
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Finance Transaction Records (${period.entries.length})`, 10, y);

  autoTable(doc, {
    startY: y + 2,
    head: [['S.No', 'Date', 'Item', 'Category', 'Description', 'Person', 'Amount']],
    body:
      period.entries.length > 0
        ? period.entries.map((entry, idx) => [
            String(idx + 1),
            entry.date || '',
            entry.item || '',
            entry.category || '',
            entry.description || '--',
            entry.person || '',
            formatInrPdf(entry.amount),
          ])
        : [
            [
              '-',
              '-',
              'No Finance transactions found for this reporting scope',
              '-',
              '-',
              '-',
              formatInrPdf(0),
            ],
          ],
    styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 24 },
      2: { cellWidth: 44 },
      3: { cellWidth: 30 },
      4: { cellWidth: 94 },
      5: { cellWidth: 36 },
      6: { cellWidth: 37, halign: 'right' },
    },
    margin: { left: 10, right: 10 },
  });
}

/** Generates & downloads Finance_Report.pdf (Monthly + Historical) matching email attachment #1. */
export async function downloadFinanceReportPdfAttachment(
  preview: FinanceEmailPreviewReport
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  appendFinancePdfSection(
    doc,
    autoTable,
    `Finance Report - ${preview.context.monthLabel} (Monthly)`,
    `Period: ${preview.context.reportingPeriod}`,
    preview.context,
    preview.monthly
  );

  doc.addPage();
  appendFinancePdfSection(
    doc,
    autoTable,
    'Complete Finance Report (All Historical Records)',
    `All-Time Records (${preview.overall.entries.length} transactions)`,
    preview.context,
    preview.overall
  );

  doc.save('Finance_Report.pdf');
}

function appendMidFinancePdfSection(
  doc: InstanceType<typeof import('jspdf').default>,
  autoTable: typeof import('jspdf-autotable').default,
  title: string,
  subtitle: string,
  context: FinanceKolkataPeriodInfo,
  period: MidFinancePeriodReportSummary
): void {
  doc.setFillColor(13, 13, 13);
  doc.rect(10, 10, 277, 22, 'F');
  doc.setDrawColor(0, 229, 240);
  doc.setLineWidth(0.6);
  doc.line(10, 32, 287, 32);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(title, 15, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(189, 189, 189);
  doc.text(`${subtitle}  |  Generated: ${context.generatedAtDisplay}`, 15, 27);

  const cards = [
    { label: 'INCOMING AMOUNT', val: formatInrPdf(period.incomingTotal) },
    { label: 'OUTGOING AMOUNT', val: formatInrPdf(period.outgoingTotal) },
    { label: 'TOTAL AMOUNT', val: formatInrPdf(period.overallTotal) },
    { label: 'NET FLOW (IN - OUT)', val: formatInrPdf(period.netFlow) },
  ];

  cards.forEach((c, i) => {
    const x = 10 + i * 70;
    const w = 67;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, 37, w, 15, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, x + 3, 42);

    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(c.val, x + 3, 48.8);
  });

  const y = 58;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`MID DATA Finance Transaction Records (${period.entries.length})`, 10, y);

  autoTable(doc, {
    startY: y + 2,
    head: [['S.No', 'Date', 'Company Name', 'Description', 'Type', 'Amount']],
    body:
      period.entries.length > 0
        ? [
            ...period.entries.map((entry, idx) => {
              const mappedType = mapMidPersonClassification(entry.person);
              const rawCompany = (entry.company_name || entry.item || '').trim();
              const companyName =
                mappedType === 'Outgoing' && (!rawCompany || rawCompany === 'General')
                  ? '--'
                  : rawCompany || '--';
              const incAmt = entry.incoming_amount ?? entry.deepak_amount;
              const outAmt = entry.outgoing_amount ?? entry.elumugam_amount;
              const typeText =
                mappedType === 'Incoming + Outgoing' && incAmt != null && outAmt != null
                  ? `Incoming + Outgoing (In: ${formatInrPdf(incAmt)} | Out: ${formatInrPdf(outAmt)})`
                  : mappedType;
              return [
                String(idx + 1),
                entry.date || '',
                companyName,
                entry.description || '--',
                typeText,
                formatInrPdf(entry.amount),
              ];
            }),
            ['', '', '', '', 'TOTAL', formatInrPdf(period.overallTotal)],
          ]
        : [
            [
              '-',
              '-',
              'No MID DATA Finance transactions found for this reporting scope',
              '-',
              '-',
              formatInrPdf(0),
            ],
          ],
    styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 26 },
      2: { cellWidth: 56 },
      3: { cellWidth: 93 },
      4: { cellWidth: 55 },
      5: { cellWidth: 35, halign: 'right' },
    },
    margin: { left: 10, right: 10 },
  });
}

/** Generates & downloads MID_DATA_Finance_Report.pdf (Monthly + Historical) matching email attachment #2. */
export async function downloadMidDataFinanceReportPdfAttachment(
  preview: FinanceEmailPreviewReport
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  appendMidFinancePdfSection(
    doc,
    autoTable,
    `MID DATA Finance Report - ${preview.context.monthLabel} (Monthly)`,
    `Period: ${preview.context.reportingPeriod}`,
    preview.context,
    preview.midMonthly
  );

  doc.addPage();
  appendMidFinancePdfSection(
    doc,
    autoTable,
    'Complete MID DATA Finance Report (All Historical Records)',
    `All-Time Records (${preview.midOverall.entries.length} transactions)`,
    preview.context,
    preview.midOverall
  );

  doc.save('MID_DATA_Finance_Report.pdf');
}

/** Generates & downloads the single combined PDF report (Monthly + Historical) matching email attachments. */
export async function downloadCombinedFinanceEmailPdfAttachment(
  preview: FinanceEmailPreviewReport
): Promise<void> {
  return downloadFinanceReportPdfAttachment(preview);
}

/** Generates & downloads either the Monthly PDF or Complete Historical PDF report locally. */
export async function downloadFinanceEmailPdfAttachment(
  fileName: string,
  title: string,
  subtitle: string,
  context: FinanceKolkataPeriodInfo,
  period: FinancePeriodReportSummary
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  appendFinancePdfSection(doc, autoTable, title, subtitle, context, period);
  doc.save(fileName);
}
