import { useState, useEffect } from 'react';
import { X, AlertCircle } from 'lucide-react';
import {
  INDIAN_STATES,
  INDIAN_STATES_DISTRICTS_MAP,
  TRIPO_LEAD_PROFESSIONAL_OPTIONS,
} from '@/services/tripoleadService';
import {
  validateLeadMobileNumber,
  type MetaAdsCompanyType,
} from '@/services/metaAdsService';

export interface TripOLeadCampaignFormValues {
  company_name: string;
  mobile_number: string;
  service: string;
  state: string;
  district: string;
  area: string;
}

export interface MidTechLeadCampaignFormValues {
  company_name: string;
  mobile_number: string;
  service: string;
  location: string;
}

interface MetaAdsLeadModalProps {
  open: boolean;
  companyType: MetaAdsCompanyType;
  campaignName: string;
  onClose: () => void;
  onSaveTripOLead: (values: TripOLeadCampaignFormValues) => Promise<void>;
  onSaveMidLead: (values: MidTechLeadCampaignFormValues) => Promise<void>;
}

export function MetaAdsLeadModal({
  open,
  companyType,
  campaignName,
  onClose,
  onSaveTripOLead,
  onSaveMidLead,
}: MetaAdsLeadModalProps) {
  const [companyName, setCompanyName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [service, setService] = useState('');
  const [state, setState] = useState('Tamil Nadu');
  const [district, setDistrict] = useState('');
  const [area, setArea] = useState('');
  const [location, setLocation] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setErrorMsg(null);
    setSubmitting(false);
    setCompanyName('');
    setMobileNumber('');
    setService('');
    setState('Tamil Nadu');
    setDistrict('');
    setArea('');
    setLocation('');
  }, [open, companyType]);

  if (!open) return null;

  const availableDistricts = state ? INDIAN_STATES_DISTRICTS_MAP[state] || [] : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!companyName.trim()) {
      setErrorMsg('Company Name is required.');
      return;
    }

    const mobileErr = validateLeadMobileNumber(mobileNumber);
    if (mobileErr) {
      setErrorMsg(mobileErr);
      return;
    }

    if (!service.trim()) {
      setErrorMsg('Service is required.');
      return;
    }

    if (companyType === 'TripO') {
      if (!state.trim()) {
        setErrorMsg('State is required.');
        return;
      }
      if (!district.trim()) {
        setErrorMsg('District is required.');
        return;
      }
      if (!area.trim()) {
        setErrorMsg('Area is required.');
        return;
      }

      setSubmitting(true);
      try {
        await onSaveTripOLead({
          company_name: companyName.trim(),
          mobile_number: mobileNumber.trim(),
          service: service.trim(),
          state: state.trim(),
          district: district.trim(),
          area: area.trim(),
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save TripO lead.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!location.trim()) {
      setErrorMsg('Location is required.');
      return;
    }

    setSubmitting(true);
    try {
      await onSaveMidLead({
        company_name: companyName.trim(),
        mobile_number: mobileNumber.trim(),
        service: service.trim(),
        location: location.trim(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save MID Technology lead.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-black/80"
        onClick={() => !submitting && onClose()}
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#252525] pb-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Add {companyType} Lead Entry
            </h2>
            <p className="text-[11px] text-[#BDBDBD] truncate">
              Campaign: {campaignName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {/* 1. Company Name */}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Company Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. ABC Travels"
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
            />
          </div>

          {/* 2. Mobile Number */}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Mobile Number <span className="text-red-400">*</span>
            </label>
            <input
              type="tel"
              required
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="e.g. +91 98765 43210"
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
            />
          </div>

          {/* 3. Service */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Service <span className="text-red-400">*</span>
            </label>
            {companyType === 'TripO' && (
              <div className="flex flex-wrap gap-1.5">
                {TRIPO_LEAD_PROFESSIONAL_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setService(opt)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                      service === opt
                        ? 'bg-[#00E5F0]/15 border-[#00E5F0] text-[#00E5F0]'
                        : 'bg-black border-[#252525] text-[#BDBDBD] hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
            <input
              type="text"
              required
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder={
                companyType === 'TripO'
                  ? 'Select above or type service (e.g. Stay Provider, Packager)'
                  : 'e.g. Web Development, Digital Marketing'
              }
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
            />
          </div>

          {companyType === 'TripO' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 4. State */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                    State <span className="text-red-400">*</span>
                  </label>
                  <select
                    required
                    value={state}
                    onChange={(e) => {
                      setState(e.target.value);
                      setDistrict('');
                    }}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
                  >
                    <option value="">Select State</option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 5. District */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                    District <span className="text-red-400">*</span>
                  </label>
                  <select
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    disabled={!state}
                    className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer disabled:opacity-50"
                  >
                    <option value="">Select District</option>
                    {availableDistricts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 6. Area */}
              <div className="space-y-1">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                  Area <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. RS Puram"
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
                />
              </div>
            </>
          ) : (
            /* 4. Location (MID Technology) */
            <div className="space-y-1">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Location <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Coimbatore"
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none"
              />
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
            <button
              type="button"
              onClick={() => !submitting && onClose()}
              disabled={submitting}
              className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Lead Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
