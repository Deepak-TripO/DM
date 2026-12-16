import { useState, useCallback, useEffect } from 'react';
import { useSearchParams, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAdmin } from '@/hooks/useAdmin';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getFiles, getFileById, renameFile, toggleStarFile, softDeleteFile, getSignedUrl, downloadFile, subscribeToFilesChange } from '@/services/fileService';
import { getFolders, createFolder, renameFolder, toggleStarFolder, softDeleteFolder, getFolderBreadcrumbs, getFolderById } from '@/services/folderService';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { FileCardSkeleton } from '@/components/LoadingSkeleton';
import { FileIcon } from '@/components/FileIcon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { UploadDialog } from '@/features/files/UploadDialog';
import { ShareDialog } from '@/features/sharing/ShareDialog';
import { FilePreviewModal } from '@/features/files/preview/FilePreviewModal';
import { formatBytes, formatRelativeTime, getFileNameWithoutExtension, generateFallbackDataUrl } from '@/utils';
import {
  FolderPlus, Grid3X3, List, ChevronRight, Folder,
  MoreVertical, Eye, Download, Pencil, Share2, Star, Trash2, StarOff,
  SortAsc, ExternalLink, ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import type { FileItem, FolderItem, SortField, SortDirection } from '@/types';
import { useAppLayout } from '@/layouts/AppLayout';

const SORT_OPTIONS = [
  { label: 'Newest', field: 'created_at' as SortField, direction: 'desc' as SortDirection },
  { label: 'Oldest', field: 'created_at' as SortField, direction: 'asc' as SortDirection },
  { label: 'Name A-Z', field: 'name' as SortField, direction: 'asc' as SortDirection },
  { label: 'Name Z-A', field: 'name' as SortField, direction: 'desc' as SortDirection },
  { label: 'Largest', field: 'size_bytes' as SortField, direction: 'desc' as SortDirection },
  { label: 'Smallest', field: 'size_bytes' as SortField, direction: 'asc' as SortDirection },
  { label: 'Type', field: 'extension' as SortField, direction: 'asc' as SortDirection },
];

const FILTER_OPTIONS: { label: string; value: string }[] = [
  { label: 'All', value: '' },
  { label: 'Files', value: 'files' },
  { label: 'Image', value: 'image' },
  { label: 'Video', value: 'video' },
  { label: 'Audio', value: 'audio' },
];

export default function FilesPage() {
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sidebarOpen, toggleSidebar } = useAppLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeParams = useParams<{ folderId?: string }>();

  const folderId = routeParams.folderId || searchParams.get('folder') || null;
  const searchQuery = searchParams.get('search') || '';
  const previewFileId = searchParams.get('preview');

  const { data: currentFolder, isLoading: loadingCurrentFolder } = useQuery({
    queryKey: ['currentFolder', user?.id, folderId],
    queryFn: () => getFolderById(folderId!, user!.id),
    enabled: !!user && !!folderId,
  });

  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    return (localStorage.getItem('dm-view-mode') as 'grid' | 'list') || 'grid';
  });
  const [sortIndex, setSortIndex] = useState(0);
  const [filterCategory, setFilterCategory] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [activeMenu, setActiveMenu] = useState<{ item: FileItem | FolderItem; type: 'file' | 'folder' } | null>(null);
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 });
  const [renameItem, setRenameItem] = useState<{ id: string; name: string; type: 'file' | 'folder' } | null>(null);
  const [deleteItem, setDeleteItem] = useState<{ id: string; name: string; type: 'file' | 'folder' } | null>(null);
  const [shareTarget, setShareTarget] = useState<{ id: string; name: string; type: 'file' | 'folder' } | null>(null);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const sort = SORT_OPTIONS[sortIndex];

  const { data: files = [], isLoading: loadingFiles } = useQuery({
    queryKey: ['files', user?.id, folderId, sort.field, sort.direction, searchQuery, filterCategory],
    queryFn: () => getFiles(user!.id, folderId, {
      sortField: sort.field,
      sortDirection: sort.direction,
      search: searchQuery,
      category: filterCategory,
    }),
    enabled: !!user,
  });

  const { data: folders = [], isLoading: loadingFolders } = useQuery({
    queryKey: ['folders', user?.id, folderId],
    queryFn: () => getFolders(user!.id, folderId),
    enabled: !!user,
  });

  const { data: breadcrumbs = [] } = useQuery({
    queryKey: ['breadcrumbs', folderId],
    queryFn: () => getFolderBreadcrumbs(folderId!),
    enabled: !!folderId,
  });

  const previewFileFromList = previewFileId ? files.find((f) => f.id === previewFileId) : null;

  const { data: fetchedPreviewFile } = useQuery({
    queryKey: ['file', previewFileId],
    queryFn: () => getFileById(previewFileId!),
    enabled: !!previewFileId && !previewFileFromList,
  });

  const previewFile = previewFileFromList || fetchedPreviewFile || null;

  useEffect(() => {
    const unsubscribe = subscribeToFilesChange(() => {
      queryClient.invalidateQueries({ queryKey: ['files'] });
    });
    return () => unsubscribe();
  }, [queryClient]);

  const createFolderMutation = useMutation({
    mutationFn: () => createFolder(user!.id, newFolderName.trim(), folderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      setCreateFolderOpen(false);
      setNewFolderName('');
      toast.success('Folder created');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleView = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    localStorage.setItem('dm-view-mode', mode);
  };

  const openFolder = (id: string) => {
    navigate(`/folders/${id}`);
  };

  const goBackToFolders = () => {
    navigate('/files');
  };

  const openPreview = (fileId: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('preview', fileId);
    setSearchParams(params);
  };

  const closePreview = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('preview');
    setSearchParams(params);
  };

  const handleSearch = useCallback((query: string) => {
    const params = new URLSearchParams(searchParams);
    if (query) {
      params.set('search', query);
    } else {
      params.delete('search');
    }
    setSearchParams(params);
  }, [searchParams, setSearchParams]);

  const handleItemAction = async (action: string) => {
    if (!activeMenu) return;
    const { item, type } = activeMenu;
    setActiveMenu(null);

    switch (action) {
      case 'open':
        if (type === 'folder') openFolder(item.id);
        else openPreview(item.id);
        break;

      case 'preview':
        if (type === 'file') openPreview(item.id);
        break;

      case 'download': {
        if (type === 'file') {
          try {
            const fileItem = item as FileItem;
            let blob: Blob | null = null;
            if (fileItem.storage_path) {
              try {
                blob = await downloadFile(fileItem.storage_path);
              } catch {}
            }

            if (!blob) {
              const fallbackUrl = (fileItem.metadata?.preview_url || fileItem.metadata?.data_url) as string | undefined;
              const downloadUrl = fallbackUrl || generateFallbackDataUrl(fileItem.name, fileItem.extension, fileItem.size_bytes, fileItem.updated_at);
              try {
                const res = await fetch(downloadUrl);
                if (res.ok) blob = await res.blob();
              } catch {}
            }

            if (!blob) {
              const generatedUrl = generateFallbackDataUrl(fileItem.name, fileItem.extension, fileItem.size_bytes, fileItem.updated_at);
              const res = await fetch(generatedUrl);
              blob = await res.blob();
            }

            const blobUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = fileItem.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
            toast.success('Download started');
          } catch {
            toast.error('Failed to download file');
          }
        }
        break;
      }

      case 'share':
        setShareTarget({ id: item.id, name: item.name, type });
        break;

      case 'rename':
        setRenameItem({
          id: item.id,
          name: type === 'file' ? getFileNameWithoutExtension(item.name) : item.name,
          type,
        });
        break;

      case 'star':
        try {
          if (type === 'file') {
            await toggleStarFile(item.id, !item.is_starred);
            queryClient.invalidateQueries({ queryKey: ['files'] });
          } else {
            await toggleStarFolder(item.id, !item.is_starred);
            queryClient.invalidateQueries({ queryKey: ['folders'] });
          }
          toast.success(item.is_starred ? 'Removed from starred' : 'Added to starred');
        } catch {
          toast.error('Failed to update starred status');
        }
        break;

      case 'delete':
        setDeleteItem({ id: item.id, name: item.name, type });
        break;
    }
  };

  const handleRename = async () => {
    if (!renameItem) return;
    try {
      if (renameItem.type === 'file') {
        const file = files.find((f) => f.id === renameItem.id);
        const ext = file?.extension ? `.${file.extension}` : '';
        await renameFile(renameItem.id, renameItem.name + ext);
      } else {
        await renameFolder(renameItem.id, renameItem.name);
      }
      queryClient.invalidateQueries({ queryKey: ['files'] });
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      setRenameItem(null);
      toast.success('Renamed successfully');
    } catch {
      toast.error('Failed to rename');
    }
  };

  const handleDelete = async () => {
    if (!deleteItem) return;
    try {
      if (deleteItem.type === 'file') {
        await softDeleteFile(deleteItem.id);
      } else {
        await softDeleteFolder(deleteItem.id);
      }
      queryClient.invalidateQueries({ queryKey: ['files'] });
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      setDeleteItem(null);
      toast.success('Moved to trash');
    } catch {
      toast.error('Failed to delete');
    }
  };

  const showContextMenu = (e: React.MouseEvent, item: FileItem | FolderItem, type: 'file' | 'folder') => {
    e.preventDefault();
    e.stopPropagation();
    setActiveMenu({ item, type });
    setMenuPos({ x: e.clientX, y: e.clientY });
  };

  const isLoading = loadingFiles || loadingFolders;
  const isEmpty = !isLoading && folders.length === 0 && files.length === 0;

  return (
    <div className="flex flex-col min-h-screen bg-black">
      <Header
        title={folderId ? (currentFolder?.name || 'Folder') : 'My Files'}
        onUploadClick={() => setUploadOpen(true)}
        onSearch={handleSearch}
        onLogoClick={toggleSidebar}
        sidebarOpen={sidebarOpen}
      />

      <div className="p-3 md:p-5 space-y-3.5">
        {/* Navigation & Breadcrumbs */}
        <div className="flex items-center gap-2 flex-wrap">
          {folderId && (
            <button
              onClick={goBackToFolders}
              className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#00E5F0] px-3 py-1.5 text-xs font-medium text-[#00E5F0] hover:bg-[#00E5F0]/10 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          )}

          <div className="flex items-center gap-1 text-xs">
            <button
              onClick={goBackToFolders}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${!folderId ? 'bg-[#00E5F0]/15 text-[#00E5F0] border border-[#00E5F0]' : 'bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:text-white'}`}
            >
              My Files
            </button>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.id} className="flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-[#8A8A8A]" />
                <button
                  onClick={() => openFolder(crumb.id)}
                  className="rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* Category Filter */}
            <div className="flex flex-wrap gap-1">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setFilterCategory(opt.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    filterCategory === opt.value
                      ? 'bg-[#00E5F0] text-black font-semibold'
                      : 'bg-[#0D0D0D] border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Sort */}
            <div className="relative">
              <button
                onClick={() => setSortMenuOpen(!sortMenuOpen)}
                className="flex items-center gap-1.5 rounded-lg bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] px-2.5 py-1.5 text-xs font-medium text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <SortAsc className="h-3.5 w-3.5 text-[#00E5F0]" />
                {sort.label}
              </button>
              {sortMenuOpen && (
                <div className="absolute right-0 top-full z-20 mt-1.5 w-36 rounded-lg bg-[#0D0D0D] border border-[#252525] p-1">
                  {SORT_OPTIONS.map((opt, i) => (
                    <button
                      key={i}
                      onClick={() => { setSortIndex(i); setSortMenuOpen(false); }}
                      className={`w-full rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                        i === sortIndex ? 'bg-[#00E5F0]/15 text-[#00E5F0]' : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* View toggle */}
            <div className="flex rounded-lg bg-[#0D0D0D] border border-[#252525] p-0.5 gap-0.5">
              <button
                onClick={() => toggleView('grid')}
                className={`rounded-md p-1.5 transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-[#00E5F0]/15 text-[#00E5F0]' : 'text-[#BDBDBD] hover:text-white'}`}
                aria-label="Grid view"
              >
                <Grid3X3 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => toggleView('list')}
                className={`rounded-md p-1.5 transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-[#00E5F0]/15 text-[#00E5F0]' : 'text-[#BDBDBD] hover:text-white'}`}
                aria-label="List view"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {folderId && !loadingCurrentFolder && !currentFolder ? (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[240px]">
            <Folder className="mb-2.5 h-7 w-7 text-red-400" />
            <h2 className="text-sm font-semibold text-white">Folder Not Found or Access Denied</h2>
            <p className="mt-1 text-xs text-[#BDBDBD] max-w-sm">
              This folder does not exist or you do not have permission to access it.
            </p>
            <button
              onClick={goBackToFolders}
              className="mt-4 flex items-center gap-1.5 rounded-lg neu-btn-primary px-4 py-2 text-xs cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to My Files</span>
            </button>
          </div>
        ) : isLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => <FileCardSkeleton key={i} />)}
          </div>
        ) : isEmpty ? (
          <EmptyState
            icon={Folder}
            title="No folders available"
            description="Upload a file to get started."
            action={
              <button
                onClick={() => setUploadOpen(true)}
                className="rounded-lg neu-btn-primary px-4 py-2 text-xs cursor-pointer"
              >
                Upload file
              </button>
            }
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {folders.map((folder) => (
              <div
                key={folder.id}
                className="group relative rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-3 transition-colors"
              >
                <button
                  onClick={() => openFolder(folder.id)}
                  className="w-full text-left cursor-pointer"
                >
                  <div className="mb-2 flex h-24 items-center justify-center rounded-lg bg-black border border-[#252525]">
                    <Folder className="h-10 w-10 text-[#00E5F0]" />
                  </div>
                  <p className="truncate text-xs font-medium text-white">{folder.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#BDBDBD]">{formatRelativeTime(folder.updated_at)}</p>
                </button>
                <button
                  onClick={(e) => showContextMenu(e, folder, 'folder')}
                  className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:text-[#00E5F0] opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  aria-label="Folder actions"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>
                {folder.is_starred && (
                  <Star className="absolute left-2.5 top-2.5 h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                )}
              </div>
            ))}

            {files.map((file) => (
              <div
                key={file.id}
                className="group relative rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-3 transition-colors"
              >
                <button
                  onClick={() => openPreview(file.id)}
                  className="w-full text-left cursor-pointer"
                >
                  <div className="mb-2 flex h-24 items-center justify-center rounded-lg bg-black border border-[#252525]">
                    <FileIcon extension={file.extension} size="lg" />
                  </div>
                  <p className="truncate text-xs font-medium text-white">{file.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#BDBDBD]">
                    {formatBytes(file.size_bytes)} &middot; {formatRelativeTime(file.updated_at)}
                  </p>
                </button>
                <button
                  onClick={(e) => showContextMenu(e, file, 'file')}
                  className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:text-[#00E5F0] opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  aria-label="File actions"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>
                {file.is_starred && (
                  <Star className="absolute left-2.5 top-2.5 h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-1.5 space-y-0.5">
            <div className="flex items-center gap-3 px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#BDBDBD] border-b border-[#252525]">
              <span className="w-6" />
              <span className="flex-1">Name</span>
              <span className="hidden w-20 md:block">Size</span>
              <span className="hidden w-28 md:block">Modified</span>
              <span className="w-7" />
            </div>
            {folders.map((folder) => (
              <div key={folder.id} className="group flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-[#00E5F0]/5">
                <button onClick={() => openFolder(folder.id)} className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer">
                  <Folder className="h-4 w-4 shrink-0 text-[#00E5F0]" />
                  <span className="flex-1 truncate text-xs font-medium text-white">
                    {folder.is_starred && <Star className="mr-1.5 inline h-3 w-3 fill-amber-400 text-amber-400" />}
                    {folder.name}
                  </span>
                  <span className="hidden w-20 text-[11px] text-[#BDBDBD] md:block">--</span>
                  <span className="hidden w-28 text-[11px] text-[#BDBDBD] md:block">{formatRelativeTime(folder.updated_at)}</span>
                </button>
                <button
                  onClick={(e) => showContextMenu(e, folder, 'folder')}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:text-[#00E5F0] opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  aria-label="Folder actions"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {files.map((file) => (
              <div
                key={file.id}
                className="group flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-[#00E5F0]/5"
              >
                <button onClick={() => openPreview(file.id)} className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer">
                  <FileIcon extension={file.extension} size="sm" />
                  <span className="flex-1 truncate text-xs font-medium text-white">
                    {file.is_starred && <Star className="mr-1.5 inline h-3 w-3 fill-amber-400 text-amber-400" />}
                    {file.name}
                  </span>
                  <span className="hidden w-20 text-[11px] text-[#BDBDBD] md:block">{formatBytes(file.size_bytes)}</span>
                  <span className="hidden w-28 text-[11px] text-[#BDBDBD] md:block">{formatRelativeTime(file.updated_at)}</span>
                </button>
                <button
                  onClick={(e) => showContextMenu(e, file, 'file')}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:text-[#00E5F0] opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  aria-label="File actions"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Context Menu */}
      {activeMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setActiveMenu(null)} />
          <div
            className="fixed z-50 w-48 rounded-xl bg-[#0D0D0D] border border-[#252525] p-1.5"
            style={{ left: Math.min(menuPos.x, window.innerWidth - 208), top: Math.min(menuPos.y, window.innerHeight - 280) }}
          >
            {((activeMenu.item as any).owner_id === user?.id || isAdmin
              ? activeMenu.type === 'file'
                ? [
                    { action: 'preview', icon: Eye, label: 'Preview' },
                    { action: 'download', icon: Download, label: 'Download' },
                    { action: 'share', icon: Share2, label: 'Share' },
                    { action: 'rename', icon: Pencil, label: 'Rename' },
                    { action: 'star', icon: activeMenu.item.is_starred ? StarOff : Star, label: activeMenu.item.is_starred ? 'Unstar' : 'Star' },
                    { action: 'delete', icon: Trash2, label: 'Move to trash', danger: true },
                  ]
                : [
                    { action: 'open', icon: ExternalLink, label: 'Open' },
                    { action: 'share', icon: Share2, label: 'Share' },
                    { action: 'rename', icon: Pencil, label: 'Rename' },
                    { action: 'star', icon: activeMenu.item.is_starred ? StarOff : Star, label: activeMenu.item.is_starred ? 'Unstar' : 'Star' },
                    { action: 'delete', icon: Trash2, label: 'Move to trash', danger: true },
                  ]
              : activeMenu.type === 'file'
              ? [
                  { action: 'preview', icon: Eye, label: 'Preview' },
                  { action: 'download', icon: Download, label: 'Download' },
                  { action: 'share', icon: Share2, label: 'Share' },
                ]
              : [
                  { action: 'open', icon: ExternalLink, label: 'Open' },
                  { action: 'share', icon: Share2, label: 'Share' },
                ]
            ).map(({ action, icon: Icon, label, danger }: any) => (
              <button
                key={action}
                onClick={() => handleItemAction(action)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  danger ? 'text-red-400 hover:bg-red-500/10' : 'text-[#BDBDBD] hover:text-[#00E5F0] hover:bg-[#00E5F0]/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Create Folder Dialog */}
      {createFolderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75" onClick={() => setCreateFolderOpen(false)} />
          <div className="relative w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">New Folder</h3>
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name"
              autoFocus
              className="mb-4 w-full rounded-lg neu-input px-3 py-2 text-[13px]"
              onKeyDown={(e) => e.key === 'Enter' && newFolderName.trim() && createFolderMutation.mutate()}
            />
            <div className="flex gap-2.5">
              <button
                onClick={() => setCreateFolderOpen(false)}
                className="flex-1 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() => createFolderMutation.mutate()}
                disabled={!newFolderName.trim() || createFolderMutation.isPending}
                className="flex-1 rounded-lg neu-btn-primary px-3.5 py-2 text-xs disabled:opacity-60"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Dialog */}
      {renameItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75" onClick={() => setRenameItem(null)} />
          <div className="relative w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Rename</h3>
            <input
              value={renameItem.name}
              onChange={(e) => setRenameItem({ ...renameItem, name: e.target.value })}
              autoFocus
              className="mb-4 w-full rounded-lg neu-input px-3 py-2 text-[13px]"
              onKeyDown={(e) => e.key === 'Enter' && handleRename()}
            />
            <div className="flex gap-2.5">
              <button onClick={() => setRenameItem(null)} className="flex-1 rounded-lg neu-btn px-3.5 py-2 text-xs font-medium">Cancel</button>
              <button onClick={handleRename} disabled={!renameItem.name.trim()} className="flex-1 rounded-lg neu-btn-primary px-3.5 py-2 text-xs disabled:opacity-60">Rename</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteItem}
        onClose={() => setDeleteItem(null)}
        onConfirm={handleDelete}
        title={`Delete ${deleteItem?.type || 'item'}?`}
        description={`"${deleteItem?.name}" will be moved to Trash.`}
        confirmLabel="Move to Trash"
      />

      {/* Upload Dialog */}
      <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} folderId={folderId} />

      {/* Share Dialog */}
      {shareTarget && (
        <ShareDialog
          open={!!shareTarget}
          onClose={() => setShareTarget(null)}
          item={shareTarget}
        />
      )}

      {/* Preview Modal */}
      {previewFile && (
        <FilePreviewModal file={previewFile} onClose={closePreview} />
      )}
    </div>
  );
}
