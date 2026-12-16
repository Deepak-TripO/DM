import { useState } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getUserShares, revokeShare } from '@/services/shareService';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { FileIcon } from '@/components/FileIcon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatDate } from '@/utils';
import { Share2, Link2, Copy, ShieldCheck, Calendar, Download, XCircle, Folder } from 'lucide-react';
import { toast } from 'sonner';
import type { ShareItem } from '@/types';
import { useAppLayout } from '@/layouts/AppLayout';

const TABS = ['All', 'Files', 'Image', 'Video', 'Audio', 'Revoked'] as const;

export default function SharedPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { sidebarOpen, toggleSidebar } = useAppLayout();
  const [tab, setTab] = useState<typeof TABS[number]>('All');
  const [revokeItem, setRevokeItem] = useState<ShareItem | null>(null);

  const { data: shares = [], isLoading } = useQuery({
    queryKey: ['userShares', user?.id],
    queryFn: () => getUserShares(user!.id),
    enabled: !!user,
  });

  const filteredShares = shares.filter((s) => {
    const isRevoked = !!s.revoked_at;
    const ext = (s.file?.extension || '').toLowerCase();

    switch (tab) {
      case 'Files':
        return ['pdf', 'jpg', 'jpeg', 'docx', 'doc', 'txt'].includes(ext) || !!s.file_id;
      case 'Image':
        return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext);
      case 'Video':
        return ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext);
      case 'Audio':
        return ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext);
      case 'Revoked':
        return isRevoked;
      default:
        return true;
    }
  });

  const handleCopyLink = (share: ShareItem) => {
    const url = `${window.location.origin}/share/${share.token}`;
    navigator.clipboard.writeText(url);
    toast.success('Link copied to clipboard');
  };

  const handleRevoke = async () => {
    if (!revokeItem) return;
    try {
      await revokeShare(revokeItem.id);
      queryClient.invalidateQueries({ queryKey: ['userShares'] });
      setRevokeItem(null);
      toast.success('Share link revoked');
    } catch {
      toast.error('Failed to revoke');
    }
  };

  const getStatus = (share: ShareItem) => {
    if (share.revoked_at) return { label: 'Revoked', color: 'text-red-400 border-red-500/40 bg-red-500/10' };
    if (share.expires_at && new Date(share.expires_at) < new Date()) return { label: 'Expired', color: 'text-amber-400 border-amber-500/40 bg-amber-500/10' };
    return { label: 'Active', color: 'text-[#00E5F0] border-[#00E5F0]/40 bg-[#00E5F0]/10' };
  };

  return (
    <div className="flex flex-col min-h-screen bg-black">
      <Header title="Shared" onLogoClick={toggleSidebar} sidebarOpen={sidebarOpen} />
      <div className="p-3 md:p-5 space-y-3.5">
        {/* Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                tab === t
                  ? 'bg-[#00E5F0] text-black font-semibold'
                  : 'bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-[#0D0D0D] border border-[#252525]" />
            ))}
          </div>
        ) : filteredShares.length === 0 ? (
          <EmptyState icon={Share2} title="No shared items" description="Share files or folders to see them here." />
        ) : (
          <div className="space-y-2.5">
            {filteredShares.map((share) => {
              const status = getStatus(share);
              const name = share.file?.name || share.folder?.name || 'Unknown';
              const ext = share.file?.extension || '';

              return (
                <div key={share.id} className="flex items-center gap-3 rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
                  {share.file_id ? (
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black border border-[#252525] shrink-0">
                      <FileIcon extension={ext} size="md" />
                    </div>
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black border border-[#252525] shrink-0 text-[#00E5F0]">
                      <Folder className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-white">{name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#BDBDBD]">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${status.color}`}>{status.label}</span>
                      {share.password_enabled && <span className="flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> Password</span>}
                      {share.expires_at && <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {formatDate(share.expires_at)}</span>}
                      {share.allow_download && <span className="flex items-center gap-1"><Download className="h-3 w-3" /> Download</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => handleCopyLink(share)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0] cursor-pointer" aria-label="Copy link">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {!share.revoked_at && (
                      <button onClick={() => setRevokeItem(share)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-red-500/60 hover:text-red-400 cursor-pointer" aria-label="Revoke link">
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!revokeItem}
        onClose={() => setRevokeItem(null)}
        onConfirm={handleRevoke}
        title="Revoke shared link?"
        description="Anyone using this link will immediately lose access."
        confirmLabel="Revoke link"
      />
    </div>
  );
}
