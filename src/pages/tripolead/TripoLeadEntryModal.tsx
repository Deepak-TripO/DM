import { useState, useEffect } from 'react';
import { X, Building2, MapPin, Navigation, ExternalLink, UserCheck, Phone, AlertCircle } from 'lucide-react';
import {
  TAMIL_NADU_DISTRICTS,
  INDIAN_STATES,
  INDIAN_STATES_DISTRICTS_MAP,
  TRIPO_LEAD_PROFESSIONAL_OPTIONS,
  type TripoLeadEntry,
} from '@/services/tripoleadService';

interface TripoLeadEntryModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: {
    hotel_name: string;
    district?: string;
    area?: string;
    location_link?: string;
    professional?: string;
    mobile_number?: string;
    state?: string;
  }) => Promise<any> | void;
  initialData?: TripoLeadEntry | null;
  isSubmitting?: boolean;
}

export function TripoLeadEntryModal({
  open,
  onClose,
  onSave,
  initialData,
  isSubmitting = false,
}: TripoLeadEntryModalProps) {
  const [hotelName, setHotelName] = useState('');
  const [district, setDistrict] = useState('');
  const [area, setArea] = useState('');
  const [locationLink, setLocationLink] = useState('');
  const [professional, setProfessional] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [state, setState] = useState('Tamil Nadu');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    if (initialData) {
      setHotelName(initialData.hotel_name || '');
      setProfessional(initialData.professional || '');
      setMobileNumber(initialData.mobile_number || '');
      const savedState = initialData.state || 'Tamil Nadu';
      setState(savedState);
      setDistrict(initialData.district || '');
      setArea(initialData.area || '');
      setLocationLink(initialData.location_link || '');
    } else {
      setHotelName('');
      setProfessional('');
      setMobileNumber('');
      setState('Tamil Nadu');
      setDistrict('');
      setArea('');
      setLocationLink('');
    }
  }, [initialData, open]);

  if (!open) return null;

  const isPackager = professional === 'Packager';

  const handleStateChange = (newState: string) => {
    setErrorMsg(null);
    setState(newState);
    setDistrict('');
  };

  const availableDistricts = state ? INDIAN_STATES_DISTRICTS_MAP[state] || [] : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const payload = isPackager
      ? {
          hotel_name: hotelName.trim(),
          mobile_number: mobileNumber.trim() || undefined,
          state: state.trim() || undefined,
          district: district.trim() || undefined,
          area: area.trim(),
          location_link: locationLink.trim() || undefined,
          professional: professional || undefined,
        }
      : {
          hotel_name: hotelName.trim(),
          district: district.trim(),
          area: area.trim(),
          location_link: locationLink.trim() || undefined,
          professional: professional || undefined,
          mobile_number: mobileNumber.trim() || undefined,
          state: state.trim() || undefined,
        };

    if (isPackager) {
      if (!hotelName.trim()) return;
    } else {
      if (!hotelName.trim() || !district || !area.trim()) return;
    }

    try {
      await onSave(payload);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Duplicate TripO Lead entry. This lead already exists.');
    }
  };

  const isEditing = !!initialData;
  const isFormInvalid = isPackager
    ? !hotelName.trim()
    : !hotelName.trim() || !district.trim() || !area.trim();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-lg md:max-w-xl rounded-xl neu-modal p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {isEditing ? 'Edit TripO Lead Entry' : 'Add New TripO Lead Entry'}
          </h2>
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
          {/* Professional Selection */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Professional
            </label>

            {/* Desktop View: Single Horizontal Row of 4 Options */}
            <div className="hidden md:grid md:grid-cols-4 gap-2">
              {TRIPO_LEAD_PROFESSIONAL_OPTIONS.map((opt) => {
                const isSelected = professional === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setProfessional(isSelected ? '' : opt)}
                    className={`px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-center whitespace-nowrap overflow-hidden text-ellipsis border ${
                      isSelected
                        ? 'bg-[var(--color-primary)]/12 text-[var(--color-primary)] border-[var(--color-primary)] font-semibold'
                        : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {/* Mobile View: Original Select Dropdown */}
            <select
              value={professional}
              onChange={(e) => setProfessional(e.target.value)}
              className="md:hidden w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
            >
              <option value="">
                Select Professional
              </option>
              {TRIPO_LEAD_PROFESSIONAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* Conditional Packager Fields */}
          {isPackager ? (
            <>
              {/* 1. Company Name (Full width) */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  Company Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  placeholder="e.g. ABC Travels"
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                />
              </div>

              {/* Row 1: Mobile Number + State */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Mobile Number */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    Mobile Number <span className="text-[var(--color-text-tertiary)] normal-case">(Optional)</span>
                  </label>
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                  />
                </div>

                {/* State */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    State <span className="text-[var(--color-text-tertiary)] normal-case">(Optional)</span>
                  </label>
                  <select
                    value={state}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
                  >
                    <option value="">
                      Select State
                    </option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: District + Area */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* District */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    District <span className="text-[var(--color-text-tertiary)] normal-case">(Optional)</span>
                  </label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
                  >
                    <option value="">
                      Select District
                    </option>
                    {availableDistricts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Area (Optional) */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                    <Navigation className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    Area
                  </label>
                  <input
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="e.g. Downtown / Beachside"
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Website Link (Full width) */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  Website Link
                </label>
                <input
                  type="url"
                  value={locationLink}
                  onChange={(e) => setLocationLink(e.target.value)}
                  placeholder="e.g. https://www.abctravels.com"
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              {/* Name Field */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  placeholder="e.g. Grand Palace Hotel / Contact Person"
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                />
              </div>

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

              {/* District & Area */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    District (Tamil Nadu) <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={district || TAMIL_NADU_DISTRICTS[0]}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
                  >
                    {TAMIL_NADU_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                    <Navigation className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                    Area <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="e.g. Downtown / Beachside"
                    className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Location Link */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  Location Link (Google Maps / URL)
                </label>
                <input
                  type="url"
                  value={locationLink}
                  onChange={(e) => setLocationLink(e.target.value)}
                  placeholder="e.g. https://maps.google.com/?q=..."
                  className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                />
              </div>
            </>
          )}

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
              disabled={isSubmitting || isFormInvalid}
              className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
