import { useState, useEffect } from 'react';
import { X, CheckCircle, Clock, Calendar, FileText, User } from 'lucide-react';
import type { FreelanceLeadEntry, FreelanceLeadStatus } from '@/services/freelanceleadService';

interface FreelanceLeadUpdateModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: { status: FreelanceLeadStatus; approach_date?: string; short_notes?: string; contact_person?: string }) => void;
  entry: FreelanceLeadEntry | null;
  isSubmitting?: boolean;
}

export function FreelanceLeadUpdateModal({
  open,
  onClose,
  onSave,
  entry,
  isSubmitting = false,
}: FreelanceLeadUpdateModalProps) {
  const [status, setStatus] = useState<FreelanceLeadStatus>('Pending');
  const [approachDate, setApproachDate] = useState('');
  const [shortNotes, setShortNotes] = useState('');
  const [contactPerson, setContactPerson] = useState('');

  useEffect(() => {
    if (entry) {
      setStatus(entry.status || 'Pending');
      setApproachDate(entry.approach_date || '');
      setShortNotes(entry.short_notes || '');
      setContactPerson(entry.contact_person || '');
    }
  }, [entry, open]);

  if (!open || !entry) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      status,
      approach_date: approachDate ? approachDate : undefined,
      short_notes: shortNotes.trim() ? shortNotes.trim() : undefined,
      contact_person: contactPerson.trim() ? contactPerson.trim() : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Update Freelance Lead Details
            </h2>
            <p className="text-xs text-[var(--color-primary)] mt-0.5">{entry.hotel_name}</p>
          </div>
          <button
            onClick={onClose}
            className="h-7 w-7 neu-circle text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Status Selection */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Lead Status <span className="text-red-500">*</span>
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['Pending', 'No Response', 'Complete', 'Follow up'] as FreelanceLeadStatus[]).map((s) => {
                const isSelected = status === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border text-center ${
                      isSelected
                        ? s === 'Pending'
                          ? 'bg-red-500 text-white border-red-500'
                          : s === 'No Response'
                          ? 'bg-amber-400 text-black border-amber-400'
                          : s === 'Complete'
                          ? 'bg-[#00E676] text-black border-[#00E676]'
                          : 'bg-[var(--color-primary)] text-black border-[var(--color-primary)]'
                        : 'neu-btn text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contact Person Field */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Contact Person
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="e.g. John Doe / Manager"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
          </div>

          {/* Approach Date */}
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

          {/* Short Notes */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Short Notes
            </label>
            <textarea
              rows={3}
              value={shortNotes}
              onChange={(e) => setShortNotes(e.target.value)}
              placeholder="Enter updates, client remarks, or follow-up notes..."
              className="w-full rounded-lg neu-input p-2.5 text-xs text-[var(--color-text-primary)] focus:outline-none resize-none"
            />
          </div>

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
              {isSubmitting ? 'Updating...' : 'Update Details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
