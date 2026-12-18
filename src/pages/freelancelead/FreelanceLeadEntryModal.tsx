import { useState, useEffect } from 'react';
import { X, Building2, MapPin, Navigation, ExternalLink, Phone } from 'lucide-react';
import { TAMIL_NADU_DISTRICTS, type FreelanceLeadEntry } from '@/services/freelanceleadService';

interface FreelanceLeadEntryModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: { hotel_name: string; district: string; area: string; location_link?: string; phone_number?: string }) => void;
  initialData?: FreelanceLeadEntry | null;
  isSubmitting?: boolean;
}

export function FreelanceLeadEntryModal({
  open,
  onClose,
  onSave,
  initialData,
  isSubmitting = false,
}: FreelanceLeadEntryModalProps) {
  const [hotelName, setHotelName] = useState('');
  const [district, setDistrict] = useState(TAMIL_NADU_DISTRICTS[0]);
  const [area, setArea] = useState('');
  const [locationLink, setLocationLink] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  useEffect(() => {
    if (initialData) {
      setHotelName(initialData.hotel_name || '');
      setDistrict(initialData.district || TAMIL_NADU_DISTRICTS[0]);
      setArea(initialData.area || '');
      setLocationLink(initialData.location_link || '');
      setPhoneNumber(initialData.phone_number || '');
    } else {
      setHotelName('');
      setDistrict(TAMIL_NADU_DISTRICTS[0]);
      setArea('');
      setLocationLink('');
      setPhoneNumber('');
    }
  }, [initialData, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelName.trim() || !district || !area.trim()) return;

    onSave({
      hotel_name: hotelName.trim(),
      district: district.trim(),
      area: area.trim(),
      location_link: locationLink.trim() || undefined,
      phone_number: phoneNumber.trim() || undefined,
    });
  };

  const isEditing = !!initialData;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-xl neu-modal p-5 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {isEditing ? 'Edit Freelance Lead Entry' : 'Add New Freelance Lead Entry'}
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
          {/* Client / Hotel Name */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Client / Project Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={hotelName}
              onChange={(e) => setHotelName(e.target.value)}
              placeholder="e.g. Acme Corp / Grand Hotel Project"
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
                value={district}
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
                placeholder="e.g. Downtown / West Tech Park"
                className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
              />
            </div>
          </div>

          {/* Phone Number Field */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[var(--color-primary)]" />
              Phone Number
            </label>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="e.g. +91 98765 43210"
              className="w-full rounded-lg neu-input px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
            />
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
              disabled={isSubmitting || !hotelName.trim() || !district.trim() || !area.trim()}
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
