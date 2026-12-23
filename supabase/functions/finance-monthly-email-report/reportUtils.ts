// Pure Finance Email Report computation, HTML/text composer, and CSV utilities.
// Zero browser/DOM globals so it runs cleanly in Deno Edge Functions and Node tests.

export interface FinanceReportEntry {
  id: string;
  task_id?: string | null;
  date: string;
  item: string;
  category: string;
  description?: string | null;
  person: string;
  amount: number;
  deepak_amount?: number | null;
  elumugam_amount?: number | null;
  mid_amount?: number | null;
  is_deleted?: boolean | null;
  deleted_at?: string | null;
}

export interface FinanceComponentSummary {
  deepakTotal: number;
  elumugamTotal: number;
  midTotal: number;
  deepakMidTotal: number;
  elumugamMidTotal: number;
  overallTotal: number;
}

export interface CategorySummaryRow {
  category: string;
  count: number;
  income: number;
  expenses: number;
  net: number;
}

export interface PeriodFinanceBreakdown {
  entries: FinanceReportEntry[];
  componentSummary: FinanceComponentSummary;
  totalIncome: number;
  totalExpenses: number;
  balance: number;
  categories: CategorySummaryRow[];
}

export interface KolkataDateContext {
  reportMonth: string; // 'YYYY-MM'
  year: number;
  month: number;
  monthLabel: string; // e.g. 'December 2026'
  dateStr: string; // 'YYYY-MM-DD'
  reportingPeriod: string; // e.g. '01 Dec 2026 – 31 Dec 2026 (Asia/Kolkata)'
  generatedAtDisplay: string;
}

export interface BuiltFinanceReportPayload {
  context: KolkataDateContext;
  monthly: PeriodFinanceBreakdown;
  overall: PeriodFinanceBreakdown;
}

export interface MidFinanceReportEntry {
  id: string;
  task_id?: string | null;
  date: string;
  company_name?: string | null;
  item?: string | null;
  category?: string | null;
  description?: string | null;
  person: string;
  amount: number;
  incoming_amount?: number | null;
  outgoing_amount?: number | null;
  deepak_amount?: number | null;
  elumugam_amount?: number | null;
  is_deleted?: boolean | null;
  deleted_at?: string | null;
}

export interface MidFinanceSummary {
  incomingTotal: number;
  outgoingTotal: number;
  overallTotal: number;
  netFlow: number;
}

export interface MidPeriodBreakdown {
  entries: MidFinanceReportEntry[];
  summary: MidFinanceSummary;
}

export interface BuiltMidFinanceReportPayload {
  context: KolkataDateContext;
  monthly: MidPeriodBreakdown;
  overall: MidPeriodBreakdown;
}

export const DEFAULT_FROM_EMAIL = 'admin@dm.com';
export const DEFAULT_TO_EMAIL = 'tripoexecutivelead@gmail.com';
export const DEFAULT_EMAIL_SUBJECT = 'This Month Finance Report';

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

