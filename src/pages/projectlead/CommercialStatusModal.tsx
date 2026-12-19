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
  Complete: 'bg-[#00E676] text-black border-[#00E676]',
  'Follow Up': 'bg-[var(--color-primary)] text-black border-[var(--color-primary)]',
  'N/A': 'bg-[#252525] text-white border-[#333333]',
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
    if (isSubmitting) return;
    if (!isValidCommercialStatus(status)) {
      setStatusError('Please select a status.');
      return;
    }
    try {
      await onSave(status);
    } catch (err: unknown) {
      setStatusError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/75"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />
      <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Status
            </h2>
            <p className="text-xs text-[var(--color-primary)] mt-0.5 truncate">
              {entry.company_name}
              {entry.district ? ` · ${entry.district}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-7 w-7 neu-circle flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Select Status <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Status">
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
                    className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer border text-center ${
                      isSelected
                        ? STATUS_BUTTON_STYLES[opt]
                        : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {statusError && (
              <p className="text-[11px] text-red-400">{statusError}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-border-light)]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !status}
              className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Update Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
