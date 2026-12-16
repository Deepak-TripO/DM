import { Header } from '@/components/Header';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/features/auth/AuthProvider';
import { useQuery } from '@tanstack/react-query';
import { getStorageQuota } from '@/services/profileService';
import { formatBytes } from '@/utils';
import { Moon, HardDrive } from 'lucide-react';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();

  const { data: quota } = useQuery({
    queryKey: ['storageQuota', user?.id],
    queryFn: () => getStorageQuota(user!.id),
    enabled: !!user,
  });

  const usedPercent = quota ? Math.min((quota.used_bytes / quota.quota_bytes) * 100, 100) : 0;

  return (
    <div className="flex flex-col min-h-screen bg-black">
      <Header title="Settings" />
      <div className="mx-auto w-full max-w-lg p-3 md:p-5 space-y-4">
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-[#00E5F0]" />
              <span className="text-xs font-semibold text-white">Theme</span>
            </div>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className="rounded-lg bg-[#00E5F0]/15 border border-[#00E5F0] px-3 py-1 text-xs font-medium text-[#00E5F0]"
            >
              {theme ? 'Black & Cyan' : 'Black & Cyan'}
            </button>
          </div>
        </div>

        {quota && (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[#00E5F0]" />
                <h3 className="text-xs font-semibold text-white">Storage Quota</h3>
              </div>
              <span className="text-xs font-semibold text-[#00E5F0]">{usedPercent.toFixed(1)}%</span>
            </div>
            <div className="mb-1.5 h-2 neu-progress-track">
              <div className="h-full neu-progress-bar" style={{ width: `${usedPercent}%` }} />
            </div>
            <p className="text-[11px] text-[#BDBDBD]">
              {formatBytes(quota.used_bytes)} used of {formatBytes(quota.quota_bytes)}
            </p>
          </div>
        )}

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-2 text-xs">
          <h3 className="text-xs font-semibold text-white">Application Info</h3>
          <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
            <span className="text-[#BDBDBD]">Application</span>
            <span className="text-white font-medium">DM Cloud Storage</span>
          </div>
          <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
            <span className="text-[#BDBDBD]">Version</span>
            <span className="text-white font-medium">1.0.0</span>
          </div>
        </div>
      </div>
    </div>
  );
}
