import { X, Building2, MapPin, Map, Phone, Briefcase, Edit3, RefreshCw, Trash2 } from 'lucide-react';
import {
  type CommercialProjectLeadEntry,
  type CommercialProjectLeadStatus,
} from '@/services/projectLeadService';

interface CommercialDetailModalProps {
  open: boolean;
  onClose: () => void;
  entry: CommercialProjectLeadEntry | null;
  onEdit: (entry: CommercialProjectLeadEntry) => void;
  onStatusClick: (entry: CommercialProjectLeadEntry) => void;
  onDeleteClick: (entry: CommercialProjectLeadEntry) => void;
}

const STATUS_BADGE_MAP: Record<CommercialProjectLeadStatus, { bg: string; text: string }> = {
  Complete: { bg: 'bg-emerald-500/15 border border-emerald-500/30', text: 'text-emerald-600' },
  'Follow Up': { bg: 'bg-pink-500/15 border border-pink-500/30', text: 'text-pink-600' },
  'N/A': { bg: 'bg-slate-500/15 border border-slate-500/30', text: 'text-slate-600' },
};

/**
 * Detail modal displaying the complete information for a Commercial Project Lead record,
 * including the full Address and quick actions (Edit, Status, Delete).
 */
export function CommercialDetailModal({
  open,
  onClose,
  entry,
  onEdit,
  onStatusClick,
  onDeleteClick,
}: CommercialDetailModalProps) {
  if (!open || !entry) return null;

  const badge = entry.status ? STATUS_BADGE_MAP[entry.status] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-3xl neu-modal p-6 md:p-8 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border-light)]/40 pb-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-4 w-4 text-blue-500 shrink-0" />
              <h2 className="text-base md:text-lg font-black text-[var(--color-text-primary)] break-words">
                {entry.company_name}
              </h2>
            </div>
            {badge ? (
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${badge.bg} ${badge.text}`}
              >
                {entry.status}
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--color-bg-tertiary)] text-[var(--color-text-tertiary)]">
                Status Not Set
              </span>
            )}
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

        {/* Details */}
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl neu-pressed p-3.5 space-y-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
                <Map className="h-3.5 w-3.5 text-indigo-500" />
                District
              </span>
              <p className="text-xs font-extrabold text-[var(--color-text-primary)]">
                {entry.district || '—'}
              </p>
            </div>

            <div className="rounded-2xl neu-pressed p-3.5 space-y-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-emerald-500" />
                Mobile Number
              </span>
              {entry.mobile_number ? (
                <a
                  href={`tel:${entry.mobile_number}`}
                  className="text-xs font-extrabold text-blue-600 hover:underline inline-block"
                >
                  {entry.mobile_number}
                </a>
              ) : (
                <p className="text-xs font-bold text-[var(--color-text-tertiary)]">—</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl neu-pressed p-3.5 space-y-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
              <Briefcase className="h-3.5 w-3.5 text-purple-500" />
              Service
            </span>
            <p className="text-xs font-extrabold text-[var(--color-text-primary)]">
              {entry.service || '—'}
            </p>
          </div>

          <div className="rounded-2xl neu-pressed p-3.5 space-y-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-amber-500" />
              Address
            </span>
            <p className="text-xs font-semibold text-[var(--color-text-primary)] whitespace-pre-wrap break-words leading-relaxed">
              {entry.address || '—'}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[var(--color-border-light)]/40">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(entry);
              }}
              className="px-3.5 py-2 rounded-xl neu-btn text-xs font-extrabold text-[var(--color-text-primary)] hover:text-blue-500 flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5 text-blue-500" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStatusClick(entry);
              }}
              className="px-3.5 py-2 rounded-xl neu-btn text-xs font-extrabold text-[var(--color-text-primary)] hover:text-indigo-500 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-indigo-500" />
              Status
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onDeleteClick(entry);
              }}
              className="px-3.5 py-2 rounded-xl neu-btn text-xs font-extrabold text-red-500 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl neu-btn text-xs font-extrabold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
