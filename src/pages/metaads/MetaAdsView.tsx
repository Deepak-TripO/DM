import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMetaAdsWorkspaceData,
  createMetaCampaign,
  updateMetaCampaign,
  toggleMetaCampaignActive,
  deleteMetaCampaign,
  addMetaCampaignPerformance,
  updateMetaCampaignPerformance,
  deleteMetaCampaignPerformance,
  addTripOCampaignLead,
  addMidTechnologyCampaignLead,
  type MetaAdsCompanyType,
  type MetaCampaignWithStats,
  type MetaCompanySummary,
} from '@/services/metaAdsService';
import type { TaskItem } from '@/services/taskService';
import { Header } from '@/components/Header';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  MetaAdsCampaignModal,
  type MetaAdsCampaignFormValues,
} from './MetaAdsCampaignModal';
import { MetaAdsCampaignDetailView } from './MetaAdsCampaignDetailView';
import {
  Plus,
  Pencil,
  Trash2,
  Eye,
  Loader2,
  Image as ImageIcon,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';

interface MetaAdsViewProps {
  task: TaskItem;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  Active: 'bg-[#00E676]/15 text-[#00E676] border-[#00E676]/30',
  Draft: 'bg-[#141414] text-[#BDBDBD] border-[#252525]',
  Paused: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  Completed: 'bg-[#00E5F0]/15 text-[#00E5F0] border-[#00E5F0]/30',
};

function CompanySummaryCard({ summary }: { summary: MetaCompanySummary }) {
  return (
    <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-[#252525] pb-2">
        <h2 className="text-sm font-semibold text-white">{summary.company}</h2>
        <span className="rounded-md bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-semibold text-[#00E5F0]">
          {summary.campaignCount} {summary.campaignCount === 1 ? 'Campaign' : 'Campaigns'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-lg bg-black border border-[#252525] p-2.5 min-w-0">
          <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD] truncate">
            Spent Amount
          </span>
          <p className="mt-1 text-sm font-semibold text-[#00E5F0] truncate">
            {formatInr(summary.spentAmount)}
          </p>
        </div>

        <div className="rounded-lg bg-black border border-[#252525] p-2.5 min-w-0">
          <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD] truncate">
            Total Reach
          </span>
          <p className="mt-1 text-sm font-semibold text-white truncate">
            {summary.totalReach.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="rounded-lg bg-black border border-[#252525] p-2.5 min-w-0">
          <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD] truncate">
            Total Leads
          </span>
          <p className="mt-1 text-sm font-semibold text-[#00E676] truncate">
            {summary.totalLeads}
          </p>
        </div>
      </div>
    </div>
  );
}

function CampaignSectionGrid({
  title,
  campaigns,
  onSelect,
  onEdit,
  onDelete,
  onToggleActive,
  togglingCampaignId,
}: {
  title: string;
  campaigns: MetaCampaignWithStats[];
  onSelect: (campaign: MetaCampaignWithStats) => void;
  onEdit: (campaign: MetaCampaignWithStats) => void;
  onDelete: (campaign: MetaCampaignWithStats) => void;
  onToggleActive: (campaign: MetaCampaignWithStats, nextActive: boolean) => void;
  togglingCampaignId: string | null;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        <span className="text-xs text-[#BDBDBD]">
          {campaigns.length} {campaigns.length === 1 ? 'campaign' : 'campaigns'}
        </span>
      </div>

      {campaigns.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center text-xs text-[#BDBDBD]">
          No campaigns created under {title.replace(' Campaigns', '')} yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {campaigns.map((campaign) => {
            const isActive = campaign.is_active !== false;
            const isToggling = togglingCampaignId === campaign.id;
            return (
              <div
                key={campaign.id}
                onClick={() => onSelect(campaign)}
                className="rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] transition-colors overflow-hidden flex flex-col cursor-pointer"
              >
                <div className="h-36 bg-black border-b border-[#252525] flex items-center justify-center overflow-hidden">
                  {campaign.signedMediaUrl ? (
                    campaign.media_type === 'video' ? (
                      <video
                        src={campaign.signedMediaUrl}
                        className="w-full h-full object-cover"
                        muted
                        playsInline
                      />
                    ) : (
                      <img
                        src={campaign.signedMediaUrl}
                        alt={campaign.campaign_name}
                        className="w-full h-full object-cover"
                      />
                    )
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-[#BDBDBD]/50">
                      <ImageIcon className="h-6 w-6" />
                      <span className="text-[10px]">No Preview</span>
                    </div>
                  )}
                </div>

                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs font-semibold text-white truncate">
                        {campaign.campaign_name}
                      </h3>
                      <p className="text-[11px] text-[#BDBDBD] mt-0.5 truncate">
                        {campaign.company_type} &middot; {campaign.campaign_objective}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        STATUS_BADGE_CLASSES[campaign.campaign_status] ||
                        STATUS_BADGE_CLASSES.Draft
                      }`}
                    >
                      {campaign.campaign_status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-black border border-[#252525] p-2 text-[11px]">
                    <div>
                      <span className="text-[#BDBDBD]">Per Day</span>
                      <p className="font-semibold text-[#00E5F0]">
                        {formatInr(campaign.per_day_amount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#BDBDBD]">Spent</span>
                      <p className="font-semibold text-white">
                        {formatInr(campaign.spentAmount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#BDBDBD]">Reach</span>
                      <p className="font-medium text-white">
                        {campaign.totalReach.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#BDBDBD]">Leads</span>
                      <p className="font-semibold text-[#00E676]">{campaign.totalLeads}</p>
                    </div>
                  </div>

                  {/* Inside-card controls: Active/Inactive Toggle + View Details + Edit + Delete */}
                  <div className="mt-auto pt-2.5 border-t border-[#252525] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleActive(campaign, !isActive);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                        isActive
                          ? 'bg-[#00E676]/15 border-[#00E676]/40 text-[#00E676]'
                          : 'bg-black border-[#252525] text-[#BDBDBD]'
                      }`}
                      role="switch"
                      aria-checked={isActive}
                      aria-label={`Set ${campaign.campaign_name} ${isActive ? 'Inactive' : 'Active'}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isActive ? 'bg-[#00E676]' : 'bg-[#737373]'
                        }`}
                      />
                      <span>{isActive ? 'Active' : 'Inactive'}</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(campaign);
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 bg-black border border-[#252525] text-[#00E5F0] hover:border-[#00E5F0] text-[11px] font-medium cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Details</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEdit(campaign);
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 bg-black border border-[#252525] text-[#BDBDBD] hover:text-white hover:border-[#00E5F0] text-[11px] cursor-pointer"
                      >
                        <Pencil className="h-3 w-3 text-[#00E5F0]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(campaign);
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 bg-black border border-[#252525] text-red-400 hover:border-red-500/40 text-[11px] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * Independent Meta Ads workspace without a sidebar:
 * - Company Dashboard (TripO & MID Technology side-by-side)
 * - + Add Campaign modal
 * - Company-grouped campaign cards & inline Campaign Detail view
 * - Two-way synchronized lead entry for TripO Lead & Project Lead (MID Lead)
 */
export function MetaAdsView({ task }: MetaAdsViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCampaignId = searchParams.get('campaignId');

  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<MetaCampaignWithStats | null>(null);
  const [deletingCampaign, setDeletingCampaign] = useState<MetaCampaignWithStats | null>(null);

  const {
    data: workspace,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['metaAdsWorkspace', task.id],
    queryFn: () => getMetaAdsWorkspaceData(task.id),
  });

  const selectedCampaign = useMemo(
    () =>
      selectedCampaignId && workspace
        ? workspace.campaigns.find((c) => c.id === selectedCampaignId) || null
        : null,
    [selectedCampaignId, workspace]
  );

  // Clear stale campaignId param if campaign no longer exists
  useEffect(() => {
    if (selectedCampaignId && workspace && !selectedCampaign) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('campaignId');
          return next;
        },
        { replace: true }
      );
    }
  }, [selectedCampaignId, workspace, selectedCampaign, setSearchParams]);

  const openCampaignDetail = (campaignId: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('campaignId', campaignId);
      return next;
    });
  };

  const closeCampaignDetail = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('campaignId');
      return next;
    });
  };

  const invalidateAllMetaQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['metaAdsWorkspace'] });
    queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries'] });
    queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads'] });
    queryClient.invalidateQueries({ queryKey: ['commercialProjectLeadEntries'] });
    queryClient.invalidateQueries({ queryKey: ['projectLeadMetaLeads'] });
  };

  const saveCampaignMutation = useMutation({
    mutationFn: async (values: MetaAdsCampaignFormValues) => {
      if (editingCampaign) {
        return updateMetaCampaign(task.id, editingCampaign.id, {
          ...values,
          previousMediaUrl: editingCampaign.media_url,
        });
      }
      return createMetaCampaign(task.id, values);
    },
    onSuccess: () => {
      invalidateAllMetaQueries();
      setCampaignModalOpen(false);
      setEditingCampaign(null);
      toast.success(
        editingCampaign
          ? 'Campaign updated successfully'
          : 'Campaign created successfully'
      );
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save campaign');
    },
  });

  const deleteCampaignMutation = useMutation({
    mutationFn: (campaign: MetaCampaignWithStats) =>
      deleteMetaCampaign(campaign.id, campaign.media_url),
    onSuccess: (_, deleted) => {
      invalidateAllMetaQueries();
      setDeletingCampaign(null);
      if (selectedCampaignId === deleted.id) {
        closeCampaignDetail();
      }
      toast.success('Campaign deleted successfully');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete campaign');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ campaignId, nextActive }: { campaignId: string; nextActive: boolean }) =>
      toggleMetaCampaignActive(campaignId, nextActive),
    onSuccess: (_, vars) => {
      invalidateAllMetaQueries();
      toast.success(vars.nextActive ? 'Campaign set to Active' : 'Campaign set to Inactive');
    },
    onError: (err: unknown) => {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update Active/Inactive status'
      );
    },
  });

  const tripoCampaigns = useMemo(
    () =>
      (workspace?.campaigns || []).filter(
        (c) => c.company_type === ('TripO' as MetaAdsCompanyType)
      ),
    [workspace]
  );

  const midCampaigns = useMemo(
    () =>
      (workspace?.campaigns || []).filter(
        (c) => c.company_type === ('MID Technology' as MetaAdsCompanyType)
      ),
    [workspace]
  );

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <Header
        onLogoClick={() => {
          if (selectedCampaign) {
            closeCampaignDetail();
          } else {
            navigate(`/tasks/${task.id}`);
          }
        }}
        sidebarOpen={false}
      />

      <main className="flex-1 w-full px-3.5 py-4 sm:px-5 pb-10 space-y-5 min-w-0">
        {isLoading ? (
          <div className="flex min-h-[50vh] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
          </div>
        ) : isError ? (
          <div className="rounded-xl bg-[#0D0D0D] border border-red-500/30 p-6 text-center space-y-3">
            <AlertTriangle className="mx-auto h-6 w-6 text-red-400" />
            <p className="text-xs text-red-300">
              {error instanceof Error ? error.message : 'Failed to load Meta Ads workspace.'}
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-lg bg-black border border-[#00E5F0] px-3.5 py-1.5 text-xs font-medium text-[#00E5F0] cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : selectedCampaign && workspace ? (
          <MetaAdsCampaignDetailView
            campaign={selectedCampaign}
            performances={workspace.performanceByCampaign[selectedCampaign.id] || []}
            leads={workspace.leadsByCampaign[selectedCampaign.id] || []}
            onBack={closeCampaignDetail}
            onEditCampaign={() => {
              setEditingCampaign(selectedCampaign);
              setCampaignModalOpen(true);
            }}
            onDeleteCampaign={() => setDeletingCampaign(selectedCampaign)}
            onToggleActive={(nextActive) =>
              toggleActiveMutation.mutate({
                campaignId: selectedCampaign.id,
                nextActive,
              })
            }
            togglingActive={
              toggleActiveMutation.isPending &&
              toggleActiveMutation.variables?.campaignId === selectedCampaign.id
            }
            onAddPerformance={async (values) => {
              await addMetaCampaignPerformance(selectedCampaign.id, values);
              invalidateAllMetaQueries();
              toast.success('Performance entry saved');
            }}
            onUpdatePerformance={async (perfId, values) => {
              await updateMetaCampaignPerformance(perfId, selectedCampaign.id, values);
              invalidateAllMetaQueries();
              toast.success('Performance entry updated');
            }}
            onDeletePerformance={async (perfId) => {
              await deleteMetaCampaignPerformance(perfId);
              invalidateAllMetaQueries();
              toast.success('Performance entry deleted');
            }}
            onSaveTripOLead={async (vals) => {
              await addTripOCampaignLead(selectedCampaign.id, vals);
              invalidateAllMetaQueries();
              toast.success('TripO lead saved and synced with TripO Lead');
            }}
            onSaveMidLead={async (vals) => {
              await addMidTechnologyCampaignLead(selectedCampaign.id, vals);
              invalidateAllMetaQueries();
              toast.success('MID Technology lead saved and synced with Project Lead');
            }}
          />
        ) : workspace ? (
          <>
            {/* 1. Main Page Header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-base md:text-lg font-semibold text-white">
                  Meta Ads
                </h1>
                <p className="text-xs text-[#BDBDBD]">
                  Company-wise Meta Ads campaign performance and synchronized lead entries
                </p>
              </div>
            </div>

            {/* 2. Company Dashboard (TripO & MID Technology Side-by-Side) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <CompanySummaryCard summary={workspace.tripoSummary} />
              <CompanySummaryCard summary={workspace.midSummary} />
            </div>

            {/* 3. Add Campaign Button */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(null);
                  setCampaignModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-4 py-2 text-xs font-semibold cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ Add Campaign</span>
              </button>
            </div>

            {/* 4. Saved Campaigns Organized by Company */}
            <div className="space-y-6">
              <CampaignSectionGrid
                title="TripO Campaigns"
                campaigns={tripoCampaigns}
                onSelect={(c) => openCampaignDetail(c.id)}
                onEdit={(c) => {
                  setEditingCampaign(c);
                  setCampaignModalOpen(true);
                }}
                onDelete={(c) => setDeletingCampaign(c)}
                onToggleActive={(c, nextActive) =>
                  toggleActiveMutation.mutate({ campaignId: c.id, nextActive })
                }
                togglingCampaignId={
                  toggleActiveMutation.isPending
                    ? toggleActiveMutation.variables?.campaignId || null
                    : null
                }
              />

              <CampaignSectionGrid
                title="MID Technology Campaigns"
                campaigns={midCampaigns}
                onSelect={(c) => openCampaignDetail(c.id)}
                onEdit={(c) => {
                  setEditingCampaign(c);
                  setCampaignModalOpen(true);
                }}
                onDelete={(c) => setDeletingCampaign(c)}
                onToggleActive={(c, nextActive) =>
                  toggleActiveMutation.mutate({ campaignId: c.id, nextActive })
                }
                togglingCampaignId={
                  toggleActiveMutation.isPending
                    ? toggleActiveMutation.variables?.campaignId || null
                    : null
                }
              />
            </div>
          </>
        ) : null}
      </main>

      {/* Campaign Add / Edit Modal */}
      <MetaAdsCampaignModal
        open={campaignModalOpen}
        onClose={() => {
          setCampaignModalOpen(false);
          setEditingCampaign(null);
        }}
        onSave={async (values) => {
          await saveCampaignMutation.mutateAsync(values);
        }}
        initialData={editingCampaign}
        isSubmitting={saveCampaignMutation.isPending}
      />

      {/* Campaign Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingCampaign)}
        onClose={() => {
          if (!deleteCampaignMutation.isPending) setDeletingCampaign(null);
        }}
        onConfirm={() => {
          if (deletingCampaign) deleteCampaignMutation.mutate(deletingCampaign);
        }}
        title="Delete Campaign"
        description={`Are you sure you want to permanently delete "${deletingCampaign?.campaign_name || ''}"? Associated TripO Lead and MID Lead records will remain intact.`}
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteCampaignMutation.isPending}
      />
    </div>
  );
}
