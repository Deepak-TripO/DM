import { useState, useEffect, useRef } from 'react';
import { X, Upload, Image as ImageIcon, Video, Trash2, AlertCircle } from 'lucide-react';
import {
  META_ADS_COMPANIES,
  META_CAMPAIGN_OBJECTIVES,
  META_CAMPAIGN_STATUSES,
  validateCampaignMediaFile,
  type MetaAdsCompanyType,
  type MetaCampaignObjective,
  type MetaCampaignStatus,
  type MetaCampaignWithStats,
} from '@/services/metaAdsService';

export interface MetaAdsCampaignFormValues {
  company_type: MetaAdsCompanyType;
  campaign_name: string;
  campaign_objective: MetaCampaignObjective;
  per_day_amount: number;
  campaign_status: MetaCampaignStatus;
  mediaFile: File | null;
  clearMedia: boolean;
}

interface MetaAdsCampaignModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (values: MetaAdsCampaignFormValues) => Promise<void>;
  initialData?: MetaCampaignWithStats | null;
  isSubmitting?: boolean;
}

export function MetaAdsCampaignModal({
  open,
  onClose,
  onSave,
  initialData,
  isSubmitting = false,
}: MetaAdsCampaignModalProps) {
  const [companyType, setCompanyType] = useState<MetaAdsCompanyType>('TripO');
  const [campaignName, setCampaignName] = useState('');
  const [objective, setObjective] = useState<MetaCampaignObjective>('Leads');
  const [perDayAmount, setPerDayAmount] = useState('');
  const [campaignStatus, setCampaignStatus] = useState<MetaCampaignStatus>('Active');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMediaType, setPreviewMediaType] = useState<'image' | 'video' | null>(null);
  const [clearExistingMedia, setClearExistingMedia] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setErrorMsg(null);
    setLocalSubmitting(false);
    setSelectedFile(null);
    setClearExistingMedia(false);

    if (initialData) {
      setCompanyType(initialData.company_type);
      setCampaignName(initialData.campaign_name);
      setObjective(initialData.campaign_objective);
      setPerDayAmount(String(initialData.per_day_amount ?? ''));
      setCampaignStatus(initialData.campaign_status || 'Active');
      setPreviewUrl(initialData.signedMediaUrl || null);
      setPreviewMediaType(initialData.media_type || null);
    } else {
      setCompanyType('TripO');
      setCampaignName('');
      setObjective('Leads');
      setPerDayAmount('');
      setCampaignStatus('Active');
      setPreviewUrl(null);
      setPreviewMediaType(null);
    }

    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [initialData, open]);

  if (!open) return null;

  const busy = isSubmitting || localSubmitting;
  const isEditing = Boolean(initialData);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    try {
      const detectedType = validateCampaignMediaFile(file);
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextUrl;
      setSelectedFile(file);
      setPreviewUrl(nextUrl);
      setPreviewMediaType(detectedType);
      setClearExistingMedia(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid media file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearMedia = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setPreviewMediaType(null);
    setClearExistingMedia(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);

    if (!campaignName.trim()) {
      setErrorMsg('Campaign Name is required.');
      return;
    }

    const parsedPerDay = parseFloat(perDayAmount);
    if (perDayAmount.trim() === '' || Number.isNaN(parsedPerDay) || parsedPerDay < 0) {
      setErrorMsg('Please enter a valid non-negative Per Day Amount in ₹.');
      return;
    }

    setLocalSubmitting(true);
    try {
      await onSave({
        company_type: companyType,
        campaign_name: campaignName.trim(),
        campaign_objective: objective,
        per_day_amount: Number(parsedPerDay.toFixed(2)),
        campaign_status: campaignStatus,
        mediaFile: selectedFile,
        clearMedia: clearExistingMedia,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save campaign.');
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-black/80"
        onClick={() => {
          if (!busy) onClose();
        }}
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#252525] pb-3">
          <h2 className="text-sm font-semibold text-white">
            {isEditing ? 'Edit Meta Ads Campaign' : 'Add Meta Ads Campaign'}
          </h2>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* 1. Choose Company */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Choose Company <span className="text-red-400">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {META_ADS_COMPANIES.map((company) => {
                const active = companyType === company;
                return (
                  <button
                    key={company}
                    type="button"
                    disabled={isEditing}
                    onClick={() => setCompanyType(company)}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#00E5F0] text-black border-[#00E5F0]'
                        : 'bg-black text-[#BDBDBD] border-[#252525] hover:border-[#00E5F0]/50 hover:text-white'
                    } ${isEditing ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    {company}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Campaign Name */}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Campaign Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              required
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="e.g. Summer Resort Leads"
              className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD]/60 focus:border-[#00E5F0] focus:outline-none"
            />
          </div>

          {/* 3. Campaign Objective + 4. Per Day Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Campaign Objective <span className="text-red-400">*</span>
              </label>
              <select
                value={objective}
                onChange={(e) => setObjective(e.target.value as MetaCampaignObjective)}
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
              >
                {META_CAMPAIGN_OBJECTIVES.map((obj) => (
                  <option key={obj} value={obj}>
                    {obj}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Per Day Amount (₹) <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={perDayAmount}
                onChange={(e) => setPerDayAmount(e.target.value)}
                placeholder="e.g. 500"
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD]/60 focus:border-[#00E5F0] focus:outline-none"
              />
            </div>
          </div>

          {isEditing && (
            <div className="space-y-1">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
                Campaign Status
              </label>
              <select
                value={campaignStatus}
                onChange={(e) => setCampaignStatus(e.target.value as MetaCampaignStatus)}
                className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white focus:border-[#00E5F0] focus:outline-none cursor-pointer"
              >
                {META_CAMPAIGN_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 5. Campaign Image or Video */}
          <div className="space-y-2">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD]">
              Campaign Image or Video
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              onChange={handleFileChange}
              className="hidden"
            />

            {previewUrl ? (
              <div className="rounded-lg bg-black border border-[#252525] p-2.5 space-y-2">
                <div className="overflow-hidden rounded-lg bg-[#0D0D0D] border border-[#252525] flex items-center justify-center max-h-52">
                  {previewMediaType === 'video' ? (
                    <video
                      src={previewUrl}
                      controls
                      className="max-h-52 w-full object-contain"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Campaign preview"
                      className="max-h-52 w-full object-contain"
                    />
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 text-[#BDBDBD] truncate">
                    {previewMediaType === 'video' ? (
                      <Video className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                    )}
                    <span className="truncate">
                      {selectedFile?.name || initialData?.media_name || 'Campaign media'}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded px-2 py-1 bg-[#0D0D0D] border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleClearMedia}
                      className="rounded p-1 bg-[#0D0D0D] border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                      aria-label="Remove media"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-lg bg-black border border-dashed border-[#252525] hover:border-[#00E5F0] px-4 py-5 text-center transition-colors cursor-pointer"
              >
                <Upload className="mx-auto h-5 w-5 text-[#00E5F0] mb-1.5" />
                <p className="text-xs font-medium text-white">
                  Upload Campaign Image or Video
                </p>
                <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                  JPG, PNG, WEBP, GIF (max 10 MB) or MP4, WEBM, MOV (max 50 MB)
                </p>
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252525]">
            <button
              type="button"
              onClick={() => !busy && onClose()}
              disabled={busy}
              className="rounded-lg bg-black border border-[#252525] px-4 py-2 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
