import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminShares, revokeAdminShare, type AdminShareItem } from '@/services/adminService';
import { formatDate } from '@/utils';
import { Link2, ShieldCheck, Download, Calendar, Loader2, X, Eye } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { toast } from 'sonner';

export default function AdminShares() {
  const queryClient = useQueryClient();
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [viewingShare, setViewingShare] = useState<AdminShareItem | null>(null);

  const { data: shares = [], isLoading } = useQuery({
    queryKey: ['adminShares'],
    queryFn: getAdminShares,
  });

  const handleRevoke = async () => {
    if (!revokeId) return;
    try {
      await revokeAdminShare(revokeId);
      queryClient.invalidateQueries({ queryKey: ['adminShares'] });
      queryClient.invalidateQueries({ queryKey: ['adminOverviewStats'] });
      setRevokeId(null);
      toast.success('Shared link revoked immediately');
    } catch {
      toast.error('Failed to revoke shared link');
    }
  };

  const getStatus = (s: AdminShareItem) => {
    if (s.revoked_at) return { label: 'Revoked', cls: 'text-red-400 bg-red-500/10 border-red-500/30' };
    if (s.expires_at && new Date(s.expires_at) < new Date()) return { label: 'Expired', cls: 'text-amber-400 bg-amber-500/10 border-amber-500/30' };
    return { label: 'Active', cls: 'text-[#00E5F0] bg-[#00E5F0]/10 border-[#00E5F0]/30' };
  };

  return (
    <div className="p-3 md:p-6 space-y-4">
      <h1 className="text-base font-semibold text-white">Shared Links Administration</h1>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-[#BDBDBD]">
          <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0] mr-2" />
          Loading shared links...
        </div>
      ) : shares.length === 0 ? (
        <EmptyState icon={Link2} title="No shared links found" description="Public shared links created by users will be listed here." />
      ) : (
        <div className="neu-table-container">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs neu-table">
              <thead>
                <tr>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Resource</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Owner</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Protection</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Created</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Expiration</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Status</th>
                  <th className="px-3.5 py-2.5 text-right uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shares.map((s) => {
                  const status = getStatus(s);

                  return (
                    <tr key={s.id}>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <Link2 className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                          <span className="font-medium text-white truncate max-w-xs">{s.resource_name}</span>
                          <span className="rounded-full bg-black border border-[#252525] px-2 py-0.5 text-[10px] text-[#BDBDBD] uppercase">
                            {s.resource_type}
                          </span>
                        </div>
                      </td>

                      <td className="px-3.5 py-2.5 text-[#BDBDBD]">{s.owner_name}</td>

                      <td className="px-3.5 py-2.5">
                        {s.password_enabled ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-medium text-[#00E5F0]">
                            <ShieldCheck className="h-3 w-3" />
                            Password
                          </span>
                        ) : (
                          <span className="text-[#BDBDBD] text-[11px]">Public Link</span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 text-[#BDBDBD] whitespace-nowrap">{formatDate(s.created_at)}</td>
                      <td className="px-3.5 py-2.5 text-[#BDBDBD] whitespace-nowrap">{s.expires_at ? formatDate(s.expires_at) : 'Never'}</td>

                      <td className="px-3.5 py-2.5">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${status.cls}`}>
                          {status.label}
                        </span>
                      </td>

                      <td className="px-3.5 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewingShare(s)}
                            className="h-7 w-7 flex items-center justify-center rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] text-[#BDBDBD] hover:text-[#00E5F0] cursor-pointer"
                            title="View Share Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          {!s.revoked_at && (
                            <button
                              onClick={() => setRevokeId(s.id)}
                              className="rounded-lg neu-btn-danger px-2.5 py-1 text-[11px] font-medium"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewingShare && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75" onClick={() => setViewingShare(null)} />
          <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">Share Link Details</h3>
              <button onClick={() => setViewingShare(null)} className="h-7 w-7 flex items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0] cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Share Token</span><span className="font-mono text-[11px] text-white">{viewingShare.token}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Resource</span><span className="font-medium text-white">{viewingShare.resource_name}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Resource Type</span><span className="font-medium text-white uppercase">{viewingShare.resource_type}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Owner</span><span className="font-medium text-white">{viewingShare.owner_name}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Password Protected</span><span className="font-medium text-white">{viewingShare.password_enabled ? 'Yes' : 'No'}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Allow Download</span><span className="font-medium text-white">{viewingShare.allow_download ? 'Yes' : 'No'}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Created Date</span><span className="font-medium text-white">{formatDate(viewingShare.created_at)}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Expiration Date</span><span className="font-medium text-white">{viewingShare.expires_at ? formatDate(viewingShare.expires_at) : 'None'}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Revoked Date</span><span className="font-medium text-white">{viewingShare.revoked_at ? formatDate(viewingShare.revoked_at) : 'Not Revoked'}</span></div>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#252525]">
              <button onClick={() => setViewingShare(null)} className="rounded-lg neu-btn px-4 py-1.5 text-xs font-medium">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Confirmation Dialog */}
      <ConfirmDialog
        open={!!revokeId}
        onClose={() => setRevokeId(null)}
        onConfirm={handleRevoke}
        title="Revoke shared link?"
        description="Anyone holding this link will immediately lose access."
        confirmLabel="Revoke link"
      />
    </div>
  );
}
