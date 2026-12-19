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
  canDelete?: boolean;
}

function formatTelUri(phone: string): string {
  const cleaned = phone.trim().replace(/(?!^\+)[^\d]/g, '');
  return `tel:${cleaned}`;
}

const STATUS_BADGE_MAP: Record<CommercialProjectLeadStatus, { bg: string; text: string }> = {
  Complete: { bg: 'bg-[#00E676]/10 border border-[#00E676]/30', text: 'text-[#00E676]' },
  'Follow Up': { bg: 'bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/30', text: 'text-[var(--color-primary)]' },
  'N/A': { bg: 'bg-[#141414] border border-[#252525]', text: 'text-[#BDBDBD]' },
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
  canDelete = false,
}: CommercialDetailModalProps) {
  if (!open || !entry) return null;

  const badge = entry.status ? STATUS_BADGE_MAP[entry.status] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-xl neu-modal p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border-light)] pb-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="h-4 w-4 text-[var(--color-primary)] shrink-0" />
              <h2 className="text-sm font-semibold text-[var(--color-text-primary)] break-words">
                {entry.company_name}
              </h2>
            </div>
            {badge ? (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${badge.bg} ${badge.text}`}
              >
                {entry.status}
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] bg-[#141414] text-[var(--color-text-tertiary)] border border-[#252525]">
                Status Not Set
              </span>
            )}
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

        {/* Details */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-lg neu-pressed p-3 space-y-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
                <Map className="h-3 w-3 text-[var(--color-primary)]" />
                District
              </span>
              <p className="text-xs font-medium text-[var(--color-text-primary)]">
                {entry.district || '—'}
              </p>
            </div>

            <div className="rounded-lg neu-pressed p-3 space-y-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
                <Phone className="h-3 w-3 text-[var(--color-primary)]" />
                Mobile Number
              </span>
              {entry.mobile_number ? (
                <a
                  href={formatTelUri(entry.mobile_number)}
                  className="text-xs font-medium text-[var(--color-primary)] hover:underline inline-block"
                >
                  {entry.mobile_number}
                </a>
              ) : (
                <p className="text-xs text-[var(--color-text-tertiary)]">—</p>
              )}
            </div>
          </div>

          <div className="rounded-lg neu-pressed p-3 space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
              <Briefcase className="h-3 w-3 text-[var(--color-primary)]" />
              Service
            </span>
            <p className="text-xs font-medium text-[var(--color-text-primary)]">
              {entry.service || '—'}
            </p>
          </div>

          <div className="rounded-lg neu-pressed p-3 space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--color-text-tertiary)] flex items-center gap-1.5">
              <MapPin className="h-3 w-3 text-[var(--color-primary)]" />
              Address
            </span>
            <p className="text-xs text-[var(--color-text-primary)] whitespace-pre-wrap break-words leading-relaxed">
              {entry.address || '—'}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--color-border-light)]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(entry);
              }}
              className="px-3 py-1.5 rounded-lg neu-btn text-xs font-medium text-[var(--color-primary)] flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStatusClick(entry);
              }}
              className="px-3 py-1.5 rounded-lg neu-btn-primary text-xs font-semibold text-black flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Status
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDeleteClick(entry);
                }}
                className="px-3 py-1.5 rounded-lg neu-btn text-xs font-medium text-red-400 flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
