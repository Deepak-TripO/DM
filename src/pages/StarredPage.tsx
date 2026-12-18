import { useAuth } from '@/features/auth/AuthProvider';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getStarredFiles, toggleStarFile } from '@/services/fileService';
import { getStarredFolders, toggleStarFolder } from '@/services/folderService';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { FileCardSkeleton } from '@/components/LoadingSkeleton';
import { FileIcon } from '@/components/FileIcon';
import { formatBytes, formatRelativeTime } from '@/utils';
import { Star, Folder, StarOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAppLayout } from '@/layouts/AppLayout';

export default function StarredPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sidebarOpen, toggleSidebar } = useAppLayout();

  const { data: files = [], isLoading: loadingFiles } = useQuery({
    queryKey: ['starredFiles', user?.id],
    queryFn: () => getStarredFiles(user!.id),
    enabled: !!user,
  });

  const { data: folders = [], isLoading: loadingFolders } = useQuery({
    queryKey: ['starredFolders', user?.id],
    queryFn: () => getStarredFolders(user!.id),
    enabled: !!user,
  });

  const unstarFile = async (fileId: string) => {
    await toggleStarFile(fileId, false);
    queryClient.invalidateQueries({ queryKey: ['starredFiles'] });
    toast.success('Removed from starred');
  };

  const unstarFolder = async (folderId: string) => {
    await toggleStarFolder(folderId, false);
    queryClient.invalidateQueries({ queryKey: ['starredFolders'] });
    toast.success('Removed from starred');
  };

  const isLoading = loadingFiles || loadingFolders;
  const isEmpty = !isLoading && files.length === 0 && folders.length === 0;

  return (
    <div className="flex flex-col">
      <Header title="Starred" onLogoClick={toggleSidebar} sidebarOpen={sidebarOpen} />
      <div className="p-3.5 md:p-5">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <FileCardSkeleton key={i} />)}
          </div>
        ) : isEmpty ? (
          <EmptyState icon={Star} title="No starred items" description="Star files and folders for quick access." />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {folders.map((folder) => (
              <div key={folder.id} className="group relative rounded-xl neu-card p-3 transition-colors hover:border-[var(--color-primary)]">
                <button onClick={() => navigate(`/files?folder=${folder.id}`)} className="w-full text-left cursor-pointer">
                  <div className="mb-2.5 flex h-24 items-center justify-center rounded-lg neu-pressed">
                    <Folder className="h-9 w-9 text-[var(--color-primary)]" />
                  </div>
                  <p className="truncate text-xs font-medium text-[var(--color-text-primary)]">{folder.name}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">Folder</p>
                </button>
                <button
                  onClick={() => unstarFolder(folder.id)}
                  className="absolute right-2.5 top-2.5 rounded-lg p-1.5 neu-circle opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  aria-label="Unstar folder"
                >
                  <StarOff className="h-3.5 w-3.5 text-amber-400" />
                </button>
              </div>
            ))}
            {files.map((file) => (
              <div key={file.id} className="group relative rounded-xl neu-card p-3 transition-colors hover:border-[var(--color-primary)]">
                <button onClick={() => navigate(`/files?preview=${file.id}`)} className="w-full text-left cursor-pointer">
                  <div className="mb-2.5 flex h-24 items-center justify-center rounded-lg neu-pressed">
                    <FileIcon extension={file.extension} size="lg" />
                  </div>
                  <p className="truncate text-xs font-medium text-[var(--color-text-primary)]">{file.name}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">{formatBytes(file.size_bytes)}</p>
                </button>
                <button
                  onClick={() => unstarFile(file.id)}
                  className="absolute right-2.5 top-2.5 rounded-lg p-1.5 neu-circle opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  aria-label="Unstar file"
                >
                  <StarOff className="h-3.5 w-3.5 text-amber-400" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
