import { useState, useEffect } from 'react';
import { X, User, Phone, GraduationCap, Calendar } from 'lucide-react';
import {
  PROJECT_LEAD_YEAR_OPTIONS,
  type ProjectLeadEntry,
  type ProjectLeadYear,
} from '@/services/projectLeadService';

export interface ProjectLeadFormValues {
  name: string;
  mobile_number: string;
  college_name: string;
  year: ProjectLeadYear;
}

interface ProjectLeadEntryModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: ProjectLeadFormValues) => Promise<void> | void;
  initialData?: ProjectLeadEntry | null;
  isSubmitting?: boolean;
}

interface FormErrors {
  name?: string;
  mobile_number?: string;
  college_name?: string;
  year?: string;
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

function isValidYearOption(value: string): value is ProjectLeadYear {
  return value === '3rd Year' || value === '4th Year';
}

/**
 * Modal form for creating or editing a Project Lead entry with Name, Mobile Number, College Name, and Year (3rd Year / 4th Year).
 */
export function ProjectLeadEntryModal({
  open,
  onClose,
  onSave,
  initialData,
  isSubmitting = false,
}: ProjectLeadEntryModalProps) {
  const [name, setName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [year, setYear] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});

  useEffect(() => {
    setErrors({});
    if (initialData) {
      setName(initialData.name || '');
      setMobileNumber(initialData.mobile_number || '');
      setCollegeName(initialData.college_name || initialData.company_name || '');
      const initialYear = (initialData.year || '').trim();
      setYear(isValidYearOption(initialYear) ? initialYear : '');
    } else {
      setName('');
      setMobileNumber('');
      setCollegeName('');
      setYear('');
    }
  }, [initialData, open]);

  if (!open) return null;

  const isEditing = !!initialData;

  const validateAll = (): FormErrors => {
    const nextErrors: FormErrors = {};
    if (!name.trim()) {
      nextErrors.name = 'Name is required.';
    }
    const mobileError = validateMobileNumber(mobileNumber);
    if (mobileError) {
      nextErrors.mobile_number = mobileError;
    }
    if (!collegeName.trim()) {
      nextErrors.college_name = 'College Name is required.';
    }
    if (!isValidYearOption(year)) {
      nextErrors.year = 'Please select Year (3rd Year or 4th Year).';
    }
    return nextErrors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0 || !isValidYearOption(year)) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    try {
      await onSave({
        name: name.trim(),
        mobile_number: mobileNumber.trim(),
        college_name: collegeName.trim(),
        year,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save Project Lead entry.';
      setErrors({ submit: message });
    }
  };

  const clearFieldError = (field: keyof FormErrors) => {
    if (errors[field] || errors.submit) {
      setErrors((prev) => ({ ...prev, [field]: undefined, submit: undefined }));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl neu-modal p-6 md:p-8 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-4">
          <div>
            <h2 className="text-base md:text-lg font-black text-[var(--color-text-primary)]">
              {isEditing ? 'Edit Project Lead Entry' : 'Entry'}
            </h2>
            <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">
              All fields are mandatory
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 neu-circle flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {errors.submit && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-bold text-red-500">
              {errors.submit}
            </div>
          )}

          {/* 1. Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="project-lead-name"
              className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
            >
              <User className="h-3.5 w-3.5 text-blue-500" />
              Name <span className="text-red-500">*</span>
            </label>
            <input
              id="project-lead-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearFieldError('name');
              }}
              placeholder="Enter student or lead name"
              className="w-full rounded-xl neu-pressed px-4 py-3 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            {errors.name && (
              <p className="text-[11px] font-bold text-red-500">{errors.name}</p>
            )}
          </div>

          {/* 2. Mobile Number */}
          <div className="space-y-1.5">
            <label
              htmlFor="project-lead-mobile"
              className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
            >
              <Phone className="h-3.5 w-3.5 text-emerald-500" />
              Mobile Number <span className="text-red-500">*</span>
            </label>
            <input
              id="project-lead-mobile"
              type="tel"
              required
              value={mobileNumber}
              onChange={(e) => {
                setMobileNumber(e.target.value);
                clearFieldError('mobile_number');
              }}
              placeholder="e.g. 9876543210 or +91 98765 43210"
              className="w-full rounded-xl neu-pressed px-4 py-3 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            {errors.mobile_number && (
              <p className="text-[11px] font-bold text-red-500">{errors.mobile_number}</p>
            )}
          </div>

          {/* 3. College Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="project-lead-college"
              className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
            >
              <GraduationCap className="h-3.5 w-3.5 text-indigo-500" />
              College Name <span className="text-red-500">*</span>
            </label>
            <input
              id="project-lead-college"
              type="text"
              required
              value={collegeName}
              onChange={(e) => {
                setCollegeName(e.target.value);
                clearFieldError('college_name');
              }}
              placeholder="Enter college name"
              className="w-full rounded-xl neu-pressed px-4 py-3 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            {errors.college_name && (
              <p className="text-[11px] font-bold text-red-500">{errors.college_name}</p>
            )}
          </div>

          {/* 4. Year Toggle Selection (3rd Year / 4th Year only) */}
          <div className="space-y-1.5">
            <span className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-purple-500" />
              Year <span className="text-red-500">*</span>
            </span>
            <div className="grid grid-cols-2 gap-3" role="group" aria-label="Year">
              {PROJECT_LEAD_YEAR_OPTIONS.map((opt) => {
                const isSelected = year === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setYear(opt);
                      clearFieldError('year');
                    }}
                    className={`py-3 px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer border text-center ${
                      isSelected
                        ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                        : 'neu-btn text-[var(--color-text-secondary)] border-transparent hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {errors.year && (
              <p className="text-[11px] font-bold text-red-500">{errors.year}</p>
            )}
          </div>

          {/* Form Actions */}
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
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
