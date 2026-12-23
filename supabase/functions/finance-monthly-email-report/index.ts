// Supabase Edge Function: finance-monthly-email-report
// Handles:
//   1. action: 'config_status' (Admin-only check of server-side email provider & sender readiness)
//   2. Manual Finance Report email send (Admin JWT verified)
//   3. Automatic Monthly Finance Report email send (FINANCE_CRON_SECRET verified, idempotent per YYYY-MM)
// Never exposes SMTP passwords or API keys to frontend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { jsPDF } from 'npm:jspdf@4.2.1';
import autoTable from 'npm:jspdf-autotable@5.0.8';
import nodemailer from 'npm:nodemailer@6.9.16';
import {
  buildFinanceReportData,
  buildMidFinanceReportData,
  buildFinanceReportHtmlEmail,
  formatInrPdf,
  formatMidTypeForPdf,
  resolveMidCompanyName,
  getKolkataDateContext,
  isValidEmailAddress,
  DEFAULT_FROM_EMAIL,
  DEFAULT_TO_EMAIL,
  DEFAULT_EMAIL_SUBJECT,
  type FinanceReportEntry,
  type MidFinanceReportEntry,
  type PeriodFinanceBreakdown,
  type MidPeriodBreakdown,
  type KolkataDateContext,
  type BuiltFinanceReportPayload,
  type BuiltMidFinanceReportPayload,
} from './reportUtils.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function appendPdfReportSection(
  doc: InstanceType<typeof jsPDF>,
  title: string,
  subtitle: string,
  context: KolkataDateContext,
  period: PeriodFinanceBreakdown
): void {
  // Header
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
  doc.text(
    `${subtitle}  |  Generated: ${context.generatedAtDisplay}`,
    15,
    27
  );

  // KPI cards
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

  // Category Breakdown Table
  let currentY = 57;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Category-Wise Breakdown', 10, currentY);

  autoTable(doc, {
    startY: currentY + 2,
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

  const lastTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 95;
  currentY = lastTableY + 8;
  if (currentY > 175) {
    doc.addPage();
    currentY = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Finance Transaction Records (${period.entries.length})`, 10, currentY);

  autoTable(doc, {
    startY: currentY + 2,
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
        : [['-', '-', 'No Finance transactions found for this reporting scope', '-', '-', '-', formatInrPdf(0)]],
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

function encodeValidPdfBuffer(doc: InstanceType<typeof jsPDF>, label: string): string {
  const buffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(buffer);
  // Verify generated output is a valid non-empty PDF (%PDF-) before attaching
  if (
    bytes.length < 100 ||
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46
  ) {
    throw new Error(`Failed to generate valid ${label} PDF document.`);
  }
  return uint8ToBase64(bytes);
}

function buildPdfReportBase64(reportData: BuiltFinanceReportPayload): string {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  // Current Month Section
  appendPdfReportSection(
    doc,
    `Finance Report - ${reportData.context.monthLabel} (Monthly)`,
    `Period: ${reportData.context.reportingPeriod}`,
    reportData.context,
    reportData.monthly
  );

  // Complete Historical Section
  doc.addPage();
  appendPdfReportSection(
    doc,
    'Complete Finance Report (All Historical Records)',
    `All-Time Records (${reportData.overall.entries.length} transactions)`,
    reportData.context,
    reportData.overall
  );

  return encodeValidPdfBuffer(doc, 'Finance Task');
}

function appendMidPdfReportSection(
  doc: InstanceType<typeof jsPDF>,
  title: string,
  subtitle: string,
  context: KolkataDateContext,
  period: MidPeriodBreakdown
): void {
  // Header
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
  doc.text(
    `${subtitle}  |  Generated: ${context.generatedAtDisplay}`,
    15,
    27
  );

  // KPI cards matching MID DATA Finance metrics
  const cards = [
    { label: 'INCOMING AMOUNT', val: formatInrPdf(period.summary.incomingTotal) },
    { label: 'OUTGOING AMOUNT', val: formatInrPdf(period.summary.outgoingTotal) },
    { label: 'TOTAL AMOUNT', val: formatInrPdf(period.summary.overallTotal) },
    { label: 'NET FLOW (IN - OUT)', val: formatInrPdf(period.summary.netFlow) },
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

  const tableY = 58;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`MID DATA Finance Transaction Records (${period.entries.length})`, 10, tableY);

  autoTable(doc, {
    startY: tableY + 2,
    head: [['S.No', 'Date', 'Company Name', 'Description', 'Type', 'Amount']],
    body:
      period.entries.length > 0
        ? [
            ...period.entries.map((entry, idx) => [
              String(idx + 1),
              entry.date || '',
              resolveMidCompanyName(entry),
              entry.description || '--',
              formatMidTypeForPdf(entry),
              formatInrPdf(entry.amount),
            ]),
            [
              '',
              '',
              '',
              '',
              'TOTAL',
              formatInrPdf(period.summary.overallTotal),
            ],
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

function buildMidPdfReportBase64(midReportData: BuiltMidFinanceReportPayload): string {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  appendMidPdfReportSection(
    doc,
    `MID DATA Finance Report - ${midReportData.context.monthLabel} (Monthly)`,
    `Period: ${midReportData.context.reportingPeriod}`,
    midReportData.context,
    midReportData.monthly
  );

  doc.addPage();
  appendMidPdfReportSection(
    doc,
    'Complete MID DATA Finance Report (All Historical Records)',
    `All-Time Records (${midReportData.overall.entries.length} transactions)`,
    midReportData.context,
    midReportData.overall
  );

  return encodeValidPdfBuffer(doc, 'MID DATA Finance');
}

function getProviderConfig() {
  const resendApiKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
  const smtpHost = (Deno.env.get('SMTP_HOST') || '').trim();
  const defaultPort = smtpHost.toLowerCase() === 'smtp.gmail.com' ? '465' : '587';
  const smtpPort = Number(Deno.env.get('SMTP_PORT') || defaultPort);
  const smtpUser = (Deno.env.get('SMTP_USER') || '').trim();
  const rawSmtpPass = (Deno.env.get('SMTP_PASS') || '').trim();
  const smtpPass = smtpHost.toLowerCase().includes('gmail.com')
    ? rawSmtpPass.replace(/\s+/g, '')
    : rawSmtpPass;
  const smtpSecure =
    (Deno.env.get('SMTP_SECURE') || '').toLowerCase() === 'true' || smtpPort === 465;
  const allowedSendersRaw = (Deno.env.get('FINANCE_ALLOWED_FROM_EMAILS') || '').trim();
  const allowedSenders = allowedSendersRaw
    ? allowedSendersRaw.split(',').map((s: string) => s.trim().toLowerCase()).filter(Boolean)
    : [];

  if (resendApiKey) {
    return {
      configured: true,
      provider: 'resend' as const,
      resendApiKey,
      allowedSenders,
      missingItems: [] as string[],
    };
  }

  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: 'smtp' as const,
      smtpHost,
      smtpPort: Number.isFinite(smtpPort) ? smtpPort : 587,
      smtpUser,
      smtpPass,
      smtpSecure,
      allowedSenders,
      missingItems: [] as string[],
    };
  }

  return {
    configured: false,
    provider: 'none' as const,
    allowedSenders,
    missingItems: [
      'Set SMTP_HOST + SMTP_USER + SMTP_PASS (or RESEND_API_KEY) in Supabase Edge Function secrets.',
      'From Email automatically uses the configured SMTP_USER email address when SMTP is active.',
    ],
  };
}

async function verifyIsAdminUser(
  supabaseAdmin: ReturnType<typeof createClient>,
  userId: string,
  email?: string
): Promise<boolean> {
  if ((email || '').trim().toLowerCase() === 'admin@dm.com') {
    return true;
  }

  const { data: adminRow } = await supabaseAdmin
    .from('admin_users')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (adminRow) return true;

  const { data: profileRow } = await supabaseAdmin
    .from('profiles')
    .select('role, username')
    .eq('id', userId)
    .maybeSingle();

  if (
    profileRow &&
    (String(profileRow.role || '').toLowerCase() === 'admin' ||
      String(profileRow.username || '').toLowerCase() === 'admin')
  ) {
    return true;
  }

  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { error: 'Supabase server environment credentials are not configured.' },
      500
    );
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let reqBody: Record<string, unknown> = {};
  try {
    reqBody = await req.json();
  } catch {
    reqBody = {};
  }

  const cronSecretEnv = (Deno.env.get('FINANCE_CRON_SECRET') || '').trim();
  const cronHeader = (req.headers.get('x-cron-secret') || '').trim();
  const isCronAuthorized = Boolean(cronSecretEnv && cronHeader && cronHeader === cronSecretEnv);

  let callerUserId: string | null = null;
  if (!isCronAuthorized) {
    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(jwt);
    if (authErr || !userRes?.user) {
      return jsonResponse({ error: 'Invalid or expired authentication session.' }, 401);
    }

    const isAdmin = await verifyIsAdminUser(
      supabaseAdmin,
      userRes.user.id,
      userRes.user.email
    );
    if (!isAdmin) {
      return jsonResponse(
        { error: 'Access Denied: Only authorized administrators can manage or send Finance Email Reports.' },
        403
      );
    }
    callerUserId = userRes.user.id;
  }

  const providerConfig = getProviderConfig();

  // Status-only inspection endpoint (never returns secret values)
  if (reqBody.action === 'config_status') {
    return jsonResponse({
      configured: providerConfig.configured,
      provider: providerConfig.provider,
      smtpFromEmail:
        providerConfig.provider === 'smtp' && isValidEmailAddress(providerConfig.smtpUser)
          ? providerConfig.smtpUser
          : null,
      allowedSenders: providerConfig.allowedSenders,
      missingItems: providerConfig.missingItems,
    });
  }

  const triggerType: 'Manual' | 'Automatic' =
    isCronAuthorized && reqBody.triggerType === 'Automatic' ? 'Automatic' : 'Manual';

  // Load saved template settings from database
  const { data: savedSettings } = await supabaseAdmin
    .from('finance_email_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle();

  const requestedFromEmail = String(
    (reqBody.fromEmail as string | undefined) ?? savedSettings?.from_email ?? DEFAULT_FROM_EMAIL
  ).trim();
  // Always use the active configured SMTP_USER address whenever SMTP is enabled
  const fromEmail =
    providerConfig.provider === 'smtp' && isValidEmailAddress(providerConfig.smtpUser)
      ? providerConfig.smtpUser
      : requestedFromEmail;
  const toEmail = String(
    (reqBody.toEmail as string | undefined) ?? savedSettings?.to_email ?? DEFAULT_TO_EMAIL
  ).trim();
  const subject = String(
    (reqBody.subject as string | undefined) ?? savedSettings?.subject ?? DEFAULT_EMAIL_SUBJECT
  ).trim() || DEFAULT_EMAIL_SUBJECT;
  const customBody =
    reqBody.customBody !== undefined
      ? (reqBody.customBody as string | null)
      : (savedSettings?.custom_body ?? null);

  const overrideMonth =
    typeof reqBody.targetMonth === 'string' ? reqBody.targetMonth.trim() : undefined;
  const context = getKolkataDateContext(new Date(), overrideMonth);

  if (!isValidEmailAddress(fromEmail) || !isValidEmailAddress(toEmail)) {
    return jsonResponse(
      { error: 'Valid From Email and To Email addresses are required.' },
      400
    );
  }

  const isActiveSmtpSender =
    providerConfig.provider === 'smtp' &&
    fromEmail.toLowerCase() === providerConfig.smtpUser.toLowerCase();

  if (
    !isActiveSmtpSender &&
    providerConfig.allowedSenders.length > 0 &&
    !providerConfig.allowedSenders.includes(fromEmail.toLowerCase())
  ) {
    return jsonResponse(
      {
        error: `Sender address "${fromEmail}" is not in FINANCE_ALLOWED_FROM_EMAILS (${providerConfig.allowedSenders.join(', ')}). Verify sender authorization first.`,
      },
      403
    );
  }

  // Determine attempt number for automatic retries
  let attemptNumber = 1;
  if (triggerType === 'Automatic') {
    const { data: priorAttempts } = await supabaseAdmin
      .from('finance_email_history')
      .select('id, status, attempt_number')
      .eq('report_month', context.reportMonth)
      .eq('trigger_type', 'Automatic');

    const rows = (priorAttempts || []) as Array<{ status?: string; attempt_number?: number }>;
    if (rows.some((r: { status?: string; attempt_number?: number }) => r.status === 'Success' || r.status === 'Processing')) {
      return jsonResponse({
        skipped: true,
        reason: `Automatic report for ${context.reportMonth} already sent or currently processing.`,
      });
    }
    const maxAttempt = rows.reduce((m: number, r: { attempt_number?: number }) => Math.max(m, Number(r.attempt_number) || 0), 0);
    if (maxAttempt >= 3) {
      return jsonResponse({
        skipped: true,
        reason: `Maximum automatic retry attempts reached for ${context.reportMonth}.`,
      });
    }
    attemptNumber = maxAttempt + 1;
  }

  // Fail transparently with recorded history if provider credentials are not configured yet
  if (!providerConfig.configured) {
    const missingMsg = providerConfig.missingItems.join(' ');
    await supabaseAdmin.from('finance_email_history').insert({
      from_email: fromEmail,
      to_email: toEmail,
      subject,
      report_month: context.reportMonth,
      report_year: context.year,
      report_month_num: context.month,
      trigger_type: triggerType,
      status: 'Failed',
      attempt_number: attemptNumber,
      provider_name: 'unconfigured',
      error_message: missingMsg,
      triggered_by: callerUserId,
    });
    return jsonResponse({ error: missingMsg, missingConfiguration: true }, 400);
  }

  // Acquire history/idempotency lock row BEFORE sending
  const { data: lockRow, error: lockErr } = await supabaseAdmin
    .from('finance_email_history')
    .insert({
      from_email: fromEmail,
      to_email: toEmail,
      subject,
      report_month: context.reportMonth,
      report_year: context.year,
      report_month_num: context.month,
      trigger_type: triggerType,
      status: 'Processing',
      attempt_number: attemptNumber,
      provider_name: providerConfig.provider,
      triggered_by: callerUserId,
    })
    .select('id')
    .single();

  if (lockErr || !lockRow?.id) {
    if (lockErr?.code === '23505') {
      return jsonResponse({
        skipped: true,
        reason: `Duplicate automatic report blocked for ${context.reportMonth}.`,
      });
    }
    return jsonResponse(
      { error: lockErr?.message || 'Unable to create Finance email history record.' },
      500
    );
  }

  const historyId = lockRow.id as string;

  try {
    // 1. Fetch latest live Finance Task records + MID DATA Finance records + optional user_settings mid amounts
    const [financeRes, settingsRes, rootFoldersRes] = await Promise.all([
      supabaseAdmin
        .from('finance_entries')
        .select('*')
        .order('date', { ascending: false }),
      supabaseAdmin
        .from('user_settings')
        .select('preferences'),
      supabaseAdmin
        .from('folders')
        .select('id, name')
        .is('parent_id', null)
        .is('deleted_at', null),
    ]);

    if (financeRes.error) {
      throw new Error(`Failed to fetch Finance records: ${financeRes.error.message}`);
    }

    const midDataFolder = ((rootFoldersRes.data || []) as Array<{ id: string; name: string }>).find(
      (f) => {
        const lower = (f.name || '').trim().toLowerCase();
        return lower === 'mid data' || lower.replace(/\s+/g, '') === 'middata';
      }
    );

    let midFinanceQuery = supabaseAdmin
      .from('mid_finance_entries')
      .select('*')
      .order('date', { ascending: false });

    if (midDataFolder?.id) {
      midFinanceQuery = midFinanceQuery.or(`task_id.eq.${midDataFolder.id},task_id.is.null`);
    }

    const midFinanceRes = await midFinanceQuery;
    if (midFinanceRes.error) {
      throw new Error(
        `Failed to fetch MID DATA Finance records: ${midFinanceRes.error.message}`
      );
    }

    // Merge optional finance_entry_mid_amounts from user_settings if present
    const midMap: Record<string, number> = {};
    for (const s of settingsRes.data || []) {
      const prefs = (s?.preferences || {}) as Record<string, unknown>;
      const rawMap = prefs['finance_entry_mid_amounts'];
      if (rawMap && typeof rawMap === 'object') {
        for (const [entryId, val] of Object.entries(rawMap as Record<string, unknown>)) {
          const num = Number(val);
          if (Number.isFinite(num)) midMap[entryId] = num;
        }
      }
    }

    const referenceDate = new Date();
    const reportData = buildFinanceReportData(
      (financeRes.data || []) as FinanceReportEntry[],
      referenceDate,
      overrideMonth,
      midMap
    );

    const midReportData = buildMidFinanceReportData(
      (midFinanceRes.data || []) as MidFinanceReportEntry[],
      referenceDate,
      overrideMonth
    );

    const { html, text } = buildFinanceReportHtmlEmail(
      reportData,
      subject,
      customBody,
      midReportData
    );

    // 2. Generate BOTH separate PDFs strictly before sending (fails atomically if either fails)
    const financePdfBase64 = buildPdfReportBase64(reportData);
    const midFinancePdfBase64 = buildMidPdfReportBase64(midReportData);

    const attachments = [
      {
        filename: 'Finance_Report.pdf',
        content: financePdfBase64,
        contentType: 'application/pdf',
      },
      {
        filename: 'MID_DATA_Finance_Report.pdf',
        content: midFinancePdfBase64,
        contentType: 'application/pdf',
      },
    ];

    // 3. Deliver email and verify provider acceptance
    let providerMessageId = '';

    if (providerConfig.provider === 'resend') {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${providerConfig.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject,
          html,
          text,
          attachments: attachments.map((a) => ({
            filename: a.filename,
            content: a.content,
          })),
        }),
      });

      const resendJson = (await resendRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resendRes.ok) {
        const providerErr =
          (resendJson.message as string) ||
          (resendJson.error as string) ||
          `Resend API rejected request (HTTP ${resendRes.status}). Verify sender "${fromEmail}" and RESEND_API_KEY.`;
        throw new Error(providerErr);
      }
      providerMessageId = String(resendJson.id || '');
    } else if (providerConfig.provider === 'smtp') {
      const transporter = nodemailer.createTransport({
        host: providerConfig.smtpHost,
        port: providerConfig.smtpPort,
        secure: providerConfig.smtpSecure,
        requireTLS: !providerConfig.smtpSecure && providerConfig.smtpPort === 587,
        auth: {
          user: providerConfig.smtpUser,
          pass: providerConfig.smtpPass,
        },
      });

      const matchesSmtpUser =
        fromEmail.toLowerCase() === providerConfig.smtpUser.toLowerCase();
      const smtpEnvelopeFrom = matchesSmtpUser
        ? `"DM Finance Reports" <${providerConfig.smtpUser}>`
        : `"${fromEmail.replace(/"/g, '')}" <${providerConfig.smtpUser}>`;

      const info = await transporter.sendMail({
        from: smtpEnvelopeFrom,
        sender: providerConfig.smtpUser,
        replyTo: fromEmail,
        to: toEmail,
        subject,
        text,
        html,
        attachments: attachments.map((a) => ({
          filename: a.filename,
          content: a.content,
          encoding: 'base64',
          contentType: a.contentType,
        })),
      });

      if (!info?.accepted || info.accepted.length === 0) {
        throw new Error(`SMTP server rejected recipient "${toEmail}".`);
      }
      providerMessageId = String(info.messageId || '');
    }

    // 4. Mark Success ONLY after provider confirms acceptance
    await supabaseAdmin
      .from('finance_email_history')
      .update({
        status: 'Success',
        provider_message_id: providerMessageId || null,
        error_message: null,
      })
      .eq('id', historyId);

    return jsonResponse({
      success: true,
      historyId,
      provider: providerConfig.provider,
      providerMessageId,
      reportMonth: reportData.context.reportMonth,
      monthlyCount: reportData.monthly.entries.length,
      overallCount: reportData.overall.entries.length,
      midMonthlyCount: midReportData.monthly.entries.length,
      midOverallCount: midReportData.overall.entries.length,
    });
  } catch (err: unknown) {
    const rawMessage =
      err instanceof Error ? err.message : 'Unexpected error while sending Finance report email.';
    const errMessage =
      rawMessage.includes('535') || rawMessage.includes('Invalid login') || rawMessage.includes('BadCredentials')
        ? `SMTP authentication failed (${rawMessage}). Verify SMTP_HOST, SMTP_USER, and a valid 16-character Google App Password in SMTP_PASS.`
        : rawMessage;

    await supabaseAdmin
      .from('finance_email_history')
      .update({
        status: 'Failed',
        error_message: errMessage,
      })
      .eq('id', historyId);

    return jsonResponse({ error: errMessage, historyId }, 500);
  }
});
