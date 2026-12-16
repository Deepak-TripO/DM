import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAdminActivity } from '@/services/adminService';
import { formatDate } from '@/utils';
import { Activity as ActivityIcon, Loader2, Search } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

const actionLabels: Record<string, string> = {
  file_upload: 'File Uploaded',
  file_delete: 'File Deleted',
  file_rename: 'File Renamed',
  file_move: 'File Moved',
  folder_create: 'Folder Created',
  folder_delete: 'Folder Deleted',
  share_create: 'Share Link Created',
  share_revoke: 'Share Link Revoked',
  quota_change: 'Storage Quota Changed',
  user_status: 'Account Status Changed',
};

export default function AdminActivity() {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['adminActivity'],
    queryFn: getAdminActivity,
    refetchInterval: 10000,
  });

  const filteredLogs = logs.filter((log) => {
    const matchesSearch =
      !search ||
      log.user_name.toLowerCase().includes(search.toLowerCase()) ||
      (log.resource_name && log.resource_name.toLowerCase().includes(search.toLowerCase())) ||
      log.action.toLowerCase().includes(search.toLowerCase());

    const matchesAction = actionFilter === 'all' || log.action === actionFilter;

    return matchesSearch && matchesAction;
  });

  return (
    <div className="p-3 md:p-6 space-y-4">
      <h1 className="text-base font-semibold text-white">System Activity Log</h1>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by user or resource name..."
            className="w-full rounded-lg neu-input py-1.5 pl-9 pr-3 text-xs"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-lg neu-input px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          <option value="all">All Actions</option>
          <option value="file_upload">File Uploaded</option>
          <option value="file_delete">File Deleted</option>
          <option value="folder_create">Folder Created</option>
          <option value="share_create">Share Created</option>
          <option value="share_revoke">Share Revoked</option>
        </select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-[#BDBDBD]">
          <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0] mr-2" />
          Loading activity log...
        </div>
      ) : filteredLogs.length === 0 ? (
        <EmptyState icon={ActivityIcon} title="No activity recorded" description="System activity logs will appear here." />
      ) : (
        <div className="neu-table-container">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs neu-table">
              <thead>
                <tr>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Action</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">User</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Resource</th>
                  <th className="px-3.5 py-2.5 uppercase tracking-wider">Date</th>
                  <th className="px-3.5 py-2.5 text-right uppercase tracking-wider">Time</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => {
                  const label = actionLabels[log.action] || log.action;
                  const dateObj = new Date(log.created_at);

                  return (
                    <tr key={log.id}>
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex items-center rounded-full bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2.5 py-0.5 text-[10px] font-medium text-[#00E5F0]">
                          {label}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-white">{log.user_name}</td>
                      <td className="px-3.5 py-2.5 text-[#BDBDBD] max-w-xs truncate">{log.resource_name || '—'}</td>
                      <td className="px-3.5 py-2.5 text-[#BDBDBD] whitespace-nowrap">{formatDate(log.created_at)}</td>
                      <td className="px-3.5 py-2.5 text-right text-[#BDBDBD] font-mono whitespace-nowrap">
                        {dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
