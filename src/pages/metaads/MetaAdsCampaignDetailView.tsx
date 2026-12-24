import { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Pencil,
  Trash2,
  Phone,
  Image as ImageIcon,
  TrendingUp,
  Users,
  IndianRupee,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MetaAdsPerformanceModal } from './MetaAdsPerformanceModal';
import {
  MetaAdsLeadModal,
  type TripOLeadCampaignFormValues,
  type MidTechLeadCampaignFormValues,
} from './MetaAdsLeadModal';
import type {
  MetaCampaignWithStats,
  MetaCampaignPerformanceRecord,
  MetaCampaignLeadItem,
} from '@/services/metaAdsService';
import { formatDate } from '@/utils';

interface MetaAdsCampaignDetailViewProps {
  campaign: MetaCampaignWithStats;
  performances: MetaCampaignPerformanceRecord[];
  leads: MetaCampaignLeadItem[];
  onBack: () => void;
  onEditCampaign: () => void;
  onDeleteCampaign: () => void;
  onToggleActive?: (nextActive: boolean) => void;
  togglingActive?: boolean;
  onAddPerformance: (values: {
    performance_date: string;
    amount_spent: number;
    reach: number;
    notes: string;
  }) => Promise<void>;
  onUpdatePerformance: (
    performanceId: string,
    values: {
      performance_date: string;
      amount_spent: number;
      reach: number;
      notes: string;
    }
  ) => Promise<void>;
  onDeletePerformance: (performanceId: string) => Promise<void>;
  onSaveTripOLead: (values: TripOLeadCampaignFormValues) => Promise<void>;
  onSaveMidLead: (values: MidTechLeadCampaignFormValues) => Promise<void>;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function formatTelUri(phone: string): string {
  const cleaned = phone.trim().replace(/(?!^\+)[^\d]/g, '');
  return `tel:${cleaned}`;
}

const STATUS_CLASSES: Record<string, string> = {
  Active: 'bg-[#00E676]/15 text-[#00E676] border-[#00E676]/30',
  Draft: 'bg-[#141414] text-[#BDBDBD] border-[#252525]',
  Paused: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  Completed: 'bg-[#00E5F0]/15 text-[#00E5F0] border-[#00E5F0]/30',
};

export function MetaAdsCampaignDetailView({
  campaign,
  performances,
  leads,
  onBack,
  onEditCampaign,
  onDeleteCampaign,
  onToggleActive,
  togglingActive = false,
  onAddPerformance,
  onUpdatePerformance,
  onDeletePerformance,
  onSaveTripOLead,
  onSaveMidLead,
}: MetaAdsCampaignDetailViewProps) {
  const [perfModalOpen, setPerfModalOpen] = useState(false);
  const [editingPerf, setEditingPerf] = useState<MetaCampaignPerformanceRecord | null>(null);
  const [deletingPerf, setDeletingPerf] = useState<MetaCampaignPerformanceRecord | null>(null);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [deletingPerfBusy, setDeletingPerfBusy] = useState(false);

  const handleSavePerf = async (values: {
    performance_date: string;
    amount_spent: number;
    reach: number;
    notes: string;
  }) => {
    if (editingPerf) {
      await onUpdatePerformance(editingPerf.id, values);
    } else {
      await onAddPerformance(values);
    }
    setPerfModalOpen(false);
    setEditingPerf(null);
  };

  const handleConfirmDeletePerf = async () => {
    if (!deletingPerf || deletingPerfBusy) return;
    setDeletingPerfBusy(true);
    try {
      await onDeletePerformance(deletingPerf.id);
      setDeletingPerf(null);
    } finally {
      setDeletingPerfBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Detail Navigation & Campaign Header */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#00E5F0]" />
              <span>Back</span>
            </button>
            <span className="rounded-md bg-[#00E5F0]/15 border border-[#00E5F0]/30 px-2 py-0.5 text-[11px] font-semibold text-[#00E5F0]">
              {campaign.company_type}
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                STATUS_CLASSES[campaign.campaign_status] || STATUS_CLASSES.Draft
              }`}
            >
              {campaign.campaign_status}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onToggleActive && (
              <button
                type="button"
                disabled={togglingActive}
                onClick={() => onToggleActive(!(campaign.is_active !== false))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  campaign.is_active !== false
                    ? 'bg-[#00E676]/15 border-[#00E676]/40 text-[#00E676]'
                    : 'bg-black border-[#252525] text-[#BDBDBD]'
                }`}
                role="switch"
                aria-checked={campaign.is_active !== false}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    campaign.is_active !== false ? 'bg-[#00E676]' : 'bg-[#737373]'
                  }`}
                />
                <span>{campaign.is_active !== false ? 'Active' : 'Inactive'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onEditCampaign}
              className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-[#00E5F0]" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={onDeleteCampaign}
              className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#252525] hover:border-red-500/50 px-3 py-1.5 text-xs font-medium text-red-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-[#252525]">
          {/* Media Preview */}
          <div className="rounded-lg bg-black border border-[#252525] overflow-hidden flex items-center justify-center min-h-[160px] max-h-[240px]">
            {campaign.signedMediaUrl ? (
              campaign.media_type === 'video' ? (
                <video
                  src={campaign.signedMediaUrl}
                  controls
                  className="w-full h-full max-h-[240px] object-contain"
                />
              ) : (
                <img
                  src={campaign.signedMediaUrl}
                  alt={campaign.campaign_name}
                  className="w-full h-full max-h-[240px] object-contain"
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-[#BDBDBD]/60 py-8">
                <ImageIcon className="h-7 w-7" />
                <span className="text-[11px]">No media uploaded</span>
              </div>
            )}
          </div>

          {/* Info + Live Totals */}
          <div className="lg:col-span-2 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">
                {campaign.campaign_name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#BDBDBD]">
                <span>
                  Objective:{' '}
                  <strong className="text-white">{campaign.campaign_objective}</strong>
                </span>
                <span>
                  Per Day Amount:{' '}
                  <strong className="text-[#00E5F0]">
                    {formatInr(campaign.per_day_amount)}
                  </strong>
                </span>
                <span>
                  Created: <strong className="text-white">{formatDate(campaign.created_at)}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-lg bg-black border border-[#252525] px-3 py-2.5">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                  <span>Spent Amount</span>
                  <IndianRupee className="h-3.5 w-3.5 text-[#00E5F0]" />
                </div>
                <p className="mt-1 text-sm font-semibold text-[#00E5F0]">
                  {formatInr(campaign.spentAmount)}
                </p>
              </div>

              <div className="rounded-lg bg-black border border-[#252525] px-3 py-2.5">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                  <span>Total Reach</span>
                  <TrendingUp className="h-3.5 w-3.5 text-[#00E5F0]" />
                </div>
                <p className="mt-1 text-sm font-semibold text-white">
                  {campaign.totalReach.toLocaleString('en-IN')}
                </p>
              </div>

              <div className="rounded-lg bg-black border border-[#252525] px-3 py-2.5">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                  <span>Total Leads</span>
                  <Users className="h-3.5 w-3.5 text-[#00E5F0]" />
                </div>
                <p className="mt-1 text-sm font-semibold text-[#00E676]">
                  {campaign.totalLeads}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Campaign Leads Section */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#252525]">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {campaign.company_type} Lead Entries ({leads.length})
            </h3>
            <p className="text-[11px] text-[#BDBDBD]">
              {campaign.company_type === 'TripO'
                ? 'Synced automatically with the TripO Lead task.'
                : 'Synced automatically with MID Lead (Project Lead → Commercial & Meta).'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLeadModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ Add Lead Entry</span>
          </button>
        </div>

        {leads.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">
            No lead entries recorded for this campaign yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                  <th className="py-2.5 px-3 w-12 text-center">S.No</th>
                  <th className="py-2.5 px-3">Company Name</th>
                  <th className="py-2.5 px-3">Mobile Number</th>
                  <th className="py-2.5 px-3">Service</th>
                  {campaign.company_type === 'TripO' ? (
                    <>
                      <th className="py-2.5 px-3">State</th>
                      <th className="py-2.5 px-3">District</th>
                      <th className="py-2.5 px-3">Area</th>
                    </>
                  ) : (
                    <th className="py-2.5 px-3">Location</th>
                  )}
                  <th className="py-2.5 px-3">Lead Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252525] text-white">
                {leads.map((lead, idx) => (
                  <tr key={lead.linkId} className="hover:bg-black/50">
                    <td className="py-2.5 px-3 text-center text-[#BDBDBD]">{idx + 1}</td>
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
                    <td className="py-2.5 px-3 text-[#BDBDBD]">{lead.service || '--'}</td>
                    {campaign.company_type === 'TripO' ? (
                      <>
                        <td className="py-2.5 px-3 text-[#BDBDBD]">{lead.state || '--'}</td>
                        <td className="py-2.5 px-3 text-[#BDBDBD]">{lead.district || '--'}</td>
                        <td className="py-2.5 px-3 text-[#BDBDBD]">{lead.area || '--'}</td>
                      </>
                    ) : (
                      <td className="py-2.5 px-3 text-[#BDBDBD]">{lead.location || '--'}</td>
                    )}
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#BDBDBD]">
                      {formatDate(lead.leadCreatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Campaign Performance Entries Section */}
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#252525]">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Campaign Performance ({performances.length})
            </h3>
            <p className="text-[11px] text-[#BDBDBD]">
              Actual Spent Amount and Reach recorded by date.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingPerf(null);
              setPerfModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Performance</span>
          </button>
        </div>

        {performances.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#BDBDBD]">
            No performance entries recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-black text-[11px] uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-right">Amount Spent</th>
                  <th className="py-2.5 px-3 text-right">Reach</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-center w-24">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252525] text-white">
                {performances.map((perf) => (
                  <tr key={perf.id} className="hover:bg-black/50">
                    <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                      {formatDate(perf.performance_date)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-[#00E5F0] whitespace-nowrap">
                      {formatInr(perf.amount_spent)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                      {Number(perf.reach || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-[#BDBDBD]">
                      {perf.notes || '--'}
                    </td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPerf(perf);
                            setPerfModalOpen(true);
                          }}
                          className="rounded p-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] cursor-pointer"
                          title="Edit performance entry"
                          aria-label="Edit performance entry"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingPerf(perf)}
                          className="rounded p-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 cursor-pointer"
                          title="Delete performance entry"
                          aria-label="Delete performance entry"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      <MetaAdsPerformanceModal
        open={perfModalOpen}
        onClose={() => {
          setPerfModalOpen(false);
          setEditingPerf(null);
        }}
        onSave={handleSavePerf}
        initialData={editingPerf}
      />

      <MetaAdsLeadModal
        open={leadModalOpen}
        companyType={campaign.company_type}
        campaignName={campaign.campaign_name}
        onClose={() => setLeadModalOpen(false)}
        onSaveTripOLead={async (vals) => {
          await onSaveTripOLead(vals);
          setLeadModalOpen(false);
        }}
        onSaveMidLead={async (vals) => {
          await onSaveMidLead(vals);
          setLeadModalOpen(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingPerf)}
        onClose={() => {
          if (!deletingPerfBusy) setDeletingPerf(null);
        }}
        onConfirm={handleConfirmDeletePerf}
        title="Delete Performance Entry"
        description={`Are you sure you want to delete the performance entry for ${deletingPerf?.performance_date || ''}?`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deletingPerfBusy}
      />
    </div>
  );
}
