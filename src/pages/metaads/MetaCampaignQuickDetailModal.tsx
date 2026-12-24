import { useNavigate } from 'react-router-dom';
import { X, ExternalLink, Image as ImageIcon } from 'lucide-react';
import { findRootTaskFolderByType, type MetaCampaignLeadItem } from '@/services/metaAdsService';
import { useAdmin } from '@/hooks/useAdmin';
import { useAuth } from '@/features/auth/AuthProvider';
import { formatDate } from '@/utils';
import { toast } from 'sonner';

interface MetaCampaignQuickDetailModalProps {
  leadItem: MetaCampaignLeadItem | null;
  onClose: () => void;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

/** Displays associated Meta Ads campaign details directly from TripO Lead or MID Lead Meta views. */
export function MetaCampaignQuickDetailModal({
  leadItem,
  onClose,
}: MetaCampaignQuickDetailModalProps) {
  const navigate = useNavigate();
  const { isAdmin } = useAdmin();
  const { user } = useAuth();
  const canOpenMetaAds =
    isAdmin || user?.email?.trim().toLowerCase() === 'vishal@gmail.com';

  if (!leadItem) return null;

  const handleOpenMetaAdsTask = async () => {
    const metaTask = await findRootTaskFolderByType('metaads');
    if (!metaTask) {
      toast.error('Meta Ads task was not found.');
      return;
    }
    onClose();
    navigate(`/tasks/${metaTask.id}?campaignId=${leadItem.campaignId}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#252525] pb-3">
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#00E5F0]">
              {leadItem.companyType} Meta Ads Campaign
            </span>
            <h2 className="text-sm font-semibold text-white truncate">
              {leadItem.campaignName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="rounded-lg bg-black border border-[#252525] overflow-hidden flex items-center justify-center max-h-48 min-h-[120px]">
          {leadItem.campaignSignedMediaUrl ? (
            leadItem.campaignMediaType === 'video' ? (
              <video
                src={leadItem.campaignSignedMediaUrl}
                controls
                className="max-h-48 w-full object-contain"
              />
            ) : (
              <img
                src={leadItem.campaignSignedMediaUrl}
                alt={leadItem.campaignName}
                className="max-h-48 w-full object-contain"
              />
            )
          ) : (
            <div className="flex flex-col items-center gap-1 text-[#BDBDBD]/60 py-6">
              <ImageIcon className="h-6 w-6" />
              <span className="text-[11px]">No media preview</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-lg bg-black border border-[#252525] p-2.5">
            <span className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Objective</span>
            <p className="mt-0.5 font-medium text-white">{leadItem.campaignObjective}</p>
          </div>
          <div className="rounded-lg bg-black border border-[#252525] p-2.5">
            <span className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Status</span>
            <p className="mt-0.5 font-medium text-[#00E5F0]">{leadItem.campaignStatus}</p>
          </div>
          <div className="rounded-lg bg-black border border-[#252525] p-2.5">
            <span className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Per Day Amount</span>
            <p className="mt-0.5 font-medium text-white">{formatInr(leadItem.campaignPerDayAmount)}</p>
          </div>
          <div className="rounded-lg bg-black border border-[#252525] p-2.5">
            <span className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Spent Amount</span>
            <p className="mt-0.5 font-medium text-[#00E5F0]">{formatInr(leadItem.campaignSpentAmount)}</p>
          </div>
          <div className="rounded-lg bg-black border border-[#252525] p-2.5">
            <span className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Total Reach</span>
            <p className="mt-0.5 font-medium text-white">
              {leadItem.campaignTotalReach.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-lg bg-black border border-[#252525] p-2.5">
            <span className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Total Leads</span>
            <p className="mt-0.5 font-medium text-[#00E676]">{leadItem.campaignTotalLeads}</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#252525] text-[11px] text-[#BDBDBD]">
          <span>Created: {formatDate(leadItem.campaignCreatedAt)}</span>
          <div className="flex items-center gap-2">
            {canOpenMetaAds && (
              <button
                type="button"
                onClick={handleOpenMetaAdsTask}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Campaign</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-black border border-[#252525] px-3 py-1.5 text-xs text-white cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
