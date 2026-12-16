import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAdmin } from '@/hooks/useAdmin';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getProfile, updateProfile, uploadAvatar, getStorageQuota } from '@/services/profileService';
import { Header } from '@/components/Header';
import { ProfileSkeleton } from '@/components/LoadingSkeleton';
import { formatBytes, formatDate } from '@/utils';
import { Camera, Loader2, HardDrive, User, Calendar, Mail, Key, ShieldCheck, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { useAppLayout } from '@/layouts/AppLayout';

export default function ProfilePage() {
  const { user, signOut, updatePassword, updateEmail } = useAuth();
  const { isAdmin } = useAdmin();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sidebarOpen, toggleSidebar } = useAppLayout();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');

  const [changingPassword, setChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [changingEmail, setChangingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);

  const { data: profile, isLoading: loadingProfile } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: () => getProfile(user!.id),
    enabled: !!user,
  });

  useEffect(() => {
    if (profile && !editing) {
      setFullName(profile.full_name || '');
      setUsername(profile.username || '');
      setBio(profile.bio || '');
    }
  }, [profile, editing]);

  const { data: quota } = useQuery({
    queryKey: ['storageQuota', user?.id],
    queryFn: () => getStorageQuota(user!.id),
    enabled: !!user,
  });

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    try {
      const url = await uploadAvatar(user.id, file);
      await updateProfile(user.id, { avatar_url: url });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.success('Profile photo updated');
    } catch {
      toast.error('Failed to upload photo');
    }
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await updateProfile(user.id, { full_name: fullName, username, bio });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      setEditing(false);
      toast.success('Profile updated');
    } catch {
      toast.error('Failed to update profile');
    }
    setSaving(false);
  };

  const handlePasswordChange = async () => {
    if (newPassword !== confirmNewPassword) {
      toast.error('Passwords do not match');
      return;
    }
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    setPasswordLoading(true);
    const { error } = await updatePassword(newPassword);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Password updated successfully');
      setChangingPassword(false);
      setNewPassword('');
      setConfirmNewPassword('');
    }
    setPasswordLoading(false);
  };

  const handleEmailChange = async () => {
    if (!newEmail || !newEmail.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }
    setEmailLoading(true);
    const { error } = await updateEmail(newEmail);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Email update request sent');
      setChangingEmail(false);
      setNewEmail('');
    }
    setEmailLoading(false);
  };

  const usedPercent = quota ? Math.min((quota.used_bytes / quota.quota_bytes) * 100, 100) : 0;

  if (loadingProfile) {
    return (
      <div className="flex flex-col">
        <Header title="Profile" onLogoClick={toggleSidebar} sidebarOpen={sidebarOpen} />
        <ProfileSkeleton />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-black">
      <Header title="Profile" onLogoClick={toggleSidebar} sidebarOpen={sidebarOpen} />
      <div className="mx-auto w-full max-w-lg p-3 md:p-5 space-y-4">
        {/* Avatar */}
        <div className="flex items-center gap-4 bg-[#0D0D0D] border border-[#252525] p-4 rounded-xl">
          <div className="relative">
            <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-black border border-[#252525]">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
              ) : (
                <User className="h-7 w-7 text-[#00E5F0]" />
              )}
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#00E5F0] text-black hover:bg-[#33ECF5] cursor-pointer"
              aria-label="Change photo"
            >
              <Camera className="h-3 w-3" />
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">{profile?.full_name || 'User'}</h2>
            <p className="hidden md:block text-xs text-[#BDBDBD] truncate">{user?.email}</p>
          </div>
        </div>

        {/* Admin Dashboard Access */}
        {isAdmin && (
          <button
            onClick={() => navigate('/admin')}
            className="flex w-full items-center justify-between gap-3 rounded-xl bg-[#0D0D0D] border border-[#00E5F0] p-3.5 text-xs font-semibold text-[#00E5F0] hover:bg-[#00E5F0]/10 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#00E5F0]" />
              <span>Admin Dashboard</span>
            </div>
            <span>&rarr;</span>
          </button>
        )}

        {/* Profile fields */}
        <div className="space-y-3 rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">Full Name</label>
            <input
              value={fullName}
              onChange={(e) => { setFullName(e.target.value); setEditing(true); }}
              className="w-full rounded-lg neu-input px-3 py-2 text-[13px]"
            />
          </div>

          <div className="hidden md:block">
            <label className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">Username</label>
            <input
              value={username}
              onChange={(e) => { setUsername(e.target.value); setEditing(true); }}
              className="w-full rounded-lg neu-input px-3 py-2 text-[13px]"
            />
          </div>

          <div className="hidden md:block">
            <label className="mb-1 block text-[11px] font-medium text-[#BDBDBD] uppercase tracking-wider">Bio</label>
            <textarea
              value={bio}
              onChange={(e) => { setBio(e.target.value); setEditing(true); }}
              rows={3}
              className="w-full resize-none rounded-lg neu-input px-3 py-2 text-[13px]"
            />
          </div>

          {editing && (
            <div className="flex gap-2.5 pt-1">
              <button onClick={() => { setEditing(false); setFullName(profile?.full_name || ''); setUsername(profile?.username || ''); setBio(profile?.bio || ''); }} className="flex-1 rounded-lg neu-btn px-3 py-2 text-xs font-medium cursor-pointer">Cancel</button>
              <button onClick={handleSave} disabled={saving} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-3 py-2 text-xs disabled:opacity-60">
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-1 text-[11px] text-[#BDBDBD]">
            <Calendar className="h-3.5 w-3.5" />
            Joined {profile?.created_at ? formatDate(profile.created_at) : 'Unknown'}
          </div>
        </div>

        {/* Storage */}
        {quota && (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[#00E5F0]" />
                <span className="text-xs font-semibold text-white">Storage Quota</span>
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

        {/* Account Email */}
        <div className="hidden md:block rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Mail className="h-4 w-4 text-[#00E5F0]" />
            <h3 className="text-xs font-semibold text-white">Account Email</h3>
          </div>
          {changingEmail ? (
            <div className="space-y-2.5">
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="New login email"
                className="w-full rounded-lg neu-input px-3 py-2 text-[13px]"
              />
              <div className="flex gap-2.5">
                <button onClick={() => setChangingEmail(false)} className="flex-1 rounded-lg neu-btn px-3 py-2 text-xs font-medium cursor-pointer">Cancel</button>
                <button onClick={handleEmailChange} disabled={emailLoading} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-3 py-2 text-xs disabled:opacity-60">
                  {emailLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Update Email
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#BDBDBD]">{user?.email}</span>
              <button onClick={() => setChangingEmail(true)} className="rounded-lg neu-btn px-3 py-1.5 text-xs font-medium cursor-pointer">Change Email</button>
            </div>
          )}
        </div>

        {/* Security & Password */}
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Key className="h-4 w-4 text-[#00E5F0]" />
            <h3 className="text-xs font-semibold text-white">Security & Password</h3>
          </div>
          {changingPassword ? (
            <div className="space-y-2.5">
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" className="w-full rounded-lg neu-input px-3 py-2 text-[13px]" />
              <input type="password" value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)} placeholder="Confirm new password" className="w-full rounded-lg neu-input px-3 py-2 text-[13px]" />
              <div className="flex gap-2.5">
                <button onClick={() => setChangingPassword(false)} className="flex-1 rounded-lg neu-btn px-3 py-2 text-xs font-medium cursor-pointer">Cancel</button>
                <button onClick={handlePasswordChange} disabled={passwordLoading} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-3 py-2 text-xs disabled:opacity-60">
                  {passwordLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Update Password
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setChangingPassword(true)} className="rounded-lg neu-btn px-3 py-1.5 text-xs font-medium cursor-pointer">Change Password</button>
          )}
        </div>

        {/* Mobile Sign Out Button */}
        <div className="block md:hidden">
          <button
            onClick={async () => {
              await signOut();
              navigate('/login', { replace: true });
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D0D0D] border border-red-500/40 p-3 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
