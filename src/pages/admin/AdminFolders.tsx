import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthProvider';
import { getAdminFolders, createAdminFolder, deleteAdminFolder } from '@/services/adminService';
import type { AdminFolderItem } from '@/services/adminService';
import { formatDate } from '@/utils';
import { Folder, Plus, Search, Trash2, Loader2, X, HardDrive } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminFolders() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [validationError, setValidationError] = useState('');

  const { data: folders = [], isLoading } = useQuery({
    queryKey: ['adminFolders'],
    queryFn: getAdminFolders,
  });

  const createMutation = useMutation({
    mutationFn: (name: string) => createAdminFolder(user!.id, name),
    onSuccess: (newFolder) => {
      queryClient.invalidateQueries({ queryKey: ['adminFolders'] });
      toast.success(`Folder "${newFolder.name}" created successfully`);
      closeModal();
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Unable to create folder. Please try again.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAdminFolder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminFolders'] });
      toast.success('Folder deleted successfully');
    },
    onError: () => {
      toast.error('Unable to delete folder. Permission denied.');
    },
  });

  const openCreateModal = () => {
    setFolderName('');
    setValidationError('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFolderName('');
    setValidationError('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = folderName.trim();
    
    // 1. Empty check
    if (!trimmed) {
      setValidationError('Folder name cannot be empty');
      return;
    }

    // 2. Invalid character check
    const invalidCharsRegex = /[\\/:*?"<>|]/;
    if (invalidCharsRegex.test(trimmed)) {
      setValidationError('Folder name contains invalid characters (\\ / : * ? " < > |)');
      return;
    }

    // 3. Duplicate check
    const duplicate = folders.find(
      (f) => f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setValidationError('A folder with this name already exists');
      return;
    }

    if (!user) {
      toast.error('Authentication required');
      return;
    }

    createMutation.mutate(trimmed);
  };

  const filteredFolders = folders.filter((f) =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    f.owner_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-3 md:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="text-base font-semibold text-white">Folder</h1>

        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-3.5 py-2 text-xs shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Create Folder</span>
        </button>
      </div>

      {isLoading ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center text-xs text-[#BDBDBD] flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-[#00E5F0]" />
          Loading folders...
        </div>
      ) : folders.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[240px]">
          <Folder className="mb-2.5 h-7 w-7 text-[#00E5F0]" />
          <h2 className="text-sm font-semibold text-white">No folders created yet</h2>
          <p className="mt-1 text-xs text-[#BDBDBD] max-w-sm">
            Folders created by the administrator will appear here.
          </p>
          <button
            onClick={openCreateModal}
            className="mt-4 flex items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Folder</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search folders..."
              className="w-full rounded-lg neu-input py-1.5 pl-9 pr-3 text-xs"
            />
          </div>

          <div className="neu-table-container">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs neu-table">
                <thead>
                  <tr>
                    <th className="px-4 py-2.5 uppercase tracking-wider">Folder Name</th>
                    <th className="px-4 py-2.5 uppercase tracking-wider">Created By</th>
                    <th className="px-4 py-2.5 uppercase tracking-wider">Storage Path</th>
                    <th className="px-4 py-2.5 uppercase tracking-wider">Created Date</th>
                    <th className="px-4 py-2.5 text-right uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFolders.map((f: AdminFolderItem) => (
                    <tr key={f.id}>
                      <td className="px-4 py-2.5 font-medium text-white">
                        <div className="flex items-center gap-2">
                          <Folder className="h-4 w-4 text-[#00E5F0]" />
                          <span>{f.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[#BDBDBD]">{f.owner_name}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#BDBDBD]">
                        <div className="flex items-center gap-1.5">
                          <HardDrive className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
                          <span className="truncate max-w-xs">{f.storage_path}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-[#BDBDBD]">{formatDate(f.created_at)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          onClick={() => {
                            if (confirm(`Delete folder "${f.name}"?`)) {
                              deleteMutation.mutate(f.id);
                            }
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-black border border-[#252525] hover:border-red-500/60 text-red-400 cursor-pointer"
                          title="Delete Folder"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl neu-modal p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#252525] mb-4">
              <h2 className="text-sm font-semibold text-white">Create Folder</h2>
              <button
                onClick={closeModal}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD] mb-1">
                  Folder Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={folderName}
                  onChange={(e) => {
                    setFolderName(e.target.value);
                    if (validationError) setValidationError('');
                  }}
                  placeholder="e.g. Financial Reports"
                  className="w-full rounded-lg neu-input py-2 px-3 text-[13px]"
                  autoFocus
                />
                {validationError && (
                  <p className="mt-1 text-xs text-red-400">{validationError}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#252525]">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg neu-btn px-3.5 py-1.5 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-4 py-1.5 text-xs disabled:opacity-60"
                >
                  {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Create Folder</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
