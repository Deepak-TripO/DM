import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getProofFolders,
  createProofFolder,
  deleteProofFolder,
  type ProofFolder,
} from '@/services/proofService';
import {
  getTaskFiles,
  getTaskTrashFiles,
  getFiles,
  softDeleteFile,
  restoreFile,
  toggleStarFile,
} from '@/services/fileService';
import type { TaskItem } from '@/services/taskService';
import type { FileItem } from '@/types';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { FileCardSkeleton } from '@/components/LoadingSkeleton';
import { FileIcon } from '@/components/FileIcon';
import { FilePreviewModal } from '@/features/files/preview/FilePreviewModal';
import { UploadDialog } from '@/features/files/UploadDialog';
import { ProofSidebar, type ProofTab } from './ProofSidebar';
import { ProofMobileBottomNav } from './ProofMobileBottomNav';
import { ProofCreateFolderModal } from './ProofCreateFolderModal';
import { formatBytes, formatDate } from '@/utils';
import {
  Search,
  Plus,
  Trash2,
  FolderOpen,
  FolderPlus,
  Folder,
  ArrowLeft,
  Calendar,
  FileText,
  Star,
  X,
  Grid3X3,
  List,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthProvider';
import { toast } from 'sonner';

interface ProofViewProps {
  task: TaskItem;
}

export function ProofView({ task }: ProofViewProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<ProofTab>('home');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Folder states for Proof Home
  const [createFolderModalOpen, setCreateFolderModalOpen] = useState(false);
  const [openedFolder, setOpenedFolder] = useState<ProofFolder | null>(null);

  // Files View Mode (Grid vs List)
  const [filesViewMode, setFilesViewMode] = useState<'grid' | 'list'>('grid');

  // File preview & upload
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Query Proof section folders
  const { data: proofFolders = [], isLoading: loadingFolders } = useQuery({
    queryKey: ['proofFolders', task.id, searchQuery],
    queryFn: () => getProofFolders(task.id, searchQuery),
  });

  // Query files inside opened Proof folder
  const { data: folderFiles = [], isLoading: loadingFolderFiles } = useQuery({
    queryKey: ['proofFolderFiles', task.id, openedFolder?.id, searchQuery],
    queryFn: () => getFiles(user?.id || '', openedFolder?.id || null, { search: searchQuery }),
    enabled: !!openedFolder,
  });

  // Query task level files & trash
  const { data: files = [] } = useQuery({
    queryKey: ['proofFiles', task.id],
    queryFn: () => getTaskFiles(task.id),
  });

  const { data: trashFiles = [] } = useQuery({
    queryKey: ['proofTrashFiles', task.id],
    queryFn: () => getTaskTrashFiles(task.id),
  });

  // Create Folder Mutation
  const createFolderMutation = useMutation({
    mutationFn: (folderName: string) => createProofFolder(task.id, folderName, user?.id),
    onSuccess: (newFolder) => {
      queryClient.invalidateQueries({ queryKey: ['proofFolders', task.id] });
      setCreateFolderModalOpen(false);
      toast.success(`Folder "${newFolder.name}" created successfully`);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to create folder');
    },
  });

  // Delete Folder Mutation
  const deleteFolderMutation = useMutation({
    mutationFn: (folderId: string) => deleteProofFolder(task.id, folderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proofFolders', task.id] });
      toast.success('Folder deleted');
    },
  });

  // File Star Toggle Mutation
  const toggleStarFileMutation = useMutation({
    mutationFn: ({ fileId, starred }: { fileId: string; starred: boolean }) =>
      toggleStarFile(fileId, starred),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proofFiles', task.id] });
      queryClient.invalidateQueries({ queryKey: ['proofFolderFiles', task.id, openedFolder?.id] });
      toast.success('Starred status updated');
    },
  });

  // File Soft Delete Mutation
  const softDeleteFileMutation = useMutation({
    mutationFn: (fileId: string) => softDeleteFile(fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proofFiles', task.id] });
      queryClient.invalidateQueries({ queryKey: ['proofFolderFiles', task.id, openedFolder?.id] });
      queryClient.invalidateQueries({ queryKey: ['proofTrashFiles', task.id] });
      toast.success('File moved to trash');
    },
  });

  return (
    <div className="flex min-h-screen bg-[var(--color-surface-secondary)] relative">
      {/* Proof Dedicated Desktop Sidebar */}
      <ProofSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen((prev) => !prev)}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setOpenedFolder(null);
        }}
      />

      {/* Main Container */}
      <div className={`flex flex-1 flex-col min-w-0 transition-[margin] duration-200 ${sidebarOpen ? 'lg:ml-56' : 'ml-0'}`}>
        <Header onLogoClick={() => setSidebarOpen((prev) => !prev)} sidebarOpen={sidebarOpen} />

        <main className="flex-1 space-y-4 p-3.5 md:p-5 max-w-7xl mx-auto w-full pb-20 lg:pb-6">
          {/* TAB 1: HOME */}
          {activeTab === 'home' && (
            <div className="space-y-4">
              {/* IF NO FOLDER IS OPENED: SHOW PROOF FOLDERS & SEARCH/CREATE BAR */}
              {!openedFolder ? (
                <div className="space-y-4">
                  {/* Top Action Bar: Search Bar & Create Button */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                    {/* Search Bar */}
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search Proof folders..."
                        className="w-full rounded-lg neu-input pl-9 pr-7 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                          title="Clear search"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Create Button */}
                    <button
                      onClick={() => setCreateFolderModalOpen(true)}
                      className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>Create</span>
                    </button>
                  </div>

                  {/* Proof Folders Display Grid */}
                  {loadingFolders ? (
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                      {[1, 2, 3, 4].map((n) => (
                        <FileCardSkeleton key={n} />
                      ))}
                    </div>
                  ) : proofFolders.length === 0 ? (
                    <EmptyState
                      icon={FolderOpen}
                      title={searchQuery ? 'No matching Proof folders' : 'No Proof folders created yet'}
                      description={
                        searchQuery
                          ? 'Try adjusting your search query.'
                          : 'Click "Create" to organize your Proof files into folders.'
                      }
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                      {proofFolders.map((folder) => (
                        <div
                          key={folder.id}
                          onClick={() => setOpenedFolder(folder)}
                          className="rounded-xl neu-card p-3.5 relative group cursor-pointer hover:border-[var(--color-primary)] transition-colors"
                        >
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Delete folder "${folder.name}"?`)) {
                                deleteFolderMutation.mutate(folder.id);
                              }
                            }}
                            className="absolute top-2.5 right-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity text-[var(--color-text-tertiary)] hover:text-red-400 p-1 cursor-pointer"
                            title="Delete Folder"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>

                          <div className="flex flex-col items-center text-center space-y-2 py-1">
                            <Folder className="h-8 w-8 text-[var(--color-primary)]" />
                            <div className="w-full">
                              <h4 className="text-xs font-medium text-[var(--color-text-primary)] truncate">
                                {folder.name}
                              </h4>
                              <p className="text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
                                {formatDate(folder.created_at)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* IF A FOLDER IS OPENED: SHOW FOLDER DETAILS & FILE LIST */
                <div className="space-y-4">
                  {/* Folder Breadcrumb / Header */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-[var(--color-border-light)] pb-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        onClick={() => setOpenedFolder(null)}
                        className="neu-btn px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>Back</span>
                      </button>
                      <div className="flex items-center gap-2">
                        <Folder className="h-4 w-4 text-[var(--color-primary)]" />
                        <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                          {openedFolder.name}
                        </h1>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Grid/List View Toggle */}
                      <div className="flex rounded-lg neu-pressed p-0.5 gap-0.5">
                        <button
                          onClick={() => setFilesViewMode('grid')}
                          className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                            filesViewMode === 'grid'
                              ? 'neu-active text-[var(--color-primary)]'
                              : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                          }`}
                          title="Grid View"
                        >
                          <Grid3X3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setFilesViewMode('list')}
                          className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                            filesViewMode === 'list'
                              ? 'neu-active text-[var(--color-primary)]'
                              : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                          }`}
                          title="List View"
                        >
                          <List className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={() => setUploadOpen(true)}
                        className="neu-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold text-black flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Upload File</span>
                      </button>
                    </div>
                  </div>

                  {/* Search inside folder */}
                  <div className="relative max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search files in ${openedFolder.name}...`}
                      className="w-full rounded-lg neu-input pl-9 pr-7 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Folder Files List */}
                  {loadingFolderFiles ? (
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                      {[1, 2, 3, 4].map((n) => (
                        <FileCardSkeleton key={n} />
                      ))}
                    </div>
                  ) : folderFiles.length === 0 ? (
                    <EmptyState
                      icon={FolderOpen}
                      title={`No files in ${openedFolder.name}`}
                      description="Click 'Upload File' to add files to this folder."
                    />
                  ) : filesViewMode === 'grid' ? (
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                      {folderFiles.map((file) => (
                        <div key={file.id} className="rounded-xl neu-card p-3 relative group">
                          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
                            <button
                              onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                              className={`cursor-pointer ${
                                file.is_starred ? 'text-amber-400' : 'text-[var(--color-text-tertiary)] hover:text-amber-400'
                              }`}
                              title={file.is_starred ? 'Unstar File' : 'Star File'}
                            >
                              <Star className={`h-3.5 w-3.5 ${file.is_starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                            </button>
                            <button
                              onClick={() => softDeleteFileMutation.mutate(file.id)}
                              className="text-[var(--color-text-tertiary)] hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                              title="Delete File"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div onClick={() => setPreviewFile(file)} className="cursor-pointer space-y-2.5">
                            <div className="h-20 w-full neu-pressed rounded-lg flex items-center justify-center overflow-hidden">
                              <FileIcon extension={file.extension} />
                            </div>

                            <div>
                              <h4 className="text-xs font-medium text-[var(--color-text-primary)] truncate" title={file.name}>
                                {file.name}
                              </h4>
                              <p className="text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
                                {formatBytes(file.size_bytes)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="neu-card rounded-xl overflow-hidden border border-[var(--color-border-light)]">
                      <div className="divide-y divide-[var(--color-border-light)]">
                        {folderFiles.map((file) => (
                          <div key={file.id} className="p-3 flex items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors">
                            <div onClick={() => setPreviewFile(file)} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                              <div className="h-9 w-9 neu-circle flex items-center justify-center shrink-0">
                                <FileIcon extension={file.extension} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="text-xs font-medium text-[var(--color-text-primary)] truncate">{file.name}</h4>
                                <div className="flex items-center gap-2 text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
                                  <span>{formatBytes(file.size_bytes)}</span>
                                  <span>•</span>
                                  <span>{formatDate(file.created_at)}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                                className={`cursor-pointer ${file.is_starred ? 'text-amber-400' : 'text-[var(--color-text-tertiary)] hover:text-amber-400'}`}
                              >
                                <Star className={`h-3.5 w-3.5 ${file.is_starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                              </button>
                              <button
                                onClick={() => softDeleteFileMutation.mutate(file.id)}
                                className="text-[var(--color-text-tertiary)] hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MY FILES */}
          {activeTab === 'files' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                  <span className="hidden md:inline">Proof Files</span>
                  <span className="md:hidden">My Files</span>
                </h1>

                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg neu-pressed p-0.5 gap-0.5">
                    <button
                      onClick={() => setFilesViewMode('grid')}
                      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                        filesViewMode === 'grid' ? 'neu-active text-[var(--color-primary)]' : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                      }`}
                      title="Grid View"
                    >
                      <Grid3X3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setFilesViewMode('list')}
                      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                        filesViewMode === 'list' ? 'neu-active text-[var(--color-primary)]' : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
                      }`}
                      title="List View"
                    >
                      <List className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={() => setUploadOpen(true)}
                    className="neu-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold text-black flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Upload File</span>
                  </button>
                </div>
              </div>

              {files.length === 0 ? (
                <EmptyState icon={FolderOpen} title="No files in Proof" description="Upload a file to Proof to get started." />
              ) : filesViewMode === 'grid' ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                  {files.map((file) => (
                    <div key={file.id} className="rounded-xl neu-card p-3 relative group">
                      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
                        <button
                          onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                          className={`cursor-pointer ${file.is_starred ? 'text-amber-400' : 'text-[var(--color-text-tertiary)] hover:text-amber-400'}`}
                          title={file.is_starred ? 'Unstar File' : 'Star File'}
                        >
                          <Star className={`h-3.5 w-3.5 ${file.is_starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          onClick={() => softDeleteFileMutation.mutate(file.id)}
                          className="text-[var(--color-text-tertiary)] hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="Delete File"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div onClick={() => setPreviewFile(file)} className="cursor-pointer space-y-2.5">
                        <div className="h-20 w-full neu-pressed rounded-lg flex items-center justify-center overflow-hidden">
                          <FileIcon extension={file.extension} />
                        </div>
                        <div>
                          <h4 className="text-xs font-medium text-[var(--color-text-primary)] truncate" title={file.name}>
                            {file.name}
                          </h4>
                          <p className="text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
                            {formatBytes(file.size_bytes)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="neu-card rounded-xl overflow-hidden border border-[var(--color-border-light)]">
                  <div className="divide-y divide-[var(--color-border-light)]">
                    {files.map((file) => (
                      <div key={file.id} className="p-3 flex items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors">
                        <div onClick={() => setPreviewFile(file)} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                          <div className="h-9 w-9 neu-circle flex items-center justify-center shrink-0">
                            <FileIcon extension={file.extension} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-medium text-[var(--color-text-primary)] truncate">{file.name}</h4>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
                              <span>{formatBytes(file.size_bytes)}</span>
                              <span>•</span>
                              <span>{formatDate(file.created_at)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                            className={`cursor-pointer ${file.is_starred ? 'text-amber-400' : 'text-[var(--color-text-tertiary)] hover:text-amber-400'}`}
                          >
                            <Star className={`h-3.5 w-3.5 ${file.is_starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                          </button>
                          <button
                            onClick={() => softDeleteFileMutation.mutate(file.id)}
                            className="text-[var(--color-text-tertiary)] hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: RECENT */}
          {activeTab === 'recent' && (
            <div className="space-y-4">
              <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                <span className="hidden md:inline">Proof Recent</span>
                <span className="md:hidden">Recent</span>
              </h1>
              <EmptyState icon={Calendar} title="No recent activity" description="Proof files and folders will appear here as updated." />
            </div>
          )}

          {/* TAB 4: TRASH */}
          {activeTab === 'trash' && (
            <div className="space-y-4">
              <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                <span className="hidden md:inline">Proof Trash</span>
                <span className="md:hidden">Trash</span>
              </h1>

              {trashFiles.length === 0 ? (
                <EmptyState icon={Trash2} title="Trash is empty" description="Deleted items in Proof will appear here." />
              ) : (
                <div className="neu-card rounded-xl overflow-hidden border border-[var(--color-border-light)]">
                  <div className="p-2.5 bg-[#0D0D0D] border-b border-[var(--color-border-light)] font-semibold text-xs">Deleted Files</div>
                  <div className="divide-y divide-[var(--color-border-light)]">
                    {trashFiles.map((file) => (
                      <div key={file.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <FileText className="h-4 w-4 text-red-400" />
                          <span className="text-xs font-medium text-[var(--color-text-primary)] truncate">{file.name}</span>
                        </div>
                        <button
                          onClick={() => restoreFile(file.id).then(() => queryClient.invalidateQueries({ queryKey: ['proofTrashFiles', task.id] }))}
                          className="text-xs font-medium text-[#00E676] hover:underline cursor-pointer"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Proof Mobile Bottom Navigation */}
      <ProofMobileBottomNav
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setOpenedFolder(null);
        }}
      />

      {/* Create Folder Modal */}
      <ProofCreateFolderModal
        open={createFolderModalOpen}
        onClose={() => setCreateFolderModalOpen(false)}
        onSave={(name) => createFolderMutation.mutate(name)}
        isSubmitting={createFolderMutation.isPending}
      />

      {/* File Upload Modal */}
      <UploadDialog
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          queryClient.invalidateQueries({ queryKey: ['proofFolderFiles', task.id, openedFolder?.id] });
          queryClient.invalidateQueries({ queryKey: ['proofFiles', task.id] });
        }}
        folderId={openedFolder ? openedFolder.id : null}
      />

      {/* File Preview Modal */}
      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  );
}
