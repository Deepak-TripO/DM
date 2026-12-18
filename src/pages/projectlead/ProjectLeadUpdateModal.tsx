import { useState, useEffect } from 'react';
import { X, CheckCircle, FileText } from 'lucide-react';
import {
  PROJECT_LEAD_STATUS_OPTIONS,
  type ProjectLeadEntry,
  type ProjectLeadStatus,
} from '@/services/projectLeadService';

interface ProjectLeadUpdateModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: {
    status: ProjectLeadStatus;
    short_notes?: string | null;
  }) => Promise<void> | void;
  entry: ProjectLeadEntry | null;
  isSubmitting?: boolean;
}

const STATUS_BUTTON_STYLES: Record<ProjectLeadStatus, string> = {
  Confirm: 'bg-[#00E676] text-black border-[#00E676]',
  'Follow Up': 'bg-[var(--color-primary)] text-black border-[var(--color-primary)]',
  'N/A': 'bg-[#252525] text-white border-[#333333]',
};

function isValidStatus(value?: string | null): value is ProjectLeadStatus {
  return value === 'Confirm' || value === 'Follow Up' || value === 'N/A';
}

/**
 * Status update modal for Project Lead with Confirm, Follow Up, and N/A choices.
 * Shows optional Short Notes only when Follow Up is selected.
 */
export function ProjectLeadUpdateModal({
  open,
  onClose,
  onSave,
  entry,
  isSubmitting = false,
}: ProjectLeadUpdateModalProps) {
  const [status, setStatus] = useState<ProjectLeadStatus | ''>('');
  const [shortNotes, setShortNotes] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    setStatusError(null);
    if (entry) {
      const valid = isValidStatus(entry.status);
      setStatus(valid ? (entry.status as ProjectLeadStatus) : '');
      setShortNotes(valid && entry.status === 'Follow Up' ? entry.short_notes || '' : '');
    } else {
      setStatus('');
      setShortNotes('');
    }
  }, [entry, open]);

  if (!open || !entry) return null;

  const handleStatusSelect = (nextStatus: ProjectLeadStatus) => {
    setStatus(nextStatus);
    setStatusError(null);
    if (nextStatus !== 'Follow Up') {
      setShortNotes('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidStatus(status)) {
      setStatusError('Please select a status.');
      return;
    }

    await onSave({
      status,
      short_notes: status === 'Follow Up' ? shortNotes.trim() || null : null,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Status
            </h2>
            <p className="text-xs text-[var(--color-primary)] mt-0.5 truncate">
              {entry.name}
              {entry.college_name ? ` · ${entry.college_name}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 neu-circle flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-3.5">
          {/* Status Selection (Confirm, Follow Up, N/A only) */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Select Status <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PROJECT_LEAD_STATUS_OPTIONS.map((opt) => {
                const isSelected = status === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleStatusSelect(opt)}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer border text-center ${
                      isSelected
                        ? STATUS_BUTTON_STYLES[opt]
                        : 'neu-btn text-[var(--color-text-secondary)]'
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

          {/* Short Notes: visible ONLY when Follow Up is selected */}
          {status === 'Follow Up' && (
            <div className="space-y-1">
              <label
                htmlFor="project-lead-short-notes"
                className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                Short Notes
              </label>
              <textarea
                id="project-lead-short-notes"
                rows={3}
                value={shortNotes}
                onChange={(e) => setShortNotes(e.target.value)}
                placeholder="Enter follow-up notes (optional)..."
                className="w-full rounded-lg neu-input p-2.5 text-xs text-[var(--color-text-primary)] focus:outline-none resize-none"
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-border-light)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Save Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
