import { useState, useEffect } from 'react';
import { X, CheckCircle } from 'lucide-react';
import {
  COMMERCIAL_PROJECT_LEAD_STATUS_OPTIONS,
  type CommercialProjectLeadEntry,
  type CommercialProjectLeadStatus,
} from '@/services/projectLeadService';

interface CommercialStatusModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (status: CommercialProjectLeadStatus) => Promise<void> | void;
  entry: CommercialProjectLeadEntry | null;
  isSubmitting?: boolean;
}

const STATUS_BUTTON_STYLES: Record<CommercialProjectLeadStatus, string> = {
  Complete: 'bg-emerald-500 text-white border-emerald-600 shadow-md',
  'Follow Up': 'bg-pink-500 text-white border-pink-600 shadow-md',
  'N/A': 'bg-slate-500 text-white border-slate-600 shadow-md',
};

function isValidCommercialStatus(value?: string | null): value is CommercialProjectLeadStatus {
  return value === 'Complete' || value === 'Follow Up' || value === 'N/A';
}

/**
 * Status modal for Commercial Project Lead records with Complete, Follow Up, and N/A choices.
 */
export function CommercialStatusModal({
  open,
  onClose,
  onSave,
  entry,
  isSubmitting = false,
}: CommercialStatusModalProps) {
  const [status, setStatus] = useState<CommercialProjectLeadStatus | ''>('');
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    setStatusError(null);
    if (entry && isValidCommercialStatus(entry.status)) {
      setStatus(entry.status);
    } else {
      setStatus('');
    }
  }, [entry, open]);

  if (!open || !entry) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidCommercialStatus(status)) {
      setStatusError('Please select a status.');
      return;
    }
    await onSave(status);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-3xl neu-modal p-6 md:p-8 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-4">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-black text-[var(--color-text-primary)]">
              Status
            </h2>
            <p className="text-xs font-bold text-blue-500 mt-0.5 truncate">
              {entry.company_name}
              {entry.district ? ` · ${entry.district}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 neu-circle flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2">
              <CheckCircle className="h-3.5 w-3.5 text-emerald-500" />
              Select Status <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Status">
              {COMMERCIAL_PROJECT_LEAD_STATUS_OPTIONS.map((opt) => {
                const isSelected = status === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setStatus(opt);
                      setStatusError(null);
                    }}
                    className={`py-3 px-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer border text-center ${
                      isSelected
                        ? STATUS_BUTTON_STYLES[opt]
                        : 'neu-btn text-[var(--color-text-secondary)] border-transparent hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {statusError && (
              <p className="text-[11px] font-bold text-red-500">{statusError}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--color-border-light)]/40">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl neu-btn text-xs font-extrabold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !status}
              className="neu-btn-primary px-6 py-2.5 rounded-xl text-xs font-extrabold text-white shadow-md hover:scale-[1.02] cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Update Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
