import { useState, useEffect } from 'react';
import { X, AlertCircle } from 'lucide-react';
import type { MetaCampaignPerformanceRecord } from '@/services/metaAdsService';

interface MetaAdsPerformanceModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (values: {
    performance_date: string;
    amount_spent: number;
    reach: number;
    notes: string;
  }) => Promise<void>;
  initialData?: MetaCampaignPerformanceRecord | null;
  isSubmitting?: boolean;
}

export function MetaAdsPerformanceModal({
  open,
  onClose,
  onSave,
  initialData,
  isSubmitting = false,
}: MetaAdsPerformanceModalProps) {
  const [performanceDate, setPerformanceDate] = useState('');
  const [amountSpent, setAmountSpent] = useState('');
  const [reach, setReach] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  useEffect(() => {
    setErrorMsg(null);
    setLocalSubmitting(false);
    if (initialData) {
      setPerformanceDate(initialData.performance_date || '');
      setAmountSpent(String(initialData.amount_spent ?? ''));
      setReach(String(initialData.reach ?? ''));
      setNotes(initialData.notes || '');
    } else {
      setPerformanceDate(new Date().toISOString().split('T')[0]);
      setAmountSpent('');
      setReach('');
      setNotes('');
    }
  }, [initialData, open]);

  if (!open) return null;

  const busy = isSubmitting || localSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);

    if (!performanceDate.trim()) {
      setErrorMsg('Date is required.');
      return;
    }

    const spentNum = parseFloat(amountSpent);
    if (amountSpent.trim() === '' || Number.isNaN(spentNum) || spentNum < 0) {
      setErrorMsg('Enter a valid non-negative Amount Spent in ₹.');
      return;
    }

    const reachNum = Number(reach);
    if (reach.trim() === '' || Number.isNaN(reachNum) || reachNum < 0 || !Number.isInteger(reachNum)) {
      setErrorMsg('Enter a valid non-negative whole number for Reach.');
      return;
    }

    setLocalSubmitting(true);
    try {
      await onSave({
        performance_date: performanceDate.trim(),
        amount_spent: Number(spentNum.toFixed(2)),
        reach: reachNum,
        notes: notes.trim(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save performance entry.');
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-black/80"
        onClick={() => !busy && onClose()}
      />
      <div className="relative z-10 w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#252525] pb-3">
          <h2 className="text-sm font-semibold text-white">
            {initialData ? 'Edit Performance Entry' : 'Add Performance Entry'}
          </h2>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Date <span className="text-red-400">*</span>
            </label>
            <input
              type="date"
              required
              value={performanceDate}
              onChange={(e) => setPerformanceDate(e.target.value)}
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Amount Spent (₹) <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amountSpent}
                onChange={(e) => setAmountSpent(e.target.value)}
                placeholder="e.g. 450"
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Reach <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                step="1"
                min="0"
                required
                value={reach}
                onChange={(e) => setReach(e.target.value)}
                placeholder="e.g. 1250"
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Notes <span className="normal-case">(Optional)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional performance notes..."
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none resize-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
            <button
              type="button"
              onClick={() => !busy && onClose()}
              disabled={busy}
              className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Performance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
