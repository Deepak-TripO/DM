import { useState } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useQueryClient } from '@tanstack/react-query';
import { createShare, revokeShare } from '@/services/shareService';
import { generateSharePassword } from '@/utils';
import { X, Copy, Eye, EyeOff, RefreshCw, ShieldCheck, Calendar, Download, Link2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ShareItem } from '@/types';

interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  item: { id: string; name: string; type: 'file' | 'folder' };
  existingShare?: ShareItem | null;
}

export function ShareDialog({ open, onClose, item, existingShare }: ShareDialogProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [share, setShare] = useState<ShareItem | null>(existingShare || null);
  const [loading, setLoading] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [allowDownload, setAllowDownload] = useState(true);
  const [expiresAt, setExpiresAt] = useState('');
  const [revoking, setRevoking] = useState(false);

  if (!open) return null;

  const shareUrl = share ? `${window.location.origin}/share/${share.token}` : '';

  const handleCreate = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const newShare = await createShare({
        ownerId: user.id,
        fileId: item.type === 'file' ? item.id : undefined,
        folderId: item.type === 'folder' ? item.id : undefined,
        passwordEnabled,
        password: passwordEnabled ? password : undefined,
        allowDownload,
        expiresAt: expiresAt || undefined,
      });
      setShare(newShare);
      queryClient.invalidateQueries({ queryKey: ['userShares'] });
      toast.success('Share link created');
    } catch {
      toast.error('Failed to create share link');
    }
    setLoading(false);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl);
    toast.success('Link copied to clipboard');
  };

  const handleGeneratePassword = () => {
    const pwd = generateSharePassword();
    setPassword(pwd);
    setPasswordEnabled(true);
    setShowPassword(true);
  };

  const handleRevoke = async () => {
    if (!share) return;
    setRevoking(true);
    try {
      await revokeShare(share.id);
      setShare(null);
      queryClient.invalidateQueries({ queryKey: ['userShares'] });
      toast.success('Share link revoked');
      onClose();
    } catch {
      toast.error('Failed to revoke');
    }
    setRevoking(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Share {item.type === 'folder' ? 'folder' : 'file'}
          </h2>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0] cursor-pointer" aria-label="Close">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="truncate text-xs font-medium text-[#BDBDBD] bg-black border border-[#252525] px-3 py-2 rounded-lg">{item.name}</p>

        {share ? (
          <div className="space-y-3">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#BDBDBD]">
                <Link2 className="h-3.5 w-3.5 text-[#00E5F0]" /> Link
              </label>
              <div className="flex gap-2">
                <input value={shareUrl} readOnly className="flex-1 rounded-lg neu-input px-3 py-1.5 text-xs" />
                <button onClick={handleCopy} className="rounded-lg neu-btn-primary px-3.5 py-1.5 text-xs" aria-label="Copy link">
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <button
              onClick={handleRevoke}
              disabled={revoking}
              className="flex w-full items-center justify-center gap-2 rounded-lg neu-btn-danger px-4 py-2 text-xs font-medium disabled:opacity-60"
            >
              {revoking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Revoke link
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#BDBDBD]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#00E5F0]" /> Password protection
                </label>
                <button
                  onClick={() => setPasswordEnabled(!passwordEnabled)}
                  className={`relative h-5 w-10 rounded-full border border-[#252525] transition-colors cursor-pointer ${passwordEnabled ? 'bg-[#00E5F0]/20 border-[#00E5F0]' : 'bg-black'}`}
                  aria-label="Toggle password"
                >
                  <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${passwordEnabled ? 'left-[22px] bg-[#00E5F0]' : 'left-0.5 bg-[#BDBDBD]'}`} />
                </button>
              </div>
              {passwordEnabled && (
                <div className="space-y-1.5 pt-1">
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-lg neu-input px-3 py-1.5 pr-9 text-xs"
                    />
                    <button onClick={() => setShowPassword(!showPassword)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-[#00E5F0]" aria-label={showPassword ? 'Hide' : 'Show'}>
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button onClick={handleGeneratePassword} className="flex items-center gap-1.5 text-xs font-medium text-[#00E5F0] cursor-pointer">
                    <RefreshCw className="h-3 w-3" /> Generate password
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#BDBDBD]">
                <Calendar className="h-3.5 w-3.5 text-[#00E5F0]" /> Expiration
              </label>
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-lg neu-input px-3 py-1.5 text-xs"
              />
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#BDBDBD]">
                <Download className="h-3.5 w-3.5 text-[#00E5F0]" /> Allow download
              </label>
              <button
                onClick={() => setAllowDownload(!allowDownload)}
                className={`relative h-5 w-10 rounded-full border border-[#252525] transition-colors cursor-pointer ${allowDownload ? 'bg-[#00E5F0]/20 border-[#00E5F0]' : 'bg-black'}`}
                aria-label="Toggle download"
              >
                <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${allowDownload ? 'left-[22px] bg-[#00E5F0]' : 'left-0.5 bg-[#BDBDBD]'}`} />
              </button>
            </div>

            <button
              onClick={handleCreate}
              disabled={loading || (passwordEnabled && !password)}
              className="flex w-full items-center justify-center gap-2 rounded-lg neu-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create share link
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
