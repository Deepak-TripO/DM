import { useState, useEffect, useRef } from 'react';
import { X, Building2, MapPin, Map, Phone, Briefcase } from 'lucide-react';
import {
  PROJECT_LEAD_TAMIL_NADU_DISTRICTS,
  findDuplicateCommercialLead,
  DUPLICATE_COMMERCIAL_LEAD_MESSAGE,
  type CommercialProjectLeadEntry,
} from '@/services/projectLeadService';

export interface CommercialProjectLeadFormValues {
  company_name: string;
  address: string;
  district: string;
  mobile_number: string;
  service: string;
}

interface CommercialEntryModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: CommercialProjectLeadFormValues) => Promise<void> | void;
  initialData?: CommercialProjectLeadEntry | null;
  existingEntries?: CommercialProjectLeadEntry[];
  isSubmitting?: boolean;
}

interface FormErrors {
  company_name?: string;
  address?: string;
  district?: string;
  mobile_number?: string;
  service?: string;
  submit?: string;
}

/** Validates a mobile number (allowed phone characters and 10 to 15 digits). */
function validateMobileNumber(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Mobile Number is required.';
  }
  if (!/^[+\d\s()-]+$/.test(trimmed)) {
    return 'Please enter a valid mobile number (digits only, optional + or spaces).';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return 'Please enter a valid mobile number (10 to 15 digits).';
  }
  return undefined;
}

/**
 * Modal form for creating or editing a Commercial Project Lead entry
 * with Company Name, Address, District (Tamil Nadu), Mobile Number, and Service.
 */
export function CommercialEntryModal({
  open,
  onClose,
  onSave,
  initialData,
  existingEntries = [],
  isSubmitting = false,
}: CommercialEntryModalProps) {
  const [companyName, setCompanyName] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [service, setService] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    setErrors({});
    setLocalSubmitting(false);
    submitLockRef.current = false;

    if (initialData) {
      setCompanyName(initialData.company_name || '');
      setAddress(initialData.address || '');
      setDistrict(initialData.district || '');
      setMobileNumber(initialData.mobile_number || '');
      setService(initialData.service || '');
    } else {
      setCompanyName('');
      setAddress('');
      setDistrict('');
      setMobileNumber('');
      setService('');
    }
  }, [initialData, open]);

  if (!open) return null;

  const isEditing = !!initialData;
  const busy = isSubmitting || localSubmitting;

  const validateAll = (): FormErrors => {
    const nextErrors: FormErrors = {};
    if (!companyName.trim()) {
      nextErrors.company_name = 'Company Name is required.';
    }
    if (!address.trim()) {
      nextErrors.address = 'Address is required.';
    }
    if (!district.trim()) {
      nextErrors.district = 'District is required.';
    }
    const mobileError = validateMobileNumber(mobileNumber);
    if (mobileError) {
      nextErrors.mobile_number = mobileError;
    }
    if (!service.trim()) {
      nextErrors.service = 'Service is required.';
    }
    return nextErrors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || submitLockRef.current) return;

    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const duplicateMatch = findDuplicateCommercialLead(
      existingEntries,
      {
        company_name: companyName,
        address,
        mobile_number: mobileNumber,
        service,
      },
      initialData?.id
    );
    if (duplicateMatch) {
      setErrors({ submit: DUPLICATE_COMMERCIAL_LEAD_MESSAGE });
      return;
    }

    submitLockRef.current = true;
    setLocalSubmitting(true);
    try {
      await onSave({
        company_name: companyName.trim(),
        address: address.trim(),
        district: district.trim(),
        mobile_number: mobileNumber.trim(),
        service: service.trim(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save entry. Please try again.';
      setErrors({ submit: message });
    } finally {
      submitLockRef.current = false;
      setLocalSubmitting(false);
    }
  };

  const clearFieldError = (field: keyof FormErrors) => {
    if (errors[field] || errors.submit) {
      setErrors((prev) => ({ ...prev, [field]: undefined, submit: undefined }));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/75"
        onClick={() => {
          if (!busy) onClose();
        }}
      />
      <div className="relative w-full max-w-lg rounded-xl neu-modal p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {isEditing ? 'Edit Commercial Entry' : 'New Commercial Entry'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="h-7 w-7 neu-circle flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          {errors.submit && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-400">
              {errors.submit}
            </div>
          )}

          {/* 1. Company Name */}
          <div className="space-y-1">
            <label
              htmlFor="commercial-company-name"
              className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5"
            >
              <Building2 className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Company Name <span className="text-red-500">*</span>
            </label>
            <input
              id="commercial-company-name"
              type="text"
              required
              value={companyName}
              onChange={(e) => {
                setCompanyName(e.target.value);
                clearFieldError('company_name');
              }}
              placeholder="Enter company name"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
            {errors.company_name && (
              <p className="text-[11px] text-red-400">{errors.company_name}</p>
            )}
          </div>

          {/* 2. Address */}
          <div className="space-y-1">
            <label
              htmlFor="commercial-address"
              className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5"
            >
              <MapPin className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Address <span className="text-red-500">*</span>
            </label>
            <textarea
              id="commercial-address"
              rows={3}
              required
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                clearFieldError('address');
              }}
              placeholder="Enter full company address"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none resize-none"
            />
            {errors.address && (
              <p className="text-[11px] text-red-400">{errors.address}</p>
            )}
          </div>

          {/* 3. District (Tamil Nadu) */}
          <div className="space-y-1">
            <label
              htmlFor="commercial-district"
              className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5"
            >
              <Map className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              District <span className="text-red-500">*</span>
            </label>
            <select
              id="commercial-district"
              required
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                clearFieldError('district');
              }}
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
            >
              <option value="">Select District (Tamil Nadu)</option>
              {PROJECT_LEAD_TAMIL_NADU_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {errors.district && (
              <p className="text-[11px] text-red-400">{errors.district}</p>
            )}
          </div>

          {/* 4. Mobile Number */}
          <div className="space-y-1">
            <label
              htmlFor="commercial-mobile"
              className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5"
            >
              <Phone className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Mobile Number <span className="text-red-500">*</span>
            </label>
            <input
              id="commercial-mobile"
              type="tel"
              inputMode="tel"
              required
              value={mobileNumber}
              onChange={(e) => {
                setMobileNumber(e.target.value);
                clearFieldError('mobile_number');
              }}
              placeholder="e.g. 9876543210 or +91 98765 43210"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
            {errors.mobile_number && (
              <p className="text-[11px] text-red-400">{errors.mobile_number}</p>
            )}
          </div>

          {/* 5. Service */}
          <div className="space-y-1">
            <label
              htmlFor="commercial-service"
              className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5"
            >
              <Briefcase className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Service <span className="text-red-500">*</span>
            </label>
            <input
              id="commercial-service"
              type="text"
              required
              value={service}
              onChange={(e) => {
                setService(e.target.value);
                clearFieldError('service');
              }}
              placeholder="Enter service provided (e.g. Web Development, CCTV, Solar)"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
            {errors.service && (
              <p className="text-[11px] text-red-400">{errors.service}</p>
            )}
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-border-light)]">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : isEditing ? 'Save Changes' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
