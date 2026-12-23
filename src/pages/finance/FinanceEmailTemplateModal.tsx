import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Mail,
  Send,
  Save,
  Clock,
  History,
  FileText,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Calendar,
  ShieldAlert,
} from 'lucide-react';
import {
  getFinanceEmailSettings,
  saveFinanceEmailSettings,
  getFinanceEmailHistory,
  checkFinanceEmailProviderStatus,
  generateLiveFinanceEmailPreview,
  sendFinanceEmailReportManual,
  downloadFinanceReportPdfAttachment,
  downloadMidDataFinanceReportPdfAttachment,
  getDefaultFinanceEmailSettings,
  isValidFinanceEmail,
  type FinanceEmailTemplateSettings,
} from '@/services/financeEmailReportService';
import type { FinanceEntry } from '@/services/financeService';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface FinanceEmailTemplateModalProps {
  open: boolean;
  onClose: () => void;
  taskId?: string;
  entries?: FinanceEntry[];
}

interface FinanceEmailTemplateManagerProps {
  mode?: 'modal' | 'page';
  open?: boolean;
  onClose?: () => void;
  taskId?: string;
  entries?: FinanceEntry[];
}

type ModalTab = 'compose' | 'schedule' | 'history';

function formatInr(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val) || 0);
}

function formatHistoryDateTimeIst(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

/**
 * Reusable Admin-only Finance & MID DATA Email Template workspace supporting:
 * live monthly & historical report generation for both Finance Task and MID DATA Finance,
 * template editing, dual PDF preview downloads (Finance_Report.pdf & MID_DATA_Finance_Report.pdf),
 * manual delivery, automatic month-end schedule configuration, and delivery history.
 */
export function FinanceEmailTemplateManager({
  mode = 'page',
  open = true,
  onClose,
  taskId,
  entries,
}: FinanceEmailTemplateManagerProps) {
  const isActive = mode === 'page' ? true : open;
  const queryClient = useQueryClient();
  const sendLockRef = useRef(false);
  const saveLockRef = useRef(false);

  const [activeTab, setActiveTab] = useState<ModalTab>('compose');
  const [formState, setFormState] = useState<FinanceEmailTemplateSettings>(() =>
    getDefaultFinanceEmailSettings()
  );
  const [draftBody, setDraftBody] = useState('');
  const [hasCustomBodyOverride, setHasCustomBodyOverride] = useState(false);
  const [sendErrorBanner, setSendErrorBanner] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const {
    data: savedSettings,
    isLoading: loadingSettings,
  } = useQuery({
    queryKey: ['financeEmailSettings'],
    queryFn: getFinanceEmailSettings,
    enabled: isActive,
  });

  const {
    data: livePreview,
    isLoading: loadingPreview,
    refetch: refetchPreview,
  } = useQuery({
    queryKey: ['financeEmailPreview', taskId || 'admin', entries?.length ?? 0],
    queryFn: () => generateLiveFinanceEmailPreview(taskId, entries),
    enabled: isActive,
  });

  const {
    data: providerStatus,
    isFetching: checkingProvider,
    refetch: refetchProviderStatus,
  } = useQuery({
    queryKey: ['financeEmailProviderStatus'],
    queryFn: checkFinanceEmailProviderStatus,
    enabled: isActive,
    staleTime: 1000 * 30,
  });

  const {
    data: emailHistory = [],
    isLoading: loadingHistory,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['financeEmailHistory'],
    queryFn: getFinanceEmailHistory,
    enabled: isActive,
  });

  const activeSmtpFromEmail = providerStatus?.smtpFromEmail?.trim() || '';
  const effectiveFromEmail = activeSmtpFromEmail || formState.from_email;

  // Sync fetched settings into local editable state when view mounts/opens or settings finish loading
  useEffect(() => {
    if (!isActive || !savedSettings) return;
    setFormState(
      activeSmtpFromEmail
        ? { ...savedSettings, from_email: activeSmtpFromEmail }
        : savedSettings
    );
    if (savedSettings.custom_body && savedSettings.custom_body.trim()) {
      setDraftBody(savedSettings.custom_body);
      setHasCustomBodyOverride(true);
    } else if (livePreview) {
      setDraftBody(livePreview.defaultBody);
      setHasCustomBodyOverride(false);
    }
  }, [isActive, savedSettings, livePreview, activeSmtpFromEmail]);

  useEffect(() => {
    if (!isActive || !livePreview || hasCustomBodyOverride) return;
    setDraftBody(livePreview.defaultBody);
  }, [isActive, livePreview, hasCustomBodyOverride]);

  const saveSettingsMutation = useMutation({
    mutationFn: async (next: FinanceEmailTemplateSettings) => saveFinanceEmailSettings(next),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['financeEmailSettings'] });
      setFormState(saved);
      toast.success('Email template & schedule settings saved');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    },
    onSettled: () => {
      saveLockRef.current = false;
    },
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      sendFinanceEmailReportManual({
        fromEmail: effectiveFromEmail,
        toEmail: formState.to_email,
        subject: formState.subject,
        customBody: hasCustomBodyOverride ? draftBody : null,
      }),
    onSuccess: (res) => {
      setSendErrorBanner(null);
      queryClient.invalidateQueries({ queryKey: ['financeEmailHistory'] });
      toast.success(
        `Finance report email sent via ${res.provider || 'provider'} to ${formState.to_email.trim()}`
      );
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Failed to send Finance report email.';
      setSendErrorBanner(msg);
      queryClient.invalidateQueries({ queryKey: ['financeEmailHistory'] });
      toast.error(msg);
    },
    onSettled: () => {
      sendLockRef.current = false;
    },
  });

  if (!isActive) return null;

  const validateAddresses = (): boolean => {
    if (!isValidFinanceEmail(effectiveFromEmail)) {
      toast.error('Please enter a valid From Email address.');
      return false;
    }
    if (!isValidFinanceEmail(formState.to_email)) {
      toast.error('Please enter a valid To Email address.');
      return false;
    }
    if (!formState.subject.trim()) {
      toast.error('Email subject is required.');
      return false;
    }
    return true;
  };

  const handleSaveTemplateAndSchedule = () => {
    if (saveLockRef.current || saveSettingsMutation.isPending) return;
    if (!validateAddresses()) return;

    saveLockRef.current = true;
    saveSettingsMutation.mutate({
      ...formState,
      from_email: effectiveFromEmail,
      custom_body: hasCustomBodyOverride && draftBody.trim() ? draftBody.trim() : null,
    });
  };

  const handleSendManualEmail = async () => {
    if (sendLockRef.current || sendMutation.isPending) return;
    if (!validateAddresses()) return;

    setSendErrorBanner(null);
    sendLockRef.current = true;
    try {
      await refetchPreview();
      await sendMutation.mutateAsync();
    } catch {
      // Handled by sendMutation.onError
    }
  };

  const handleRegenerateBody = async () => {
    const res = await refetchPreview();
    if (res.data) {
      setDraftBody(res.data.defaultBody);
      setHasCustomBodyOverride(false);
      setFormState((prev) => ({ ...prev, custom_body: null }));
      toast.success('Email content regenerated from latest Finance database records');
    }
  };

  const handleDownloadFinancePdf = async () => {
    if (!livePreview) return;
    setDownloadingKey('finance-pdf');
    try {
      await downloadFinanceReportPdfAttachment(livePreview);
      toast.success('Finance_Report.pdf downloaded');
    } catch {
      toast.error('Failed to generate Finance_Report.pdf');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadMidFinancePdf = async () => {
    if (!livePreview) return;
    setDownloadingKey('mid-finance-pdf');
    try {
      await downloadMidDataFinanceReportPdfAttachment(livePreview);
      toast.success('MID_DATA_Finance_Report.pdf downloaded');
    } catch {
      toast.error('Failed to generate MID_DATA_Finance_Report.pdf');
    } finally {
      setDownloadingKey(null);
    }
  };

  const panelBody = (
    <div
      className={cn(
        'w-full flex flex-col overflow-hidden',
        mode === 'modal'
          ? 'relative z-10 max-w-5xl rounded-xl neu-modal max-h-[92vh]'
          : 'rounded-xl bg-[#0D0D0D] border border-[#252525]'
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-[var(--color-border-light)] bg-[#0D0D0D]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#00E5F0]/15 border border-[#00E5F0]/30 text-[#00E5F0] shrink-0">
            <Mail className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white truncate">
              Finance Email Template &amp; Report Delivery
            </h2>
            <p className="text-[11px] text-[#BDBDBD] truncate">
              {livePreview
                ? `${livePreview.context.monthLabel} · ${livePreview.context.reportingPeriod}`
                : 'Loading Asia/Kolkata reporting period...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {providerStatus && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider border',
                providerStatus.configured
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
              )}
            >
              {providerStatus.configured
                ? `Provider: ${providerStatus.provider.toUpperCase()}`
                : 'Provider Setup Required'}
            </span>
          )}
          {mode === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={sendMutation.isPending}
              className="p-1.5 rounded-lg neu-circle text-[#BDBDBD] hover:text-white cursor-pointer disabled:opacity-50"
              aria-label="Close Email Template"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

        {/* Modal Sub-Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-4 sm:px-5 py-2.5 border-b border-[#252525] bg-black overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('compose')}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer border whitespace-nowrap transition-colors',
              activeTab === 'compose'
                ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
                : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white'
            )}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Compose &amp; Report Preview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer border whitespace-nowrap transition-colors',
              activeTab === 'schedule'
                ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
                : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white'
            )}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Auto Monthly Schedule</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              refetchHistory();
            }}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer border whitespace-nowrap transition-colors',
              activeTab === 'history'
                ? 'bg-[#00E5F0] text-black border-[#00E5F0] font-semibold'
                : 'bg-[#0D0D0D] border-[#252525] text-[#BDBDBD] hover:text-white'
            )}
          >
            <History className="h-3.5 w-3.5" />
            <span>Email History ({emailHistory.length})</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {loadingSettings || loadingPreview ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
            </div>
          ) : (
            <>
              {/* TAB 1: COMPOSE & PREVIEW */}
              {activeTab === 'compose' && (
                <div className="space-y-4">
                  {/* Provider Warning / Delivery Error */}
                  {providerStatus && !providerStatus.configured && (
                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 flex items-start gap-2.5">
                      <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold text-amber-300">
                          Backend Email Provider Not Configured Yet
                        </p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-200/90">
                          {providerStatus.missingItems.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                        {providerStatus.statusError && (
                          <p className="text-[11px] text-amber-300/80">
                            Details: {providerStatus.statusError}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {sendErrorBanner && (
                    <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-semibold text-red-300">Email Delivery Failed</p>
                        <p className="text-[11px]">{sendErrorBanner}</p>
                      </div>
                    </div>
                  )}

                  {/* Template Form Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="block text-[#BDBDBD] font-medium">
                          From Email *
                        </label>
                        {activeSmtpFromEmail && (
                          <span className="rounded bg-[#00E5F0]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#00E5F0]">
                            Active SMTP Email
                          </span>
                        )}
                      </div>
                      <input
                        type="email"
                        value={effectiveFromEmail}
                        readOnly={Boolean(activeSmtpFromEmail)}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, from_email: e.target.value }))
                        }
                        placeholder="SMTP sender email address"
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-white focus:outline-none read-only:opacity-85"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[#BDBDBD] font-medium">
                        To Email *
                      </label>
                      <input
                        type="email"
                        value={formState.to_email}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, to_email: e.target.value }))
                        }
                        placeholder="tripoexecutivelead@gmail.com"
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[#BDBDBD] font-medium">
                        Subject *
                      </label>
                      <input
                        type="text"
                        value={formState.subject}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, subject: e.target.value }))
                        }
                        placeholder="This Month Finance Report"
                        className="w-full rounded-lg neu-input px-3 py-2 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Email Compose Textarea */}
                  <div className="space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[#BDBDBD] font-medium">
                        Email Compose {hasCustomBodyOverride ? '(Customized)' : '(Auto-Generated from Latest Finance Data)'}
                      </label>
                      <button
                        type="button"
                        onClick={handleRegenerateBody}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Regenerate From Latest Data</span>
                      </button>
                    </div>
                    <textarea
                      rows={7}
                      value={draftBody}
                      onChange={(e) => {
                        setDraftBody(e.target.value);
                        setHasCustomBodyOverride(true);
                      }}
                      className="w-full rounded-lg neu-input p-3 text-xs text-white font-mono leading-relaxed focus:outline-none resize-y"
                    />
                  </div>

                  {/* Live Generated Report Summary Preview */}
                  {livePreview && (
                    <div className="rounded-xl bg-black border border-[#252525] p-3.5 sm:p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252525] pb-2">
                        <div>
                          <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                            Live Report Data Preview ({livePreview.context.monthLabel})
                          </h3>
                          <p className="text-[11px] text-[#BDBDBD]">
                            Period: {livePreview.context.reportingPeriod} &middot; Generated: {livePreview.context.generatedAtDisplay}
                          </p>
                        </div>
                        <span className="rounded bg-[#00E5F0]/15 px-2 py-0.5 text-[10px] font-semibold text-[#00E5F0]">
                          Monthly: {livePreview.monthly.entries.length} &middot; All-Time: {livePreview.overall.entries.length}
                        </span>
                      </div>

                      {/* Monthly KPI Summary Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
                          <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                            Month Total Income
                          </span>
                          <p className="text-sm font-semibold text-emerald-400">
                            {formatInr(livePreview.monthly.totalIncome)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] px-3 py-2">
                          <span className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold">
                            Month Total Expenses
                          </span>
                          <p className="text-sm font-semibold text-rose-400">
                            {formatInr(livePreview.monthly.totalExpenses)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-[#0D0D0D] border border-[#00E5F0]/40 px-3 py-2">
                          <span className="text-[10px] uppercase tracking-wider text-[#00E5F0] font-semibold">
                            Month Balance / Profit
                          </span>
                          <p className="text-sm font-semibold text-[#00E5F0]">
                            {formatInr(livePreview.monthly.balance)}
                          </p>
                        </div>
                      </div>

                      {/* Category-Wise Breakdown Table */}
                      <div className="overflow-x-auto rounded-lg border border-[#252525]">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-[#0D0D0D] text-[10px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                              <th className="py-2 px-3">Category</th>
                              <th className="py-2 px-3 text-center">Entries</th>
                              <th className="py-2 px-3 text-right">Income</th>
                              <th className="py-2 px-3 text-right">Expenses</th>
                              <th className="py-2 px-3 text-right">Net</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#252525] text-white">
                            {livePreview.monthly.categories.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="py-3 px-3 text-center text-[#BDBDBD]">
                                  No transactions recorded yet for {livePreview.context.monthLabel}.
                                </td>
                              </tr>
                            ) : (
                              livePreview.monthly.categories.map((cat) => (
                                <tr key={cat.category}>
                                  <td className="py-2 px-3 font-medium">{cat.category}</td>
                                  <td className="py-2 px-3 text-center text-[#BDBDBD]">{cat.count}</td>
                                  <td className="py-2 px-3 text-right text-emerald-400">
                                    {formatInr(cat.income)}
                                  </td>
                                  <td className="py-2 px-3 text-right text-rose-400">
                                    {formatInr(cat.expenses)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-semibold text-[#00E5F0]">
                                    {formatInr(cat.net)}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Live MID DATA Finance Section Summary Preview */}
                      <div className="rounded-lg bg-[#0D0D0D] border border-[#252525] p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-white">
                            MID DATA Finance Section ({livePreview.context.monthLabel})
                          </h4>
                          <span className="rounded bg-[#00E5F0]/15 px-2 py-0.5 text-[10px] font-semibold text-[#00E5F0]">
                            Monthly: {livePreview.midMonthly.entries.length} &middot; All-Time: {livePreview.midOverall.entries.length}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="rounded-lg bg-black border border-[#252525] px-3 py-2">
                            <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                              MID Incoming
                            </span>
                            <p className="text-xs font-semibold text-emerald-400">
                              {formatInr(livePreview.midMonthly.incomingTotal)}
                            </p>
                          </div>
                          <div className="rounded-lg bg-black border border-[#252525] px-3 py-2">
                            <span className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold">
                              MID Outgoing
                            </span>
                            <p className="text-xs font-semibold text-rose-400">
                              {formatInr(livePreview.midMonthly.outgoingTotal)}
                            </p>
                          </div>
                          <div className="rounded-lg bg-black border border-[#00E5F0]/40 px-3 py-2">
                            <span className="text-[10px] uppercase tracking-wider text-[#00E5F0] font-semibold">
                              MID Total Amount
                            </span>
                            <p className="text-xs font-semibold text-[#00E5F0]">
                              {formatInr(livePreview.midMonthly.overallTotal)}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Attachments Preview & Download (2 Separate PDFs Only) */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
                          Email Attachments (2 Separate PDFs Only)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={handleDownloadFinancePdf}
                            disabled={downloadingKey === 'finance-pdf'}
                            className="flex items-center justify-between gap-2 rounded-lg neu-btn border border-[#00E5F0]/50 px-3 py-2 text-[11px] text-white cursor-pointer"
                            title="Separate Finance Task PDF attached to every outgoing email"
                          >
                            <span className="truncate font-mono">
                              1. Finance_Report.pdf
                            </span>
                            {downloadingKey === 'finance-pdf' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00E5F0] shrink-0" />
                            ) : (
                              <Download className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={handleDownloadMidFinancePdf}
                            disabled={downloadingKey === 'mid-finance-pdf'}
                            className="flex items-center justify-between gap-2 rounded-lg neu-btn border border-[#00E5F0]/50 px-3 py-2 text-[11px] text-white cursor-pointer"
                            title="MID DATA Finance Section PDF attached to every outgoing email"
                          >
                            <span className="truncate font-mono">
                              2. MID_DATA_Finance_Report.pdf
                            </span>
                            {downloadingKey === 'mid-finance-pdf' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00E5F0] shrink-0" />
                            ) : (
                              <Download className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: AUTO MONTHLY SCHEDULE & PROVIDER SETTINGS */}
              {activeTab === 'schedule' && (
                <div className="space-y-4 text-xs">
                  <div className="rounded-xl bg-black border border-[#252525] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252525] pb-3">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          Automatic Monthly Email Delivery
                        </h3>
                        <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                          Runs server-side via Supabase pg_cron + Edge Function even when nobody is logged in.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            auto_send_enabled: !prev.auto_send_enabled,
                          }))
                        }
                        className={cn(
                          'rounded-lg px-3.5 py-1.5 text-xs font-semibold border cursor-pointer transition-colors',
                          formState.auto_send_enabled
                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                            : 'bg-[#0D0D0D] text-[#BDBDBD] border-[#252525]'
                        )}
                      >
                        {formState.auto_send_enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 flex items-center gap-1.5 text-[#BDBDBD] font-medium">
                          <Calendar className="h-3.5 w-3.5 text-[#00E5F0]" />
                          <span>Monthly Execution Day</span>
                        </label>
                        <select
                          value={formState.schedule_day_mode}
                          onChange={(e) =>
                            setFormState((prev) => ({
                              ...prev,
                              schedule_day_mode:
                                e.target.value === 'custom_day' ? 'custom_day' : 'last_day',
                              schedule_day_of_month:
                                e.target.value === 'custom_day'
                                  ? prev.schedule_day_of_month || 28
                                  : null,
                            }))
                          }
                          className="w-full rounded-lg neu-input px-3 py-2 text-xs text-white focus:outline-none"
                        >
                          <option value="last_day">
                            Last Calendar Day of Every Month (28/29/30/31)
                          </option>
                          <option value="custom_day">Specific Day of Month (1–28)</option>
                        </select>
                      </div>

                      {formState.schedule_day_mode === 'custom_day' && (
                        <div>
                          <label className="mb-1 block text-[#BDBDBD] font-medium">
                            Day of Month (1–28)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={28}
                            value={formState.schedule_day_of_month ?? 28}
                            onChange={(e) =>
                              setFormState((prev) => ({
                                ...prev,
                                schedule_day_of_month: Math.min(
                                  28,
                                  Math.max(1, Number(e.target.value) || 1)
                                ),
                              }))
                            }
                            className="w-full rounded-lg neu-input px-3 py-2 text-xs text-white focus:outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <label className="mb-1 flex items-center gap-1.5 text-[#BDBDBD] font-medium">
                          <Clock className="h-3.5 w-3.5 text-[#00E5F0]" />
                          <span>Schedule Time (Asia/Kolkata)</span>
                        </label>
                        <input
                          type="time"
                          value={formState.schedule_time_ist}
                          onChange={(e) =>
                            setFormState((prev) => ({
                              ...prev,
                              schedule_time_ist: e.target.value || '23:59',
                            }))
                          }
                          className="w-full rounded-lg neu-input px-3 py-2 text-xs text-white focus:outline-none"
                        />
                        <p className="text-[10px] text-[#BDBDBD] mt-1">
                          Default: 23:59 (11:59 PM IST) on the last calendar day of every month.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Provider Security & Secrets Status */}
                  <div className="rounded-xl bg-black border border-[#252525] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                        Backend Email Provider &amp; Security Check
                      </h4>
                      <button
                        type="button"
                        onClick={() => refetchProviderStatus()}
                        disabled={checkingProvider}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer"
                      >
                        <RefreshCw
                          className={cn('h-3 w-3', checkingProvider && 'animate-spin')}
                        />
                        <span>Re-check Status</span>
                      </button>
                    </div>

                    {providerStatus?.configured ? (
                      <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 flex items-center gap-2 text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        <span>
                          Email provider configured ({providerStatus.provider.toUpperCase()}) via server-side secrets.
                        </span>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 space-y-1.5 text-amber-200">
                        <p className="font-semibold text-amber-300">
                          Server-Side Secrets Required Before Sending:
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-[11px]">
                          <li>
                            Deploy Supabase migration <code>056_finance_monthly_email_report.sql</code> and Edge Function <code>finance-monthly-email-report</code>.
                          </li>
                          <li>
                            Set Supabase Edge Function secret <code>RESEND_API_KEY</code> (or <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>) and verify sender domain for <code>{formState.from_email}</code>.
                          </li>
                          <li>
                            Set <code>FINANCE_CRON_SECRET</code> in both Edge Function secrets and Supabase Vault (<code>supabase_url</code>, <code>finance_cron_secret</code>) for <code>pg_cron</code> execution.
                          </li>
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: EMAIL HISTORY */}
              {activeTab === 'history' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                      Email Sending History (Asia/Kolkata)
                    </h3>
                    <button
                      type="button"
                      onClick={() => refetchHistory()}
                      className="inline-flex items-center gap-1 rounded-lg neu-btn px-2.5 py-1 text-[11px] font-medium text-[#00E5F0] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {loadingHistory ? (
                    <div className="flex h-36 items-center justify-center">
                      <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0]" />
                    </div>
                  ) : emailHistory.length === 0 ? (
                    <div className="rounded-xl bg-black border border-[#252525] p-8 text-center text-xs text-[#BDBDBD]">
                      No Finance email delivery records yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-[#252525]">
                      <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-black text-[10px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                            <th className="py-2.5 px-3">Date &amp; Time</th>
                            <th className="py-2.5 px-3">From</th>
                            <th className="py-2.5 px-3">To</th>
                            <th className="py-2.5 px-3">Subject</th>
                            <th className="py-2.5 px-3">Month</th>
                            <th className="py-2.5 px-3">Type</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Error Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#252525] text-white">
                          {emailHistory.map((row) => (
                            <tr key={row.id} className="hover:bg-black/60">
                              <td className="py-2 px-3 whitespace-nowrap text-[#BDBDBD]">
                                {formatHistoryDateTimeIst(row.sent_at)}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">{row.from_email}</td>
                              <td className="py-2 px-3 whitespace-nowrap text-[#00E5F0]">
                                {row.to_email}
                              </td>
                              <td className="py-2 px-3 max-w-[180px] truncate">{row.subject}</td>
                              <td className="py-2 px-3 whitespace-nowrap font-mono">
                                {row.report_month}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={cn(
                                    'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase',
                                    row.trigger_type === 'Automatic'
                                      ? 'bg-[#00E5F0]/15 text-[#00E5F0]'
                                      : 'bg-white/10 text-white'
                                  )}
                                >
                                  {row.trigger_type}
                                </span>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={cn(
                                    'inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase',
                                    row.status === 'Success'
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : row.status === 'Failed'
                                        ? 'bg-rose-500/15 text-rose-400'
                                        : 'bg-amber-500/15 text-amber-400'
                                  )}
                                >
                                  {row.status}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-[11px] text-rose-300 max-w-[240px] break-words">
                                {row.error_message || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div
          className={cn(
            'flex flex-wrap items-center gap-2.5 px-4 sm:px-5 py-3 border-t border-[var(--color-border-light)] bg-[#0D0D0D]',
            mode === 'modal' && onClose ? 'justify-between' : 'justify-end'
          )}
        >
          {mode === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={sendMutation.isPending}
              className="rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer disabled:opacity-50"
            >
              Close
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveTemplateAndSchedule}
              disabled={saveSettingsMutation.isPending || loadingSettings}
              className="flex items-center gap-1.5 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[#00E5F0] cursor-pointer disabled:opacity-50"
            >
              {saveSettingsMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{activeTab === 'schedule' ? 'Save Schedule' : 'Save Template'}</span>
            </button>

            <button
              type="button"
              onClick={handleSendManualEmail}
              disabled={sendMutation.isPending || loadingSettings || loadingPreview}
              className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-4 py-2 text-xs font-semibold text-black cursor-pointer disabled:opacity-50"
            >
              {sendMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Sending Email...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Email</span>
                </>
              )}
            </button>
          </div>
        </div>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80">
        <div
          className="absolute inset-0"
          onClick={() => !sendMutation.isPending && onClose?.()}
        />
        {panelBody}
      </div>
    );
  }

  return panelBody;
}

export function FinanceEmailTemplateModal({
  open,
  onClose,
  taskId,
  entries,
}: FinanceEmailTemplateModalProps) {
  return (
    <FinanceEmailTemplateManager
      mode="modal"
      open={open}
      onClose={onClose}
      taskId={taskId}
      entries={entries}
    />
  );
}
