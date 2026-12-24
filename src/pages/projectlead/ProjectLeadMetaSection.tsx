import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getProjectLeadMetaCampaignLeads,
  type MetaCampaignLeadItem,
} from '@/services/metaAdsService';
import { EmptyState } from '@/components/EmptyState';
import { MetaCampaignQuickDetailModal } from '@/pages/metaads/MetaCampaignQuickDetailModal';
import { Megaphone, Phone, Eye, Loader2 } from 'lucide-react';
import { formatDate } from '@/utils';

interface ProjectLeadMetaSectionProps {
  taskId: string;
  onCountChange?: (count: number) => void;
}

function formatTelUri(phone: string): string {
  const cleaned = phone.trim().replace(/(?!^\+)[^\d]/g, '');
  return `tel:${cleaned}`;
}

/**
 * Meta Ads section inside Project Lead / MID Lead showing leads generated through
 * MID Technology Meta Ads campaigns with associated campaign details.
 */
export function ProjectLeadMetaSection({
  taskId,
  onCountChange,
}: ProjectLeadMetaSectionProps) {
  const [selectedLeadItem, setSelectedLeadItem] = useState<MetaCampaignLeadItem | null>(null);

  const { data: metaLeads = [], isLoading } = useQuery({
    queryKey: ['projectLeadMetaLeads', taskId],
    queryFn: getProjectLeadMetaCampaignLeads,
  });

  useEffect(() => {
    onCountChange?.(metaLeads.length);
  }, [metaLeads.length, onCountChange]);

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="flex h-44 items-center justify-center rounded-xl bg-[#0D0D0D] border border-[#252525]">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
        </div>
      ) : metaLeads.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No Meta campaign leads yet"
          description="Leads added inside MID Technology Meta Ads campaigns will appear here automatically."
        />
      ) : (
        <>
          {/* Desktop & Tablet Table */}
          <div className="hidden md:block rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                    <th className="py-2.5 px-3 w-12 text-center">S.No</th>
                    <th className="py-2.5 px-3">Company Name</th>
                    <th className="py-2.5 px-3">Mobile Number</th>
                    <th className="py-2.5 px-3">Service</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3">Campaign Name</th>
                    <th className="py-2.5 px-3">Lead Date</th>
                    <th className="py-2.5 px-3 text-center w-28">Campaign</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252525] text-white">
                  {metaLeads.map((lead, idx) => (
                    <tr key={lead.linkId} className="hover:bg-black/60 transition-colors">
                      <td className="py-2.5 px-3 text-center text-[#BDBDBD]">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-white">
                        {lead.companyName}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {lead.mobileNumber ? (
                          <a
                            href={formatTelUri(lead.mobileNumber)}
                            className="inline-flex items-center gap-1 text-[#00E5F0] hover:underline"
                          >
                            <Phone className="h-3 w-3" />
                            <span>{lead.mobileNumber}</span>
                          </a>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD]">
                        {lead.service || '--'}
                      </td>
                      <td className="py-2.5 px-3 text-[#BDBDBD]">
                        {lead.location || '--'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 rounded bg-[#00E5F0]/15 border border-[#00E5F0]/30 px-2 py-0.5 text-[11px] font-medium text-[#00E5F0]">
                          <Megaphone className="h-3 w-3 shrink-0" />
                          <span>{lead.campaignName}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                        {formatDate(lead.leadCreatedAt)}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedLeadItem(lead)}
                          className="inline-flex items-center gap-1 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-2.5 py-1 text-[11px] font-medium text-[#00E5F0] cursor-pointer"
                          title="View Campaign Details"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="block md:hidden space-y-2.5">
            {metaLeads.map((lead) => (
              <div
                key={lead.linkId}
                className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold text-white truncate">
                      {lead.companyName}
                    </h4>
                    <p className="text-[11px] text-[#BDBDBD] mt-0.5">
                      {lead.service || '--'} &middot; {lead.location || '--'}
                    </p>
                  </div>
                  <span className="text-[10px] text-[#BDBDBD] whitespace-nowrap">
                    {formatDate(lead.leadCreatedAt)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#252525]">
                  <div className="flex items-center gap-2 min-w-0">
                    {lead.mobileNumber && (
                      <a
                        href={formatTelUri(lead.mobileNumber)}
                        className="inline-flex items-center gap-1 text-[#00E5F0] hover:underline shrink-0"
                      >
                        <Phone className="h-3 w-3" />
                        <span>{lead.mobileNumber}</span>
                      </a>
                    )}
                    <span className="truncate rounded bg-[#00E5F0]/15 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] text-[#00E5F0]">
                      {lead.campaignName}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedLeadItem(lead)}
                    className="inline-flex items-center gap-1 rounded bg-black border border-[#252525] px-2 py-1 text-[11px] text-[#00E5F0] shrink-0 cursor-pointer"
                  >
                    <Eye className="h-3 w-3" />
                    <span>Details</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <MetaCampaignQuickDetailModal
        leadItem={selectedLeadItem}
        onClose={() => setSelectedLeadItem(null)}
      />
    </div>
  );
}
