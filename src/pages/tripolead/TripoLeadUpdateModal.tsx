import { useState, useEffect } from 'react';
import { X, Tag, Calendar, FileText, Phone, AlertCircle } from 'lucide-react';
import type { TripoLeadEntry, TripoLeadStatus } from '@/services/tripoleadService';

interface TripoLeadUpdateModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: { status: TripoLeadStatus; approach_date?: string; short_notes?: string; mobile_number?: string }) => Promise<any> | void;
  entry: TripoLeadEntry | null;
  isSubmitting?: boolean;
}

export function TripoLeadUpdateModal({
  open,
  onClose,
  onSave,
  entry,
  isSubmitting = false,
}: TripoLeadUpdateModalProps) {
  const [status, setStatus] = useState<TripoLeadStatus>('Pending');
  const [approachDate, setApproachDate] = useState('');
  const [shortNotes, setShortNotes] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    if (entry) {
      setStatus(entry.status || 'No Status');
      setApproachDate(entry.approach_date || new Date().toISOString().split('T')[0]);
      setShortNotes(entry.short_notes || '');
      setMobileNumber(entry.mobile_number || '');
    }
  }, [entry, open]);

  if (!open || !entry) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await onSave({
        status,
        approach_date: approachDate || undefined,
        short_notes: shortNotes.trim() || undefined,
        mobile_number: mobileNumber.trim() || undefined,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Duplicate TripO Lead entry. This lead already exists.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-xl neu-modal p-5 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Update Entry Status
            </h2>
            <p className="text-xs text-[var(--color-primary)] mt-0.5">
              {entry.hotel_name} &middot; <span className="text-[var(--color-text-secondary)]">{entry.district}, {entry.area}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="h-7 w-7 neu-circle text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Update Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Mobile Number */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Mobile Number
            </label>
            <input
              type="tel"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="e.g. +91 98765 43210"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
          </div>

          {/* 1. Status Dropdown */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Status <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <select
                required
                value={status}
                onChange={(e) => setStatus(e.target.value as TripoLeadStatus)}
                className={`w-full rounded-lg neu-input px-3 py-2 text-xs font-medium focus:outline-none cursor-pointer ${
                  status === 'No Response'
                    ? 'text-amber-400'
                    : status === 'Pending'
                    ? 'text-red-400'
                    : status === 'Complete'
                    ? 'text-[#00E676]'
                    : status === 'Follow up' || status === 'Follow Up'
                    ? 'text-[var(--color-primary)]'
                    : status === 'Interested'
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--color-text-tertiary)]'
                }`}
              >
                <option value="No Status" className="text-gray-400 font-medium">
                  No Status — Gray
                </option>
                <option value="Interested" className="text-[#00E5F0] font-medium">
                  Interested — Sky Blue
                </option>
                <option value="Follow up" className="text-[#00E5F0] font-medium">
                  Follow up — Pink
                </option>
                <option value="No Response" className="text-amber-400 font-medium">
                  No Response — Yellow
                </option>
                <option value="Pending" className="text-red-400 font-medium">
                  Pending — Red
                </option>
                <option value="Complete" className="text-[#00E676] font-medium">
                  Complete — Green
                </option>
              </select>
            </div>
            {/* Status Preview Badge */}
            <div className="pt-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-medium border ${
                  status === 'No Response'
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    : status === 'Pending'
                    ? 'bg-red-500/10 text-red-400 border-red-500/30'
                    : status === 'Complete'
                    ? 'bg-[#00E676]/10 text-[#00E676] border-[#00E676]/30'
                    : status === 'Follow up' || status === 'Follow Up'
                    ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30'
                    : status === 'Interested'
                    ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30'
                    : 'bg-[#141414] text-[#BDBDBD] border-[#252525]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status === 'No Response'
                      ? 'bg-amber-400'
                      : status === 'Pending'
                      ? 'bg-red-400'
                      : status === 'Complete'
                      ? 'bg-[#00E676]'
                      : status === 'Follow up' || status === 'Follow Up'
                      ? 'bg-[var(--color-primary)]'
                      : status === 'Interested'
                      ? 'bg-[var(--color-primary)]'
                      : 'bg-[#737373]'
                  }`}
                />
                {status || 'No Status'}
              </span>
            </div>
          </div>

          {/* 2. Approach Date */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Approach Date
            </label>
            <input
              type="date"
              value={approachDate}
              onChange={(e) => setApproachDate(e.target.value)}
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
          </div>

          {/* 3. Short Notes */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Short Notes
            </label>
            <textarea
              rows={3}
              value={shortNotes}
              onChange={(e) => setShortNotes(e.target.value)}
              placeholder="Enter brief note about this lead approach..."
              className="w-full rounded-lg neu-input p-2.5 text-xs text-[var(--color-text-primary)] focus:outline-none resize-none"
            />
          </div>

          {/* Error Message Display */}
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Form Actions */}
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
              {isSubmitting ? 'Saving...' : 'Save Update'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
