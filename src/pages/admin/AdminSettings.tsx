import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSystemSettings, updateGlobalDefaultQuota, updatePdfFooterText } from '@/services/adminService';
import { Settings, Shield, HardDrive, Users, Link2, Save, Loader2, Info, FileText } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminSettings() {
  const queryClient = useQueryClient();

  const [defaultQuotaInputGB, setDefaultQuotaInputGB] = useState('10');
  const [pdfFooterTextInput, setPdfFooterTextInput] = useState('TripO Offical');
  const [savingSettings, setSavingSettings] = useState(false);

  const { data: settings, isLoading } = useQuery({
    queryKey: ['adminSystemSettings'],
    queryFn: getSystemSettings,
  });

  useEffect(() => {
    if (settings?.default_quota_bytes) {
      setDefaultQuotaInputGB(String(Math.round((settings.default_quota_bytes / (1024 * 1024 * 1024)) * 10) / 10));
    }
    if (settings?.pdf_footer_text) {
      setPdfFooterTextInput(settings.pdf_footer_text);
    }
  }, [settings]);

  const handleSaveGeneral = async () => {
    const gbVal = parseFloat(defaultQuotaInputGB);
    if (isNaN(gbVal) || gbVal <= 0) {
      toast.error('Please enter a valid positive quota in GB');
      return;
    }

    setSavingSettings(true);
    try {
      const quotaBytes = Math.round(gbVal * 1024 * 1024 * 1024);
      await updateGlobalDefaultQuota(quotaBytes, 'new');
      await updatePdfFooterText(pdfFooterTextInput || 'TripO Offical');
      queryClient.invalidateQueries({ queryKey: ['adminSystemSettings'] });
      queryClient.invalidateQueries({ queryKey: ['adminStorageUsers'] });
      toast.success('Admin system settings & PDF template saved successfully');
    } catch {
      toast.error('Failed to save admin settings');
    }
    setSavingSettings(false);
  };

  return (
    <div className="p-3 md:p-6 space-y-4">
      <h1 className="text-base font-semibold text-white">Admin Settings</h1>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-[#BDBDBD]">
          <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0] mr-2" />
          Loading admin settings...
        </div>
      ) : (
        <div className="space-y-4 max-w-4xl">
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white border-b border-[#252525] pb-2">General</h2>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-lg bg-black border border-[#252525] p-3 space-y-0.5">
                <span className="text-[11px] text-[#BDBDBD]">Application Name</span>
                <p className="font-medium text-white">DM Cloud Platform</p>
              </div>
              <div className="rounded-lg bg-black border border-[#252525] p-3 space-y-0.5">
                <span className="text-[11px] text-[#BDBDBD]">Admin Panel Version</span>
                <p className="font-medium text-white">v2.4.0-Enterprise</p>
              </div>
              <div className="rounded-lg bg-black border border-[#252525] p-3 space-y-0.5">
                <span className="text-[11px] text-[#BDBDBD]">Backend Provider</span>
                <p className="font-medium text-white">Supabase PostgREST + Realtime</p>
              </div>
              <div className="rounded-lg bg-black border border-[#252525] p-3 space-y-0.5">
                <span className="text-[11px] text-[#BDBDBD]">Authorization Guard</span>
                <p className="font-medium text-[#00E5F0]">Database-Backed (RLS + RPC)</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white border-b border-[#252525] pb-2">PDF Document Template</h2>
            <div className="space-y-1.5 text-xs">
              <label className="text-xs font-medium text-[#BDBDBD]">Official PDF Footer Text</label>
              <input
                type="text"
                value={pdfFooterTextInput}
                onChange={(e) => setPdfFooterTextInput(e.target.value)}
                placeholder="TripO Offical"
                className="w-full max-w-md rounded-lg neu-input px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white border-b border-[#252525] pb-2">User Management</h2>
            <div className="space-y-1.5 text-xs">
              <label className="text-xs font-medium text-[#BDBDBD]">Default User Storage Quota (GB)</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={defaultQuotaInputGB}
                  onChange={(e) => setDefaultQuotaInputGB(e.target.value)}
                  className="w-32 rounded-lg neu-input px-3 py-1.5 text-xs"
                />
                <span className="text-xs text-[#BDBDBD]">GB</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white border-b border-[#252525] pb-2">Storage</h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Max Upload File Size</span>
                <span className="font-medium text-white">5.0 GB per file</span>
              </div>
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Trash Retention Period</span>
                <span className="font-medium text-white">30 Days</span>
              </div>
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Supported MIME Types</span>
                <span className="font-medium text-white">All (Documents, Images, Audio, Video, Archives)</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white border-b border-[#252525] pb-2">Sharing</h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Public Share Links Allowed</span>
                <span className="font-medium text-[#00E5F0]">Enabled</span>
              </div>
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Password Protection Option</span>
                <span className="font-medium text-[#00E5F0]">Enabled</span>
              </div>
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Admin Override Revocation</span>
                <span className="font-medium text-[#00E5F0]">Instant Database Invalidation</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white border-b border-[#252525] pb-2">Security</h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Admin Verification Mode</span>
                <span className="font-medium text-white">admin_users table + SECURITY DEFINER RPC</span>
              </div>
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Row Level Security (RLS)</span>
                <span className="font-medium text-[#00E5F0]">Enforced on all tables</span>
              </div>
              <div className="flex justify-between items-center bg-black border border-[#252525] px-3 py-2 rounded-lg">
                <span className="text-[#BDBDBD]">Unauthorized Route Guarding</span>
                <span className="font-medium text-white">Access Denied View</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              onClick={handleSaveGeneral}
              disabled={savingSettings}
              className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-4 py-2 text-xs disabled:opacity-60 cursor-pointer"
            >
              {savingSettings ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Admin Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
