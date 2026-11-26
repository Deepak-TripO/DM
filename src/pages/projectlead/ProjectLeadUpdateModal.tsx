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
  Confirm: 'bg-emerald-500 text-white border-emerald-600 shadow-md',
  'Follow Up': 'bg-pink-500 text-white border-pink-600 shadow-md',
  'N/A': 'bg-slate-500 text-white border-slate-600 shadow-md',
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
      <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-3xl neu-modal p-6 md:p-8 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-4">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-black text-[var(--color-text-primary)]">
              Status
            </h2>
            <p className="text-xs font-bold text-blue-500 mt-0.5 truncate">
              {entry.name}
              {entry.college_name ? ` · ${entry.college_name}` : ''}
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

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {/* Status Selection (Confirm, Follow Up, N/A only) */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2">
              <CheckCircle className="h-3.5 w-3.5 text-blue-500" />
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
                    className={`py-2.5 px-2 rounded-xl text-xs font-black transition-all cursor-pointer border text-center ${
                      isSelected
                        ? STATUS_BUTTON_STYLES[opt]
                        : 'neu-btn text-[var(--color-text-secondary)] border-transparent'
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

          {/* Short Notes: visible ONLY when Follow Up is selected */}
          {status === 'Follow Up' && (
            <div className="space-y-1.5">
              <label
                htmlFor="project-lead-short-notes"
                className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
              >
                <FileText className="h-3.5 w-3.5 text-pink-500" />
                Short Notes
              </label>
              <textarea
                id="project-lead-short-notes"
                rows={3}
                value={shortNotes}
                onChange={(e) => setShortNotes(e.target.value)}
                placeholder="Enter follow-up notes (optional)..."
                className="w-full rounded-xl neu-pressed p-3 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-pink-500/40 resize-none"
              />
            </div>
          )}

          {/* Actions */}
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
              disabled={isSubmitting}
              className="neu-btn-primary px-6 py-2.5 rounded-xl text-xs font-extrabold text-white shadow-md hover:scale-[1.02] cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Save Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
