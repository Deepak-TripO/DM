import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAdminUsers,
  getSystemSettings,
  updateGlobalDefaultQuota,
  updateUserQuota,
  type AdminUserItem,
} from '@/services/adminService';
import { formatBytes } from '@/utils';
import { HardDrive, Loader2, Save, Users, Award, Edit, X } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminStorage() {
  const queryClient = useQueryClient();

  // Scope: 'new' | 'no_custom' | 'all'
  const [applyScope, setApplyScope] = useState<'new' | 'no_custom' | 'all'>('new');
  const [defaultQuotaGB, setDefaultQuotaGB] = useState('10');
  const [savingDefault, setSavingDefault] = useState(false);

  // Individual user edit state
  const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);
  const [userQuotaGBInput, setUserQuotaGBInput] = useState('');
  const [savingUserQuota, setSavingUserQuota] = useState(false);

  // Fetch users & settings
  const { data: users = [], isLoading: usersLoading } = useQuery({
    queryKey: ['adminStorageUsers'],
    queryFn: () => getAdminUsers({ sortBy: 'used_bytes', sortOrder: 'desc' }),
  });

  const { data: settings } = useQuery({
    queryKey: ['adminSystemSettings'],
    queryFn: getSystemSettings,
  });

  useEffect(() => {
    if (settings?.default_quota_bytes) {
      setDefaultQuotaGB(String(Math.round((settings.default_quota_bytes / (1024 * 1024 * 1024)) * 10) / 10));
    }
  }, [settings]);

  const totalUsed = users.reduce((sum, u) => sum + (u.used_bytes || 0), 0);
  const totalAllocated = users.reduce((sum, u) => sum + (u.quota_bytes || 0), 0);
  const availableStorage = Math.max(0, totalAllocated - totalUsed);
  const largestConsumers = [...users].sort((a, b) => b.used_bytes - a.used_bytes).slice(0, 5);

  const handleSaveDefault = async () => {
    const gbVal = parseFloat(defaultQuotaGB);
    if (isNaN(gbVal) || gbVal <= 0) {
      toast.error('Please enter a valid positive quota in GB');
      return;
    }

    const quotaBytes = Math.round(gbVal * 1024 * 1024 * 1024);
    setSavingDefault(true);

    try {
      await updateGlobalDefaultQuota(quotaBytes, applyScope);
      queryClient.invalidateQueries({ queryKey: ['adminStorageUsers'] });
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      queryClient.invalidateQueries({ queryKey: ['adminOverviewStats'] });
      queryClient.invalidateQueries({ queryKey: ['adminSystemSettings'] });
      toast.success(`Default quota updated to ${gbVal} GB (${applyScope.replace('_', ' ')})`);
    } catch {
      toast.error('Failed to update global default quota');
    }
    setSavingDefault(false);
  };

  const handleSaveUserQuota = async () => {
    if (!editingUser) return;
    const gbVal = parseFloat(userQuotaGBInput);
    if (isNaN(gbVal) || gbVal <= 0) {
      toast.error('Please enter a valid positive quota size in GB');
      return;
    }

    const quotaBytes = Math.round(gbVal * 1024 * 1024 * 1024);
    setSavingUserQuota(true);

    try {
      await updateUserQuota(editingUser.id, quotaBytes);
      queryClient.invalidateQueries({ queryKey: ['adminStorageUsers'] });
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      queryClient.invalidateQueries({ queryKey: ['adminOverviewStats'] });
      setEditingUser(null);
      toast.success(`Storage quota updated for ${editingUser.full_name || 'User'}`);
    } catch {
      toast.error('Failed to update user quota');
    }
    setSavingUserQuota(false);
  };

  const currentDefaultGB = settings?.default_quota_bytes
    ? Math.round((settings.default_quota_bytes / (1024 * 1024 * 1024)) * 10) / 10
    : 10;

  return (
    <div className="p-3 md:p-6 space-y-4">
      <h1 className="text-base font-semibold text-white">Storage Management</h1>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Total Allocated</span>
          <p className="text-base font-semibold text-white mt-0.5">{formatBytes(totalAllocated)}</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Storage Used</span>
          <p className="text-base font-semibold text-[#00E5F0] mt-0.5">{formatBytes(totalUsed)}</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Available</span>
          <p className="text-base font-semibold text-white mt-0.5">{formatBytes(availableStorage)}</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Users</span>
          <p className="text-base font-semibold text-white mt-0.5">{users.length}</p>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5 col-span-2 lg:col-span-1">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Default Quota</span>
          <p className="text-base font-semibold text-[#00E5F0] mt-0.5">{currentDefaultGB} GB</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white">Default User Storage</h2>

          <div className="rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs flex justify-between items-center">
            <span className="text-[#BDBDBD]">Current Default</span>
            <span className="font-semibold text-[#00E5F0]">{currentDefaultGB} GB</span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#BDBDBD]">New Default Quota (GB)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="1"
                min="1"
                value={defaultQuotaGB}
                onChange={(e) => setDefaultQuotaGB(e.target.value)}
                className="w-32 rounded-lg neu-input px-3 py-1.5 text-xs font-medium"
              />
              <span className="text-xs text-[#BDBDBD]">GB</span>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#252525] text-xs">
            <p className="font-medium text-[#BDBDBD]">Apply to:</p>
            {[
              { value: 'new' as const, label: 'New users only' },
              { value: 'no_custom' as const, label: 'Users without custom quotas' },
              { value: 'all' as const, label: 'All users' },
            ].map(({ value, label }) => (
              <label key={value} className="flex items-center gap-2 cursor-pointer text-white">
                <input
                  type="radio"
                  name="scope"
                  checked={applyScope === value}
                  onChange={() => setApplyScope(value)}
                  className="accent-[#00E5F0] h-3.5 w-3.5"
                />
                {label}
              </label>
            ))}
          </div>

          <button
            onClick={handleSaveDefault}
            disabled={savingDefault}
            className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-4 py-2 text-xs disabled:opacity-60"
          >
            {savingDefault ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Default
          </button>
        </div>

        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white">Largest Storage Consumers</h2>

          <div className="space-y-2 text-xs">
            {largestConsumers.map((u, i) => {
              const uPercent = Math.min(Math.round((u.used_bytes / Math.max(1, u.quota_bytes)) * 100), 100);

              return (
                <div key={u.id} className="flex items-center justify-between rounded-lg bg-black border border-[#252525] px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-semibold text-[#00E5F0]">#{i + 1}</span>
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{u.full_name || 'User'}</p>
                      <p className="text-[11px] text-[#BDBDBD]">{formatBytes(u.used_bytes)} / {formatBytes(u.quota_bytes)}</p>
                    </div>
                  </div>

                  <span className="font-semibold text-[#00E5F0]">{uPercent}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="neu-table-container">
        <div className="px-4 py-3 border-b border-[#252525]">
          <h2 className="text-sm font-semibold text-white">User Storage Allocations</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs neu-table">
            <thead>
              <tr>
                <th className="px-3.5 py-2.5 uppercase tracking-wider">User</th>
                <th className="px-3.5 py-2.5 uppercase tracking-wider">Used</th>
                <th className="px-3.5 py-2.5 uppercase tracking-wider">Quota</th>
                <th className="px-3.5 py-2.5 uppercase tracking-wider">Usage %</th>
                <th className="px-3.5 py-2.5 uppercase tracking-wider">Custom</th>
                <th className="px-3.5 py-2.5 text-right uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const percent = Math.min(Math.round((u.used_bytes / Math.max(1, u.quota_bytes)) * 1000) / 10, 100);

                return (
                  <tr key={u.id}>
                    <td className="px-3.5 py-2.5 font-medium text-white">{u.full_name || 'User'}</td>
                    <td className="px-3.5 py-2.5 text-[#BDBDBD]">{formatBytes(u.used_bytes)}</td>
                    <td className="px-3.5 py-2.5 font-medium text-white">{formatBytes(u.quota_bytes)}</td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 neu-progress-track">
                          <div className="h-full neu-progress-bar" style={{ width: `${percent}%` }} />
                        </div>
                        <span className="text-[11px] text-[#BDBDBD]">{percent}%</span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      {u.is_custom ? (
                        <span className="rounded-full bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-medium text-[#00E5F0]">
                          Yes
                        </span>
                      ) : (
                        <span className="text-[#BDBDBD] text-[11px]">Default</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <button
                        onClick={() => {
                          setEditingUser(u);
                          setUserQuotaGBInput(String(Math.round((u.quota_bytes / (1024 * 1024 * 1024)) * 10) / 10));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg neu-btn px-2.5 py-1 text-xs font-medium"
                      >
                        <Edit className="h-3 w-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {usersLoading && (
          <div className="py-8 text-center text-xs text-[#BDBDBD]">Loading storage table...</div>
        )}
      </div>

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75" onClick={() => setEditingUser(null)} />
          <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">Edit User Storage</h3>
              <button onClick={() => setEditingUser(null)} className="h-7 w-7 flex items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0] cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-[11px] text-[#BDBDBD]">User</span>
                <p className="font-semibold text-white text-sm">{editingUser.full_name || 'User'}</p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-black border border-[#252525] p-3">
                <div>
                  <span className="text-[11px] text-[#BDBDBD]">Used</span>
                  <p className="font-medium text-white">{formatBytes(editingUser.used_bytes)}</p>
                </div>
                <div>
                  <span className="text-[11px] text-[#BDBDBD]">Quota</span>
                  <p className="font-medium text-white">{formatBytes(editingUser.quota_bytes)}</p>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#BDBDBD]">New Quota (GB)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={userQuotaGBInput}
                    onChange={(e) => setUserQuotaGBInput(e.target.value)}
                    className="flex-1 rounded-lg neu-input px-3 py-1.5 text-xs"
                  />
                  <span className="text-xs text-[#BDBDBD]">GB</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2.5 border-t border-[#252525]">
              <button
                onClick={() => setEditingUser(null)}
                className="rounded-lg neu-btn px-3.5 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveUserQuota}
                disabled={savingUserQuota}
                className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-60"
              >
                {savingUserQuota && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
