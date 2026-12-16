import { useQuery } from '@tanstack/react-query';
import { getAdminOverviewStats, getAdminActivity } from '@/services/adminService';
import { formatBytes, formatDate } from '@/utils';
import { ArrowRight } from 'lucide-react';
import { StatCardSkeleton } from '@/components/LoadingSkeleton';
import { useNavigate } from 'react-router-dom';

export default function AdminOverview() {
  const navigate = useNavigate();

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['adminOverviewStats'],
    queryFn: getAdminOverviewStats,
    refetchInterval: 15000,
  });

  const { data: activityList = [], isLoading: activityLoading } = useQuery({
    queryKey: ['adminOverviewActivity'],
    queryFn: getAdminActivity,
  });

  if (statsLoading) {
    return (
      <div className="p-3 md:p-6 space-y-4">
        <h1 className="text-base font-semibold text-white">System Overview</h1>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  const statCards = [
    { label: 'TOTAL USERS', value: stats?.totalUsers ?? 0, link: '/admin/users' },
    { label: 'ACTIVE USERS', value: stats?.activeUsers ?? 0, link: '/admin/users' },
    { label: 'TOTAL FILES', value: stats?.totalFiles ?? 0, link: '/admin/files' },
    { label: 'STORAGE USED', value: formatBytes(stats?.totalUsed ?? 0), link: '/admin/storage' },
    { label: 'STORAGE ALLOCATED', value: formatBytes(stats?.totalAllocated ?? 0), link: '/admin/storage' },
    { label: 'ACTIVE SHARED LINKS', value: stats?.activeShares ?? 0, link: '/admin/shared-links' },
  ];

  const usagePercent = stats && stats.totalAllocated > 0
    ? Math.min(Math.round((stats.totalUsed / stats.totalAllocated) * 1000) / 10, 100)
    : 0;

  return (
    <div className="p-3 md:p-6 space-y-4">
      <h1 className="text-base font-semibold text-white">System Overview</h1>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {statCards.map((card, idx) => (
          <div
            key={card.label}
            onClick={() => navigate(card.link)}
            className={`cursor-pointer rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-3.5 transition-colors ${
              idx === statCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <span className="block text-[10px] font-medium tracking-wider text-[#BDBDBD] uppercase truncate">
              {card.label}
            </span>
            <div className="mt-1 text-base md:text-lg font-semibold text-[#00E5F0]">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {stats && (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Storage Utilization</h2>
              <p className="text-xs text-[#BDBDBD]">
                {formatBytes(stats.totalUsed)} used of {formatBytes(stats.totalAllocated)}
              </p>
            </div>
            <span className="text-sm font-semibold text-[#00E5F0]">{usagePercent}%</span>
          </div>

          <div className="h-2 neu-progress-track">
            <div className="h-full neu-progress-bar" style={{ width: `${usagePercent}%` }} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#252525] text-xs">
            <div className="bg-black border border-[#252525] px-3 py-2 rounded-lg">
              <span className="text-[11px] text-[#BDBDBD]">Storage Used</span>
              <p className="font-semibold text-white mt-0.5">{formatBytes(stats.totalUsed)}</p>
            </div>
            <div className="bg-black border border-[#252525] px-3 py-2 rounded-lg">
              <span className="text-[11px] text-[#BDBDBD]">Available</span>
              <p className="font-semibold text-white mt-0.5">
                {formatBytes(Math.max(0, stats.totalAllocated - stats.totalUsed))}
              </p>
            </div>
            <div className="bg-black border border-[#252525] px-3 py-2 rounded-lg col-span-2 sm:col-span-1">
              <span className="text-[11px] text-[#BDBDBD]">Total Capacity</span>
              <p className="font-semibold text-white mt-0.5">{formatBytes(stats.totalAllocated)}</p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
          <button
            onClick={() => navigate('/admin/activity')}
            className="flex items-center gap-1.5 rounded-lg neu-btn px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            View All
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {activityLoading ? (
          <div className="py-5 text-center text-xs text-[#BDBDBD]">Loading activity...</div>
        ) : activityList.length === 0 ? (
          <div className="py-5 text-center text-xs text-[#BDBDBD]">No recent system activity recorded.</div>
        ) : (
          <div className="space-y-1.5">
            {activityList.slice(0, 5).map((log) => (
              <div key={log.id} className="flex items-center justify-between rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded-full bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-medium text-[#00E5F0] uppercase">
                    {log.action}
                  </span>
                  <span className="font-medium text-white truncate">{log.user_name}</span>
                  {log.resource_name && (
                    <span className="text-[#BDBDBD] truncate">({log.resource_name})</span>
                  )}
                </div>
                <span className="shrink-0 text-[11px] text-[#BDBDBD]">
                  {formatDate(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
