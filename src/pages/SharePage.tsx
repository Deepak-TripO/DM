import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { getShareByToken, verifySharePassword, logShareAccess } from '@/services/shareService';
import { getSignedUrl, downloadFile } from '@/services/fileService';
import { FilePreviewModal } from '@/features/files/preview/FilePreviewModal';
import { FileIcon } from '@/components/FileIcon';
import { formatBytes, formatDate } from '@/utils';
import { Lock, Loader2, Download, ShieldCheck, AlertCircle } from 'lucide-react';
import type { ShareItem, FileItem } from '@/types';

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [share, setShare] = useState<ShareItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    async function loadShare() {
      if (!token) {
        setError('Invalid share link');
        setLoading(false);
        return;
      }

      try {
        const data = await getShareByToken(token);
        if (!data) {
          setError('This link is invalid, expired, or has been revoked.');
          setLoading(false);
          return;
        }

        setShare(data);
        if (data.password_enabled) {
          setPasswordRequired(true);
        } else {
          setAuthenticated(true);
          logShareAccess(data.id);
        }
      } catch {
        setError('Failed to load shared content.');
      }
      setLoading(false);
    }
    loadShare();
  }, [token]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !share) return;

    setVerifying(true);
    setPasswordError('');

    const valid = await verifySharePassword(token, password);
    if (valid) {
      setAuthenticated(true);
      setPasswordRequired(false);
      logShareAccess(share.id);
    } else {
      setPasswordError('Incorrect password. Please try again.');
    }
    setVerifying(false);
  };

  const handleDownload = async () => {
    if (!share?.file) return;
    try {
      const blob = await downloadFile(share.file.storage_path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = share.file.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Error handled silently
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black">
        <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4">
        <div className="max-w-sm text-center bg-[#0D0D0D] border border-[#252525] p-6 rounded-xl">
          <AlertCircle className="mx-auto mb-2.5 h-7 w-7 text-red-400" />
          <h1 className="text-sm font-semibold text-white">Link unavailable</h1>
          <p className="mt-1.5 text-xs text-[#BDBDBD]">{error}</p>
        </div>
      </div>
    );
  }

  if (passwordRequired) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4">
        <div className="w-full max-w-sm bg-[#0D0D0D] border border-[#252525] p-5 rounded-xl">
          <div className="text-center">
            <ShieldCheck className="mx-auto mb-2.5 h-7 w-7 text-[#00E5F0]" />
            <h1 className="text-sm font-semibold text-white">Protected File</h1>
            <p className="mt-1 text-xs text-[#BDBDBD]">This share link is password protected.</p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3">
            {passwordError && (
              <div className="rounded-lg bg-black border border-red-500/40 p-2.5 text-xs text-red-400">{passwordError}</div>
            )}
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#BDBDBD]" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
                autoFocus
                className="w-full rounded-lg neu-input py-2 pl-9 pr-3 text-[13px]"
              />
            </div>
            <button
              type="submit"
              disabled={verifying}
              className="flex w-full items-center justify-center gap-2 rounded-lg neu-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Unlock File
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (authenticated && share?.file) {
    const file = share.file as FileItem;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-black px-4 py-8">
        <div className="w-full max-w-sm">
          <div className="mb-3 text-center text-[11px] font-semibold uppercase tracking-wider text-[#00E5F0]">
            Shared via DM
          </div>
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center">
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-xl bg-black border border-[#252525]">
              <FileIcon extension={file.extension} size="lg" className="mx-auto" />
            </div>
            <h2 className="text-sm font-semibold text-white truncate">{file.name}</h2>
            <div className="mt-1 space-y-0.5 text-xs text-[#BDBDBD]">
              <p>{file.extension.toUpperCase()} File &middot; {formatBytes(file.size_bytes)}</p>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                onClick={() => setShowPreview(true)}
                className="flex-1 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium"
              >
                Preview
              </button>
              {share.allow_download && (
                <button
                  onClick={handleDownload}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-3.5 py-2 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              )}
            </div>
          </div>
        </div>

        {showPreview && (
          <FilePreviewModal file={file} onClose={() => setShowPreview(false)} allowDownload={share.allow_download} />
        )}
      </div>
    );
  }

  return null;
}
