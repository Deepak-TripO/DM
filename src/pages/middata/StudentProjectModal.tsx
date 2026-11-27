import { useState, useEffect } from 'react';
import {
  X,
  User,
  Phone,
  GraduationCap,
  Calendar,
  MapPin,
  Layers,
  FileText,
  IndianRupee,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import type { StudentProjectEntry, StudentProjectInput } from '@/services/studentProjectService';

interface StudentProjectModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: StudentProjectInput) => Promise<void> | void;
  initialData?: StudentProjectEntry | null;
  isSubmitting?: boolean;
}

interface FormErrors {
  student_name?: string;
  mobile_number?: string;
  college_name?: string;
  studying_year?: string;
  location?: string;
  project_domain?: string;
  project_title?: string;
  budget?: string;
  submit?: string;
}

const STUDYING_YEAR_PRESETS = ['1st Year', '2nd Year', '3rd Year', '4th Year', 'Final Year'];

function validateMobileNumber(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return 'Mobile Number is required.';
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
 * Two-step Entry form modal for MID DATA -> Student Project:
 * Step 1: Student Details, Step 2: Project Requirements.
 */
export function StudentProjectModal({
  open,
  onClose,
  onSave,
  initialData,
  isSubmitting = false,
}: StudentProjectModalProps) {
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1: Student Details
  const [studentName, setStudentName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [studyingYear, setStudyingYear] = useState('');
  const [location, setLocation] = useState('');

  // Step 2: Project Requirements
  const [projectDomain, setProjectDomain] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [budget, setBudget] = useState('');

  const [errors, setErrors] = useState<FormErrors>({});

  useEffect(() => {
    setStep(1);
    setErrors({});
    if (initialData) {
      setStudentName(initialData.student_name || '');
      setMobileNumber(initialData.mobile_number || '');
      setCollegeName(initialData.college_name || '');
      setStudyingYear(initialData.studying_year || '');
      setLocation(initialData.location || '');
      setProjectDomain(initialData.project_domain || '');
      setProjectTitle(initialData.project_title || '');
      setBudget(initialData.budget ? String(initialData.budget) : '');
    } else {
      setStudentName('');
      setMobileNumber('');
      setCollegeName('');
      setStudyingYear('');
      setLocation('');
      setProjectDomain('');
      setProjectTitle('');
      setBudget('');
    }
  }, [initialData, open]);

  if (!open) return null;

  const isEditing = !!initialData;

  const clearFieldError = (field: keyof FormErrors) => {
    if (errors[field] || errors.submit) {
      setErrors((prev) => ({ ...prev, [field]: undefined, submit: undefined }));
    }
  };

  const validateStep1 = (): FormErrors => {
    const next: FormErrors = {};
    if (!studentName.trim()) next.student_name = 'Name is required.';
    const mobileErr = validateMobileNumber(mobileNumber);
    if (mobileErr) next.mobile_number = mobileErr;
    if (!collegeName.trim()) next.college_name = 'College Name is required.';
    if (!studyingYear.trim()) next.studying_year = 'Studying Year is required.';
    if (!location.trim()) next.location = 'Location is required.';
    return next;
  };

  const validateStep2 = (): FormErrors => {
    const next: FormErrors = {};
    if (!projectDomain.trim()) next.project_domain = 'Project Domain is required.';
    if (!projectTitle.trim()) next.project_title = 'Project Title is required.';

    const trimmedBudget = budget.trim();
    const numericBudget = Number(trimmedBudget);
    if (!trimmedBudget) {
      next.budget = 'Budget is required.';
    } else if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
      next.budget = 'Please enter a valid numeric budget greater than 0.';
    }
    return next;
  };

  const handleNext = () => {
    const step1Errors = validateStep1();
    if (Object.keys(step1Errors).length > 0) {
      setErrors(step1Errors);
      return;
    }
    setErrors({});
    setStep(2);
  };

  const handleBack = () => {
    setErrors({});
    setStep(1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      handleNext();
      return;
    }

    const step1Errors = validateStep1();
    if (Object.keys(step1Errors).length > 0) {
      setErrors(step1Errors);
      setStep(1);
      return;
    }

    const step2Errors = validateStep2();
    if (Object.keys(step2Errors).length > 0) {
      setErrors(step2Errors);
      return;
    }

    setErrors({});
    try {
      await onSave({
        student_name: studentName.trim(),
        mobile_number: mobileNumber.trim(),
        college_name: collegeName.trim(),
        studying_year: studyingYear.trim(),
        location: location.trim(),
        project_domain: projectDomain.trim(),
        project_title: projectTitle.trim(),
        budget: Number(budget.trim()),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save student project entry.';
      setErrors({ submit: message });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl neu-modal p-6 md:p-8 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-4">
          <div>
            <h2 className="text-base md:text-lg font-black text-[var(--color-text-primary)]">
              {isEditing ? 'Edit Student Project Entry' : 'Student Project Entry'}
            </h2>
            <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">
              {step === 1
                ? 'Step 1 of 2: Student Details'
                : 'Step 2 of 2: Project Requirements'}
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

        {/* Two-Step Progress Indicator */}
        <div className="grid grid-cols-2 gap-2.5">
          <div
            className={`rounded-xl px-3 py-2 text-xs font-extrabold border transition-all ${
              step === 1
                ? 'neu-pressed border-sky-500/40 bg-sky-500/10 text-sky-600'
                : 'neu-card border-emerald-500/30 text-emerald-600'
            }`}
          >
            1. Student Details
          </div>
          <div
            className={`rounded-xl px-3 py-2 text-xs font-extrabold border transition-all ${
              step === 2
                ? 'neu-pressed border-purple-500/40 bg-purple-500/10 text-purple-600'
                : 'neu-card border-transparent text-[var(--color-text-tertiary)]'
            }`}
          >
            2. Project Requirements
          </div>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-5">
          {errors.submit && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-bold text-red-500">
              {errors.submit}
            </div>
          )}

          {/* STEP 1: STUDENT DETAILS */}
          {step === 1 && (
            <div className="space-y-4 rounded-2xl neu-card p-4 md:p-5">
              <h3 className="text-xs font-black uppercase tracking-wider text-sky-500 border-b border-[var(--color-border-light)]/30 pb-2">
                Student Details
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Name */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-name"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <User className="h-3.5 w-3.5 text-blue-500" />
                    Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-name"
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => {
                      setStudentName(e.target.value);
                      clearFieldError('student_name');
                    }}
                    placeholder="Enter student name"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                  {errors.student_name && (
                    <p className="text-[11px] font-bold text-red-500">{errors.student_name}</p>
                  )}
                </div>

                {/* Mobile Number */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-mobile"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <Phone className="h-3.5 w-3.5 text-emerald-500" />
                    Mobile Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-mobile"
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => {
                      setMobileNumber(e.target.value);
                      clearFieldError('mobile_number');
                    }}
                    placeholder="e.g. 9876543210"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                  {errors.mobile_number && (
                    <p className="text-[11px] font-bold text-red-500">{errors.mobile_number}</p>
                  )}
                </div>

                {/* College Name */}
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="sp-college"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <GraduationCap className="h-3.5 w-3.5 text-indigo-500" />
                    College Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-college"
                    type="text"
                    required
                    value={collegeName}
                    onChange={(e) => {
                      setCollegeName(e.target.value);
                      clearFieldError('college_name');
                    }}
                    placeholder="Enter college name"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                  {errors.college_name && (
                    <p className="text-[11px] font-bold text-red-500">{errors.college_name}</p>
                  )}
                </div>

                {/* Studying Year */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-year"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <Calendar className="h-3.5 w-3.5 text-purple-500" />
                    Studying Year <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-year"
                    type="text"
                    list="sp-studying-year-options"
                    required
                    value={studyingYear}
                    onChange={(e) => {
                      setStudyingYear(e.target.value);
                      clearFieldError('studying_year');
                    }}
                    placeholder="Select or enter studying year"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                  />
                  <datalist id="sp-studying-year-options">
                    {STUDYING_YEAR_PRESETS.map((yr) => (
                      <option key={yr} value={yr} />
                    ))}
                  </datalist>
                  {errors.studying_year && (
                    <p className="text-[11px] font-bold text-red-500">{errors.studying_year}</p>
                  )}
                </div>

                {/* Location */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-location"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <MapPin className="h-3.5 w-3.5 text-amber-500" />
                    Location <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-location"
                    type="text"
                    required
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      clearFieldError('location');
                    }}
                    placeholder="Enter city / location"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                  {errors.location && (
                    <p className="text-[11px] font-bold text-red-500">{errors.location}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: PROJECT REQUIREMENTS */}
          {step === 2 && (
            <div className="space-y-4 rounded-2xl neu-card p-4 md:p-5">
              <h3 className="text-xs font-black uppercase tracking-wider text-purple-500 border-b border-[var(--color-border-light)]/30 pb-2">
                Project Requirements
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Project Domain */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-domain"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <Layers className="h-3.5 w-3.5 text-sky-500" />
                    Project Domain <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-domain"
                    type="text"
                    required
                    value={projectDomain}
                    onChange={(e) => {
                      setProjectDomain(e.target.value);
                      clearFieldError('project_domain');
                    }}
                    placeholder="e.g. AI / ML, Web App, IoT"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                  {errors.project_domain && (
                    <p className="text-[11px] font-bold text-red-500">{errors.project_domain}</p>
                  )}
                </div>

                {/* Budget */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-budget"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <IndianRupee className="h-3.5 w-3.5 text-emerald-500" />
                    Budget <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-budget"
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={budget}
                    onChange={(e) => {
                      setBudget(e.target.value);
                      clearFieldError('budget');
                    }}
                    placeholder="e.g. 15000"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                  {errors.budget && (
                    <p className="text-[11px] font-bold text-red-500">{errors.budget}</p>
                  )}
                </div>

                {/* Project Title */}
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="sp-title"
                    className="text-xs font-extrabold text-[var(--color-text-primary)] uppercase tracking-wider flex items-center gap-2"
                  >
                    <FileText className="h-3.5 w-3.5 text-blue-500" />
                    Project Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sp-title"
                    type="text"
                    required
                    value={projectTitle}
                    onChange={(e) => {
                      setProjectTitle(e.target.value);
                      clearFieldError('project_title');
                    }}
                    placeholder="Enter project title"
                    className="w-full rounded-xl neu-pressed px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                  {errors.project_title && (
                    <p className="text-[11px] font-bold text-red-500">{errors.project_title}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Step Navigation & Submit Actions */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--color-border-light)]/40">
            {step === 1 ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl neu-btn text-xs font-extrabold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="neu-btn-primary px-6 py-2.5 rounded-xl text-xs font-extrabold text-white shadow-md hover:scale-[1.02] cursor-pointer flex items-center gap-1.5"
                >
                  <span>Next</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl neu-btn text-xs font-extrabold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer flex items-center gap-1.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="neu-btn-primary px-6 py-2.5 rounded-xl text-xs font-extrabold text-white shadow-md hover:scale-[1.02] cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : 'Save Entry'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