const SHORT_MONTH_NAMES = [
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

export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/** Resolves current Asia/Kolkata calendar month, period range, and formatted timestamp. */
export function getKolkataDateContext(
  referenceDate: Date = new Date(),
  overrideMonth?: string
): KolkataDateContext {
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
  const nowYear = Number(getPart('year'));
  const nowMonth = Number(getPart('month'));
  const nowDay = getPart('day');
  const hour24 = Number(getPart('hour'));
  const minute = getPart('minute');
  const second = getPart('second');

  let targetYear = nowYear;
  let targetMonth = nowMonth;

  if (overrideMonth && /^\d{4}-\d{2}$/.test(overrideMonth.trim())) {
    const [oy, om] = overrideMonth.trim().split('-').map(Number);
    if (oy >= 2000 && oy <= 2100 && om >= 1 && om <= 12) {
      targetYear = oy;
      targetMonth = om;
    }
  }

  const mm = String(targetMonth).padStart(2, '0');
  const reportMonth = `${targetYear}-${mm}`;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const shortMonth = SHORT_MONTH_NAMES[targetMonth - 1] || mm;
  const fullMonth = MONTH_NAMES[targetMonth - 1] || mm;

  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const nowShortMonth = SHORT_MONTH_NAMES[nowMonth - 1] || String(nowMonth).padStart(2, '0');

  return {
    reportMonth,
    year: targetYear,
    month: targetMonth,
    monthLabel: `${fullMonth} ${targetYear}`,
    dateStr: `${nowYear}-${String(nowMonth).padStart(2, '0')}-${nowDay}`,
    reportingPeriod: `01 ${shortMonth} ${targetYear} – ${String(lastDayOfMonth).padStart(2, '0')} ${shortMonth} ${targetYear} (Asia/Kolkata)`,
    generatedAtDisplay: `${nowDay} ${nowShortMonth} ${nowYear}, ${String(hour12).padStart(2, '0')}:${minute}:${second} ${ampm} IST`,
  };
}

/** Formats currency for plain-text/HTML email bodies. */
export function formatInrText(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

/** ASCII-safe INR format for jsPDF built-in Helvetica font. */
export function formatInrPdf(amount: number): string {
  const n = Number(amount) || 0;
  const sign = n < 0 ? '-' : '';
  const absFormatted = Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}Rs. ${absFormatted}`;
}

export function normalizeReportEntry(
  row: FinanceReportEntry,
  midMap: Record<string, number> = {}
): FinanceReportEntry {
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
    amount: totalAmt,
    deepak_amount: dAmt,
    elumugam_amount: eAmt,
    mid_amount: mAmt,
  };
}

/** Mirrors calculateFinanceExpenseSummary in financeService.ts accurately. */
export function calculateExpenseComponents(entries: FinanceReportEntry[]): FinanceComponentSummary {
  let deepak = 0;
  let elumugam = 0;
  let mid = 0;
  let deepakMid = 0;
  let elumugamMid = 0;

  for (const entry of entries) {
    const amt = Number(entry.amount) || 0;
    const p = (entry.person || '').trim();

    if (p === 'MID') {
      mid += entry.mid_amount != null ? Number(entry.mid_amount) || 0 : amt;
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
  }

  return {
    deepakTotal: deepak,
    elumugamTotal: elumugam,
    midTotal: mid,
    deepakMidTotal: deepakMid,
    elumugamMidTotal: elumugamMid,
    overallTotal: deepak + elumugam + mid,
  };
}

function isIncomeEntry(entry: FinanceReportEntry): boolean {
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

export function summarizePeriod(entries: FinanceReportEntry[]): PeriodFinanceBreakdown {
  const sorted = [...entries].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );

  const incomeEntries = sorted.filter(isIncomeEntry);
  const expenseEntries = sorted.filter((e) => !isIncomeEntry(e));

  const componentSummary = calculateExpenseComponents(expenseEntries);
  const totalIncome = incomeEntries.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  // Fall back to direct sum if any expense entry didn't map to a role
  const totalExpenses =
    componentSummary.overallTotal > 0 || expenseEntries.length === 0
      ? componentSummary.overallTotal
      : expenseEntries.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const balance = totalIncome - totalExpenses;

  const catMap = new Map<string, CategorySummaryRow>();
  for (const entry of sorted) {
    const catName = (entry.category || 'Uncategorized').trim() || 'Uncategorized';
    const existing = catMap.get(catName) || {
      category: catName,
      count: 0,
      income: 0,
      expenses: 0,
      net: 0,
    };
    const amt = Number(entry.amount) || 0;
    existing.count += 1;
    if (isIncomeEntry(entry)) {
      existing.income += amt;
    } else {
      existing.expenses += amt;
    }
    existing.net = existing.income - existing.expenses;
    catMap.set(catName, existing);
  }

  const categories = Array.from(catMap.values()).sort(
    (a, b) => b.expenses + b.income - (a.expenses + a.income)
  );

  return {
    entries: sorted,
    componentSummary,
    totalIncome,
    totalExpenses,
    balance,
    categories,
  };
}

export function buildFinanceReportData(
  rawEntries: FinanceReportEntry[],
  referenceDate: Date = new Date(),
  overrideMonth?: string,
  midMap: Record<string, number> = {}
): BuiltFinanceReportPayload {
  const context = getKolkataDateContext(referenceDate, overrideMonth);
  const active = rawEntries
    .filter((e) => !e.is_deleted && !e.deleted_at)
    .map((e) => normalizeReportEntry(e, midMap));

  const monthlyEntries = active.filter((e) =>
    String(e.date || '').trim().startsWith(context.reportMonth)
  );

  return {
    context,
    monthly: summarizePeriod(monthlyEntries),
    overall: summarizePeriod(active),
  };
}

export function mapMidPersonType(person?: string | null): string {
  if (!person) return 'Incoming';
  const p = person.trim();
  if (p === 'Deepak') return 'Incoming';
  if (p === 'Elumugam') return 'Outgoing';
  if (
    p === 'Elumugam+Deepak' ||
    p === 'Elumugam + Deepak' ||
    p === 'Deepak+Elumugam' ||
    p === 'Deepak + Elumugam' ||
    p === 'Incoming+Outgoing' ||
    p === 'Incoming + Outgoing'
  ) {
    return 'Incoming + Outgoing';
  }
  return p;
}

export function resolveMidCompanyName(entry: MidFinanceReportEntry): string {
  const displayType = mapMidPersonType(entry.person);
  const raw = (entry.company_name || entry.item || '').trim();
  if (displayType === 'Outgoing') {
    if (!raw || raw === 'General') return '--';
    return raw;
  }
  return raw || '--';
}

export function formatMidTypeForPdf(entry: MidFinanceReportEntry): string {
  const p = mapMidPersonType(entry.person);
  const incAmt = entry.incoming_amount ?? entry.deepak_amount;
  const outAmt = entry.outgoing_amount ?? entry.elumugam_amount;
  if (p === 'Incoming + Outgoing' && incAmt != null && outAmt != null) {
    return `Incoming + Outgoing (In: ${formatInrPdf(incAmt)} | Out: ${formatInrPdf(outAmt)})`;
  }
  return p;
}

export function normalizeMidFinanceReportEntry(row: MidFinanceReportEntry): MidFinanceReportEntry {
  const companyName = (row.company_name || row.item || '').trim();
  const mappedPerson = mapMidPersonType(row.person);
  const incAmt =
    row.incoming_amount != null
      ? Number(row.incoming_amount)
      : row.deepak_amount != null
        ? Number(row.deepak_amount)
        : null;
  const outAmt =
    row.outgoing_amount != null
      ? Number(row.outgoing_amount)
      : row.elumugam_amount != null
        ? Number(row.elumugam_amount)
        : null;

  return {
    ...row,
    company_name: companyName,
    item: row.item || companyName,
    category: row.category || 'General',
    person: mappedPerson,
    amount: Number(row.amount || 0),
    incoming_amount: incAmt,
    outgoing_amount: outAmt,
    deepak_amount: incAmt,
    elumugam_amount: outAmt,
  };
}

/** Mirrors MidFinanceView expense summary calculations (Incoming, Outgoing, Total). */
export function calculateMidFinanceSummary(entries: MidFinanceReportEntry[]): MidFinanceSummary {
  let incoming = 0;
  let outgoing = 0;

  for (const entry of entries) {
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
    incomingTotal: incoming,
    outgoingTotal: outgoing,
    overallTotal: incoming + outgoing,
    netFlow: incoming - outgoing,
  };
}

export function summarizeMidPeriod(entries: MidFinanceReportEntry[]): MidPeriodBreakdown {
  const sorted = [...entries].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  return {
    entries: sorted,
    summary: calculateMidFinanceSummary(sorted),
  };
}

export function buildMidFinanceReportData(
  rawEntries: MidFinanceReportEntry[],
  referenceDate: Date = new Date(),
  overrideMonth?: string
): BuiltMidFinanceReportPayload {
  const context = getKolkataDateContext(referenceDate, overrideMonth);
  const active = rawEntries
    .filter((e) => !e.is_deleted && !e.deleted_at)
    .map(normalizeMidFinanceReportEntry);

  const monthlyEntries = active.filter((e) =>
    String(e.date || '').trim().startsWith(context.reportMonth)
  );

  return {
    context,
    monthly: summarizeMidPeriod(monthlyEntries),
    overall: summarizeMidPeriod(active),
  };
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFinanceCsvContent(entries: FinanceReportEntry[]): string {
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

  return `\uFEFF${lines.join('\r\n')}`;
}

export function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Generates the default editable plain-text email body populated from real Finance & MID DATA Finance calculations. */
export function buildDefaultEmailPlainText(
  data: BuiltFinanceReportPayload,
  midData?: BuiltMidFinanceReportPayload
): string {
  const { context, monthly, overall } = data;
  const lines: string[] = [
    `Hello Team,`,
    ``,
    `Please find below the ${context.monthLabel} Finance Report and MID DATA Finance Report along with the two attached PDF reports.`,
    ``,
    `REPORT DETAILS`,
    `Reporting Period: ${context.reportingPeriod}`,
    `Generated On: ${context.generatedAtDisplay}`,
    ``,
    `1. FINANCE TASK — CURRENT MONTH SUMMARY (${context.monthLabel})`,
    `- Total Income: ${formatInrText(monthly.totalIncome)}`,
    `- Total Expenses: ${formatInrText(monthly.totalExpenses)}`,
    `- Net Balance / Profit: ${formatInrText(monthly.balance)}`,
    `- Transactions Count: ${monthly.entries.length}`,
    ``,
    `COMPONENT BREAKDOWN (${context.monthLabel})`,
    `- Deepak Amount: ${formatInrText(monthly.componentSummary.deepakTotal)}`,
    `- Elumugam Amount: ${formatInrText(monthly.componentSummary.elumugamTotal)}`,
    `- MID Amount: ${formatInrText(monthly.componentSummary.midTotal)}`,
    `- Deepak + MID Total: ${formatInrText(monthly.componentSummary.deepakMidTotal)}`,
    `- Elumugam + MID Total: ${formatInrText(monthly.componentSummary.elumugamMidTotal)}`,
    ``,
    `CATEGORY-WISE DETAILS (${context.monthLabel})`,
  ];

  if (monthly.categories.length === 0) {
    lines.push(`- No transactions recorded for ${context.monthLabel}.`);
  } else {
    for (const c of monthly.categories) {
      lines.push(
        `- ${c.category} (${c.count} ${c.count === 1 ? 'entry' : 'entries'}): Income ${formatInrText(c.income)} | Expenses ${formatInrText(c.expenses)} | Net ${formatInrText(c.net)}`
      );
    }
  }

  lines.push(
    ``,
    `FINANCE TASK — OVERALL HISTORICAL SUMMARY (ALL RECORDS)`,
    `- Total Historical Records: ${overall.entries.length}`,
    `- Overall Total Income: ${formatInrText(overall.totalIncome)}`,
    `- Overall Total Expenses: ${formatInrText(overall.totalExpenses)}`,
    `- Overall Balance / Profit: ${formatInrText(overall.balance)}`
  );

  if (midData) {
    lines.push(
      ``,
      `2. MID DATA FINANCE SECTION — CURRENT MONTH SUMMARY (${context.monthLabel})`,
      `- Incoming Amount: ${formatInrText(midData.monthly.summary.incomingTotal)}`,
      `- Outgoing Amount: ${formatInrText(midData.monthly.summary.outgoingTotal)}`,
      `- Total Amount: ${formatInrText(midData.monthly.summary.overallTotal)}`,
      `- Net Flow (Incoming - Outgoing): ${formatInrText(midData.monthly.summary.netFlow)}`,
      `- Transactions Count: ${midData.monthly.entries.length}`,
      ``,
      `MID DATA FINANCE SECTION — OVERALL HISTORICAL SUMMARY (ALL RECORDS)`,
      `- Total Historical Records: ${midData.overall.entries.length}`,
      `- Overall Incoming Amount: ${formatInrText(midData.overall.summary.incomingTotal)}`,
      `- Overall Outgoing Amount: ${formatInrText(midData.overall.summary.outgoingTotal)}`,
      `- Overall Total Amount: ${formatInrText(midData.overall.summary.overallTotal)}`,
      `- Overall Net Flow: ${formatInrText(midData.overall.summary.netFlow)}`
    );
  }

  lines.push(
    ``,
    `ATTACHED REPORTS (PDF ONLY)`,
    `1. Finance_Report.pdf`,
    `2. MID_DATA_Finance_Report.pdf`,
    ``,
    `Regards,`,
    `DM Finance Reporting`
  );

  return lines.join('\n');
}

function renderHtmlTableSection(
  title: string,
  entries: FinanceReportEntry[],
  maxRows = 500
): string {
  const sliced = entries.slice(0, maxRows);
  const rowsHtml =
    sliced.length === 0
      ? `<tr><td colspan="7" style="padding:14px;text-align:center;color:#94a3b8;">No Finance records found for this period.</td></tr>`
      : sliced
          .map(
            (e, i) => `
      <tr style="border-bottom:1px solid #e2e8f0;background:${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td style="padding:8px 10px;color:#64748b;text-align:center;">${i + 1}</td>
        <td style="padding:8px 10px;color:#334155;white-space:nowrap;">${escapeHtml(e.date)}</td>
        <td style="padding:8px 10px;color:#0f172a;font-weight:600;">${escapeHtml(e.item)}</td>
        <td style="padding:8px 10px;color:#0284c7;">${escapeHtml(e.category)}</td>
        <td style="padding:8px 10px;color:#475569;">${escapeHtml(e.description || '--')}</td>
        <td style="padding:8px 10px;color:#334155;">${escapeHtml(e.person)}</td>
        <td style="padding:8px 10px;color:#0f172a;font-weight:600;text-align:right;white-space:nowrap;">${escapeHtml(formatInrText(e.amount))}</td>
      </tr>`
          )
          .join('');

  const note =
    entries.length > maxRows
      ? `<p style="font-size:11px;color:#64748b;margin:6px 0 0;">Showing latest ${maxRows} of ${entries.length} records in email body. See attached PDF report for complete records.</p>`
      : '';

  return `
    <div style="margin-top:20px;">
      <h3 style="margin:0 0 8px;font-size:14px;color:#0f172a;border-bottom:2px solid #00E5F0;padding-bottom:4px;">${escapeHtml(title)} (${entries.length})</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
        <thead>
          <tr style="background:#0f172a;color:#ffffff;text-align:left;font-size:11px;">
            <th style="padding:8px 10px;text-align:center;">#</th>
            <th style="padding:8px 10px;">Date</th>
            <th style="padding:8px 10px;">Item</th>
            <th style="padding:8px 10px;">Category</th>
            <th style="padding:8px 10px;">Description</th>
            <th style="padding:8px 10px;">Person</th>
            <th style="padding:8px 10px;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${note}
    </div>`;
}

/** Builds clean structured HTML email body incorporating any optional custom admin text + complete live metrics for Finance & MID DATA Finance. */
export function buildFinanceReportHtmlEmail(
  data: BuiltFinanceReportPayload,
  subject: string,
  customBody?: string | null,
  midData?: BuiltMidFinanceReportPayload
): { html: string; text: string } {
  const { context, monthly, overall } = data;
  const trimmedCustom = (customBody || '').trim();
  const text = trimmedCustom || buildDefaultEmailPlainText(data, midData);

  const customIntroHtml = trimmedCustom
    ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #00E5F0;border-radius:6px;padding:12px 14px;margin-bottom:18px;font-size:13px;color:#1e293b;white-space:pre-line;">${escapeHtml(trimmedCustom)}</div>`
    : '';

  const categoryRowsHtml =
    monthly.categories.length === 0
      ? `<tr><td colspan="5" style="padding:12px;text-align:center;color:#94a3b8;">No category entries for ${escapeHtml(context.monthLabel)}.</td></tr>`
      : monthly.categories
          .map(
            (c) => `
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:8px 10px;font-weight:600;color:#0f172a;">${escapeHtml(c.category)}</td>
        <td style="padding:8px 10px;text-align:center;color:#475569;">${c.count}</td>
        <td style="padding:8px 10px;text-align:right;color:#059669;">${escapeHtml(formatInrText(c.income))}</td>
        <td style="padding:8px 10px;text-align:right;color:#dc2626;">${escapeHtml(formatInrText(c.expenses))}</td>
        <td style="padding:8px 10px;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(formatInrText(c.net))}</td>
      </tr>`
          )
          .join('');

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:20px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="max-width:860px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
    <div style="background:#000000;color:#ffffff;padding:20px 24px;border-bottom:3px solid #00E5F0;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#00E5F0;font-weight:700;">DM Finance Task Report</div>
      <h1 style="margin:4px 0 0;font-size:20px;color:#ffffff;">${escapeHtml(subject || DEFAULT_EMAIL_SUBJECT)}</h1>
      <p style="margin:6px 0 0;font-size:12px;color:#cbd5e1;">
        Reporting Period: <strong>${escapeHtml(context.reportingPeriod)}</strong> &middot;
        Generated On: <strong>${escapeHtml(context.generatedAtDisplay)}</strong>
      </p>
    </div>

    <div style="padding:20px 24px;">
      ${customIntroHtml}

      <h3 style="margin:0 0 10px;font-size:14px;color:#0f172a;">Current Month Summary (${escapeHtml(context.monthLabel)})</h3>
      <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px;">
        <tr>
          <td style="width:33.3%;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:12px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#047857;">Total Income</div>
            <div style="font-size:17px;font-weight:700;color:#065f46;margin-top:4px;">${escapeHtml(formatInrText(monthly.totalIncome))}</div>
          </td>
          <td style="width:33.3%;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#b91c1c;">Total Expenses</div>
            <div style="font-size:17px;font-weight:700;color:#991b1b;margin-top:4px;">${escapeHtml(formatInrText(monthly.totalExpenses))}</div>
          </td>
          <td style="width:33.3%;background:#ecfeff;border:1px solid #a5f3fc;border-radius:8px;padding:12px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#0e7490;">Balance / Profit</div>
            <div style="font-size:17px;font-weight:700;color:#155e75;margin-top:4px;">${escapeHtml(formatInrText(monthly.balance))}</div>
          </td>
        </tr>
      </table>

      <div style="margin-top:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:12px;">
        <strong>Expense Component Breakdown (${escapeHtml(context.monthLabel)}):</strong>
        Deepak: <strong>${escapeHtml(formatInrText(monthly.componentSummary.deepakTotal))}</strong> &middot;
        Elumugam: <strong>${escapeHtml(formatInrText(monthly.componentSummary.elumugamTotal))}</strong> &middot;
        MID: <strong>${escapeHtml(formatInrText(monthly.componentSummary.midTotal))}</strong> &middot;
        Deepak+MID: <strong>${escapeHtml(formatInrText(monthly.componentSummary.deepakMidTotal))}</strong> &middot;
        Elumugam+MID: <strong>${escapeHtml(formatInrText(monthly.componentSummary.elumugamMidTotal))}</strong>
      </div>

      <div style="margin-top:20px;">
        <h3 style="margin:0 0 8px;font-size:14px;color:#0f172a;border-bottom:2px solid #00E5F0;padding-bottom:4px;">Category-Wise Income &amp; Expense Details (${escapeHtml(context.monthLabel)})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
          <thead>
            <tr style="background:#0f172a;color:#ffffff;font-size:11px;">
              <th style="padding:8px 10px;text-align:left;">Category</th>
              <th style="padding:8px 10px;text-align:center;">Entries</th>
              <th style="padding:8px 10px;text-align:right;">Income</th>
              <th style="padding:8px 10px;text-align:right;">Expenses</th>
              <th style="padding:8px 10px;text-align:right;">Net</th>
            </tr>
          </thead>
          <tbody>${categoryRowsHtml}</tbody>
        </table>
      </div>

      ${renderHtmlTableSection(`Current Month Transaction Records (${context.monthLabel})`, monthly.entries, 500)}

      <div style="margin-top:22px;background:#0f172a;color:#ffffff;border-radius:8px;padding:14px 16px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#00E5F0;letter-spacing:0.8px;">Overall Historical Finance Summary (All Time)</div>
        <div style="margin-top:6px;font-size:12px;color:#e2e8f0;">
          Total Records: <strong>${overall.entries.length}</strong> &nbsp;|&nbsp;
          Overall Income: <strong>${escapeHtml(formatInrText(overall.totalIncome))}</strong> &nbsp;|&nbsp;
          Overall Expenses: <strong>${escapeHtml(formatInrText(overall.totalExpenses))}</strong> &nbsp;|&nbsp;
          Overall Balance: <strong>${escapeHtml(formatInrText(overall.balance))}</strong>
        </div>
      </div>

      ${
        midData
          ? `
      <div style="margin-top:24px;padding-top:18px;border-top:2px solid #e2e8f0;">
        <h3 style="margin:0 0 10px;font-size:14px;color:#0f172a;">MID DATA Finance Section (${escapeHtml(context.monthLabel)})</h3>
        <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px;">
          <tr>
            <td style="width:33.3%;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#047857;">Incoming Amount</div>
              <div style="font-size:17px;font-weight:700;color:#065f46;margin-top:4px;">${escapeHtml(formatInrText(midData.monthly.summary.incomingTotal))}</div>
            </td>
            <td style="width:33.3%;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#b91c1c;">Outgoing Amount</div>
              <div style="font-size:17px;font-weight:700;color:#991b1b;margin-top:4px;">${escapeHtml(formatInrText(midData.monthly.summary.outgoingTotal))}</div>
            </td>
            <td style="width:33.3%;background:#ecfeff;border:1px solid #a5f3fc;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#0e7490;">Total Amount</div>
              <div style="font-size:17px;font-weight:700;color:#155e75;margin-top:4px;">${escapeHtml(formatInrText(midData.monthly.summary.overallTotal))}</div>
            </td>
          </tr>
        </table>
        <div style="margin-top:12px;background:#0f172a;color:#ffffff;border-radius:8px;padding:12px 16px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#00E5F0;letter-spacing:0.8px;">MID DATA Historical Summary (All Time)</div>
          <div style="margin-top:6px;font-size:12px;color:#e2e8f0;">
            Total Records: <strong>${midData.overall.entries.length}</strong> &nbsp;|&nbsp;
            Incoming: <strong>${escapeHtml(formatInrText(midData.overall.summary.incomingTotal))}</strong> &nbsp;|&nbsp;
            Outgoing: <strong>${escapeHtml(formatInrText(midData.overall.summary.outgoingTotal))}</strong> &nbsp;|&nbsp;
            Total Amount: <strong>${escapeHtml(formatInrText(midData.overall.summary.overallTotal))}</strong>
          </div>
        </div>
      </div>`
          : ''
      }

      <p style="margin-top:16px;font-size:11px;color:#64748b;">
        Attached PDFs: <strong>Finance_Report.pdf</strong>, <strong>MID_DATA_Finance_Report.pdf</strong>
      </p>
    </div>
  </div>
</body>
</html>`;

  return { html, text };
}
