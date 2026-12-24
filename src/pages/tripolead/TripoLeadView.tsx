import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getTripoLeadEntries,
  getTripoLeadTrashEntries,
  getTripoLeadFolders,
  createTripoLeadFolder,
  deleteTripoLeadFolder,
  addTripoLeadEntry,
  updateTripoLeadEntry,
  softDeleteTripoLeadEntry,
  restoreTripoLeadEntry,
  permanentDeleteTripoLeadEntry,
  toggleStarTripoLeadEntry,
  TAMIL_NADU_DISTRICTS,
  TRIPO_LEAD_PROFESSIONAL_OPTIONS,
  type TripoLeadEntry,
  type TripoLeadStatus,
  type TripoLeadFolder,
} from '@/services/tripoleadService';
import {
  getTripoMetaCampaignLeads,
  type MetaCampaignLeadItem,
} from '@/services/metaAdsService';
import { MetaCampaignQuickDetailModal } from '@/pages/metaads/MetaCampaignQuickDetailModal';
import {
  getTaskFiles,
  getTaskTrashFiles,
  getFiles,
  softDeleteFile,
  restoreFile,
  permanentDeleteFile,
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
import { TripoLeadSidebar, type TripoLeadTab } from './TripoLeadSidebar';
import { TripoLeadMobileBottomNav } from './TripoLeadMobileBottomNav';
import { TripoLeadCreateFolderModal } from './TripoLeadCreateFolderModal';
import { TripoLeadEntryModal } from './TripoLeadEntryModal';
import { TripoLeadUpdateModal } from './TripoLeadUpdateModal';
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
  Building2,
  MapPin,
  Navigation,
  ExternalLink,
  Edit2,
  RotateCcw,
  Phone,
  Pencil,
  Megaphone,
  Eye,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthProvider';
import { toast } from 'sonner';

function formatTelUri(phone: string): string {
  const cleaned = phone.trim().replace(/(?!^\+)[^\d]/g, '');
  return `tel:${cleaned}`;
}

interface TripoLeadViewProps {
  task: TaskItem;
}

export function TripoLeadView({ task }: TripoLeadViewProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<TripoLeadTab>('home');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Filter States (Profession, Status, District & Starred)
  const [selectedProfession, setSelectedProfession] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('All');
  const [starredProfession, setStarredProfession] = useState<string>('All');
  const [starredStatus, setStarredStatus] = useState<string>('All');

  // Modals
  const [addEntryModalOpen, setAddEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TripoLeadEntry | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [activeEntry, setActiveEntry] = useState<TripoLeadEntry | null>(null);
  const [selectedMetaLeadItem, setSelectedMetaLeadItem] = useState<MetaCampaignLeadItem | null>(null);

  // Folder states for TripO Home
  const [createFolderModalOpen, setCreateFolderModalOpen] = useState(false);
  const [openedFolder, setOpenedFolder] = useState<TripoLeadFolder | null>(null);

  // Files View Mode (Grid vs List)
  const [filesViewMode, setFilesViewMode] = useState<'grid' | 'list'>('grid');

  // File preview & upload
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Queries for TripO Lead entries, folders & files
  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ['tripoLeadEntries', task.id],
    queryFn: () => getTripoLeadEntries(task.id),
  });

  const { data: tripoLeadFolders = [], isLoading: loadingFolders } = useQuery({
    queryKey: ['tripoLeadFolders', task.id, searchQuery],
    queryFn: () => getTripoLeadFolders(task.id, searchQuery),
  });

  const { data: folderFiles = [], isLoading: loadingFolderFiles } = useQuery({
    queryKey: ['tripoLeadFolderFiles', task.id, openedFolder?.id, searchQuery],
    queryFn: () => getFiles(user?.id || '', openedFolder?.id || null, { search: searchQuery }),
    enabled: !!openedFolder,
  });

  const { data: files = [], isLoading: loadingFiles } = useQuery({
    queryKey: ['tripoLeadFiles', task.id],
    queryFn: () => getTaskFiles(task.id),
  });

  const { data: trashFiles = [] } = useQuery({
    queryKey: ['tripoLeadTrashFiles', task.id],
    queryFn: () => getTaskTrashFiles(task.id),
  });

  const { data: metaCampaignLeads = [], isLoading: loadingMetaLeads } = useQuery({
    queryKey: ['tripoLeadMetaLeads', task.id],
    queryFn: getTripoMetaCampaignLeads,
  });

  const { data: trashEntries = [] } = useQuery({
    queryKey: ['tripoLeadTrashEntries', task.id],
    queryFn: () => getTripoLeadTrashEntries(task.id),
  });

  // Filtered Entries Logic (Search + Profession + Status + District + Starred combined)
  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      // 1. Search Query filter
      if (searchQuery && searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
          entry.hotel_name.toLowerCase().includes(q) ||
          entry.district.toLowerCase().includes(q) ||
          entry.area.toLowerCase().includes(q) ||
          (entry.location_link && entry.location_link.toLowerCase().includes(q)) ||
          (entry.professional && entry.professional.toLowerCase().includes(q)) ||
          (entry.mobile_number && entry.mobile_number.toLowerCase().includes(q)) ||
          (entry.status && entry.status.toLowerCase().includes(q)) ||
          (entry.short_notes && entry.short_notes.toLowerCase().includes(q));

        if (!matchesSearch) return false;
      }

      // 2. Profession Filter
      if (selectedProfession !== 'All') {
        if (!entry.professional || entry.professional !== selectedProfession) return false;
      }

      // 3. Status Filter
      if (selectedStatus !== 'All') {
        if (selectedStatus === 'No Status') {
          if (entry.status && entry.status.trim() !== '' && entry.status !== 'No Status') return false;
        } else if (entry.status !== selectedStatus) {
          return false;
        }
      }

      // 4. District Filter
      if (selectedDistrict !== 'All') {
        if (entry.district.toLowerCase() !== selectedDistrict.toLowerCase()) return false;
      }

      return true;
    });
  }, [entries, searchQuery, selectedProfession, selectedStatus, selectedDistrict]);

  // Dynamic entry count label based on active filters and search
  const filterCountLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedStatus !== 'All') parts.push(selectedStatus);
    if (selectedProfession !== 'All') parts.push(selectedProfession);
    if (selectedDistrict !== 'All') parts.push(selectedDistrict);
    if (searchQuery.trim()) parts.push(`"${searchQuery.trim()}"`);

    const prefix = parts.length > 0 ? parts.join(' • ') : 'All Leads';
    return `${prefix} — ${filteredEntries.length}`;
  }, [selectedStatus, selectedProfession, selectedDistrict, searchQuery, filteredEntries.length]);

  // Mutations for TripO Lead entries
  const toggleStarMutation = useMutation({
    mutationFn: ({ entryId, isStarred }: { entryId: string; isStarred: boolean }) =>
      toggleStarTripoLeadEntry(task.id, entryId, isStarred, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      toast.success('Starred status updated');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to update starred status');
    },
  });

  const addEntryMutation = useMutation({
    mutationFn: (data: { hotel_name: string; district?: string; area?: string; location_link?: string; professional?: string; mobile_number?: string; state?: string }) =>
      addTripoLeadEntry(task.id, data, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      setAddEntryModalOpen(false);
      setEditingEntry(null);
      toast.success('TripO Lead entry created successfully');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to create entry');
    },
  });

  const updateEntryDetailsMutation = useMutation({
    mutationFn: ({ entryId, data }: { entryId: string; data: any }) =>
      updateTripoLeadEntry(task.id, entryId, data, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      setAddEntryModalOpen(false);
      setEditingEntry(null);
      toast.success('TripO Lead entry updated successfully');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to update entry');
    },
  });

  const updateEntryMutation = useMutation({
    mutationFn: (data: { status: TripoLeadStatus; approach_date?: string; short_notes?: string; professional?: string; mobile_number?: string }) =>
      updateTripoLeadEntry(task.id, activeEntry!.id, data, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      setUpdateModalOpen(false);
      setActiveEntry(null);
      toast.success('TripO Lead entry updated successfully');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to update entry');
    },
  });

  // Permanent Delete Target State
  const [permDeleteTarget, setPermDeleteTarget] = useState<{
    type: 'entry' | 'file';
    id: string;
    name: string;
    item: any;
  } | null>(null);

  const softDeleteEntryMutation = useMutation({
    mutationFn: (entryId: string) => softDeleteTripoLeadEntry(task.id, entryId, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadTrashEntries', task.id] });
      toast.success('Entry moved to TripO Lead Trash');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to delete entry');
    },
  });

  const restoreEntryMutation = useMutation({
    mutationFn: (entryId: string) => restoreTripoLeadEntry(task.id, entryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadTrashEntries', task.id] });
      toast.success('Entry restored successfully');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to restore entry');
    },
  });

  const permanentDeleteEntryMutation = useMutation({
    mutationFn: (entryId: string) => permanentDeleteTripoLeadEntry(task.id, entryId, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadEntries', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadMetaLeads', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadTrashEntries', task.id] });
      toast.success('Entry permanently deleted');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to permanently delete entry');
    },
  });

  const permanentDeleteFileMutation = useMutation({
    mutationFn: (file: FileItem) => permanentDeleteFile(user?.id || '', file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFiles', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFolderFiles', task.id, openedFolder?.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadTrashFiles', task.id] });
      toast.success('File permanently deleted');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to permanently delete file');
    },
  });

  // Create Folder Mutation
  const createFolderMutation = useMutation({
    mutationFn: (folderName: string) => createTripoLeadFolder(task.id, folderName, user?.id),
    onSuccess: (newFolder) => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFolders', task.id] });
      setCreateFolderModalOpen(false);
      toast.success(`Folder "${newFolder.name}" created successfully`);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to create folder');
    },
  });

  // Delete Folder Mutation
  const deleteFolderMutation = useMutation({
    mutationFn: (folderId: string) => deleteTripoLeadFolder(task.id, folderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFolders', task.id] });
      toast.success('Folder deleted');
    },
  });

  // File Star Toggle Mutation
  const toggleStarFileMutation = useMutation({
    mutationFn: ({ fileId, starred }: { fileId: string; starred: boolean }) =>
      toggleStarFile(fileId, starred),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFiles', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFolderFiles', task.id, openedFolder?.id] });
      toast.success('Starred status updated');
    },
  });

  // File Soft Delete Mutation
  const softDeleteFileMutation = useMutation({
    mutationFn: (fileId: string) => softDeleteFile(fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFiles', task.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadFolderFiles', task.id, openedFolder?.id] });
      queryClient.invalidateQueries({ queryKey: ['tripoLeadTrashFiles', task.id] });
      toast.success('File moved to trash');
    },
  });

  return (
    <div className="flex min-h-screen bg-[var(--color-surface-secondary)] relative">
      {/* TripO Lead Dedicated Desktop Sidebar */}
      <TripoLeadSidebar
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
              {/* IF NO FOLDER IS OPENED: SHOW TRIPO LEAD HOME */}
              {!openedFolder ? (
                <div className="space-y-4">
                  {/* DESKTOP TOOLBAR (screens >= md) */}
                  <div className="hidden md:flex flex-row items-center justify-between gap-2.5">
                    <div className="flex flex-row items-center gap-2.5 flex-1 min-w-0">
                      {/* Search Bar */}
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search TripO Lead entries..."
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

                      {/* Profession Filter Control */}
                      <div className="relative shrink-0">
                        <select
                          value={selectedProfession}
                          onChange={(e) => setSelectedProfession(e.target.value)}
                          className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
                          aria-label="Filter by Profession"
                        >
                          <option value="All">Profession: All</option>
                          {TRIPO_LEAD_PROFESSIONAL_OPTIONS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* District Filter Control */}
                      <div className="relative shrink-0">
                        <select
                          value={selectedDistrict}
                          onChange={(e) => setSelectedDistrict(e.target.value)}
                          className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer max-w-[180px] truncate"
                          aria-label="Filter by District"
                        >
                          <option value="All">District: All</option>
                          {TAMIL_NADU_DISTRICTS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Status Filter Control */}
                      <div className="relative shrink-0">
                        <select
                          value={selectedStatus}
                          onChange={(e) => setSelectedStatus(e.target.value)}
                          className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer"
                          aria-label="Filter by Status"
                        >
                          <option value="All">Status: All</option>
                          <option value="No Status">Status: No Status</option>
                          <option value="Interested">Status: Interested</option>
                          <option value="Follow up">Status: Follow up</option>
                          <option value="No Response">Status: No Response</option>
                          <option value="Pending">Status: Pending</option>
                          <option value="Complete">Status: Complete</option>
                        </select>
                      </div>

                      {/* Clear Filters Button */}
                      {(searchQuery || selectedProfession !== 'All' || selectedStatus !== 'All' || selectedDistrict !== 'All') && (
                        <button
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedProfession('All');
                            setSelectedStatus('All');
                            setSelectedDistrict('All');
                          }}
                          className="px-2.5 py-2 rounded-lg text-xs font-medium text-red-400 hover:bg-red-500/10 flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                          title="Clear all filters"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Clear</span>
                        </button>
                      )}
                    </div>

                    {/* Entry Action Button (Replaces Create Folder) */}
                    <button
                      onClick={() => setAddEntryModalOpen(true)}
                      className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Entry</span>
                    </button>
                  </div>

                  {/* MOBILE TOOLBAR (screens < md) */}
                  <div className="flex md:hidden flex-col gap-2">
                    {/* Row 1: Search Bar + Entry Button */}
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search TripO Lead..."
                          className="w-full rounded-lg neu-input pl-8 pr-7 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none"
                        />
                        {searchQuery && (
                          <button
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-tertiary)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>

                      <button
                        onClick={() => setAddEntryModalOpen(true)}
                        className="neu-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold text-black flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Entry</span>
                      </button>
                    </div>

                    {/* Row 2: Profession Filter + District Filter + Status Filter */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <select
                        value={selectedProfession}
                        onChange={(e) => setSelectedProfession(e.target.value)}
                        className="flex-1 rounded-lg neu-input px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer truncate"
                        aria-label="Filter by Profession"
                      >
                        <option value="All">Profession: All</option>
                        {TRIPO_LEAD_PROFESSIONAL_OPTIONS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>

                      <select
                        value={selectedDistrict}
                        onChange={(e) => setSelectedDistrict(e.target.value)}
                        className="flex-1 rounded-lg neu-input px-2 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer truncate max-w-[115px]"
                        aria-label="Filter by District"
                      >
                        <option value="All">District: All</option>
                        {TAMIL_NADU_DISTRICTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>

                      <select
                        value={selectedStatus}
                        onChange={(e) => setSelectedStatus(e.target.value)}
                        className="flex-1 rounded-lg neu-input px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:outline-none cursor-pointer truncate"
                        aria-label="Filter by Status"
                      >
                        <option value="All">Status: All</option>
                        <option value="No Status">Status: No Status</option>
                        <option value="Interested">Status: Interested</option>
                        <option value="Follow up">Status: Follow up</option>
                        <option value="No Response">Status: No Response</option>
                        <option value="Pending">Status: Pending</option>
                        <option value="Complete">Status: Complete</option>
                      </select>

                      {(searchQuery || selectedProfession !== 'All' || selectedStatus !== 'All' || selectedDistrict !== 'All') && (
                        <button
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedProfession('All');
                            setSelectedStatus('All');
                            setSelectedDistrict('All');
                          }}
                          className="px-2 py-1.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 shrink-0 cursor-pointer"
                          title="Clear filters"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Dynamic Entry Count Header */}
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                      {filterCountLabel}
                    </span>
                  </div>

                  {/* TripO Lead Entries List */}
                  {loadingEntries ? (
                    <div className="space-y-2.5">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="h-16 rounded-xl neu-card animate-pulse" />
                      ))}
                    </div>
                  ) : filteredEntries.length === 0 ? (
                    <EmptyState
                      icon={Building2}
                      title={
                        searchQuery || selectedStatus !== 'All' || selectedDistrict !== 'All'
                          ? 'No matching TripO Lead entries'
                          : 'No TripO Lead entries created yet'
                      }
                      description={
                        searchQuery || selectedStatus !== 'All' || selectedDistrict !== 'All'
                          ? 'Try adjusting your search query or filters.'
                          : 'Click "Entry" to create your first TripO Lead entry.'
                      }
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {filteredEntries.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-xl neu-card p-3.5 relative group hover:border-[var(--color-primary)]/40 transition-colors"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
                                  {entry.hotel_name}
                                </h3>
                                {entry.professional && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                                    {entry.professional}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                    entry.status === 'No Response'
                                      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                      : entry.status === 'Pending'
                                      ? 'bg-red-500/10 text-red-400 border-red-500/30'
                                      : entry.status === 'Complete'
                                      ? 'bg-[#00E676]/10 text-[#00E676] border-[#00E676]/30'
                                      : entry.status === 'Follow up' || entry.status === 'Follow Up'
                                      ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30'
                                      : entry.status === 'Interested'
                                      ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30'
                                      : 'bg-[#141414] text-[#BDBDBD] border-[#252525]'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      entry.status === 'No Response'
                                        ? 'bg-amber-400'
                                        : entry.status === 'Pending'
                                        ? 'bg-red-400'
                                        : entry.status === 'Complete'
                                        ? 'bg-[#00E676]'
                                        : entry.status === 'Follow up' || entry.status === 'Follow Up'
                                        ? 'bg-[var(--color-primary)]'
                                        : entry.status === 'Interested'
                                        ? 'bg-[var(--color-primary)]'
                                        : 'bg-[#737373]'
                                    }`}
                                  />
                                  {entry.status || 'No Status'}
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)] flex-wrap">
                                {entry.state && (
                                  <>
                                    <span className="flex items-center gap-1">
                                      <MapPin className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                      {entry.state}
                                    </span>
                                    <span>•</span>
                                  </>
                                )}
                                 {entry.district && (
                                   <span className="flex items-center gap-1">
                                     <MapPin className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                     {entry.district}
                                   </span>
                                 )}
                                {entry.area && (
                                  <>
                                    <span>•</span>
                                    <span className="flex items-center gap-1">
                                      <Navigation className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                      {entry.area}
                                    </span>
                                  </>
                                )}
                                {entry.mobile_number && (
                                  <>
                                    <span>•</span>
                                    <a
                                      href={formatTelUri(entry.mobile_number)}
                                      onClick={(e) => {
                                        if (typeof window !== 'undefined' && window.innerWidth >= 768) {
                                          e.preventDefault();
                                        }
                                      }}
                                      className="flex items-center gap-1 text-[var(--color-text-primary)] font-medium cursor-pointer hover:underline md:hover:no-underline md:cursor-default md:pointer-events-none"
                                      title={"Call " + entry.mobile_number}
                                    >
                                      <Phone className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                      <span>{entry.mobile_number}</span>
                                    </a>
                                  </>
                                )}
                                {entry.approach_date && (
                                  <>
                                    <span>•</span>
                                    <span className="flex items-center gap-1 text-[var(--color-text-tertiary)]">
                                      <Calendar className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                      {entry.approach_date}
                                    </span>
                                  </>
                                )}
                              </div>

                              {entry.short_notes && (
                                <p className="text-xs text-[var(--color-text-tertiary)] mt-1 line-clamp-2 bg-[#141414] p-2 rounded-lg border border-[#252525]">
                                  <span className="font-medium text-[var(--color-text-secondary)]">Notes:</span> {entry.short_notes}
                                </p>
                              )}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleStarMutation.mutate({
                                    entryId: entry.id,
                                    isStarred: !entry.is_starred,
                                  });
                                }}
                                className={`p-1.5 rounded-lg neu-btn transition-colors cursor-pointer ${
                                  entry.is_starred
                                    ? 'text-amber-400 hover:text-amber-300'
                                    : 'text-[var(--color-text-tertiary)] hover:text-amber-400'
                                }`}
                                title={entry.is_starred ? 'Unstar' : 'Star'}
                                aria-label={entry.is_starred ? 'Unstar lead' : 'Star lead'}
                              >
                                <Star className={`h-3.5 w-3.5 ${entry.is_starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                              </button>

                              {entry.location_link && (
                                <a
                                  href={entry.location_link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg neu-btn text-[var(--color-primary)] transition-colors"
                                  title="Open Link"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}

                              <button
                                onClick={() => {
                                  setEditingEntry(entry);
                                  setAddEntryModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors cursor-pointer"
                                title="Edit Entry Details"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>

                              <button
                                onClick={() => {
                                  setActiveEntry(entry);
                                  setUpdateModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-lg neu-btn text-xs font-medium text-[var(--color-primary)] flex items-center gap-1 cursor-pointer"
                                title="Update Status"
                              >
                                <Edit2 className="h-3 w-3" />
                                <span>Status</span>
                              </button>

                              <button
                                onClick={() => {
                                  if (confirm(`Delete entry "${entry.hotel_name}"?`)) {
                                    softDeleteEntryMutation.mutate(entry.id);
                                  }
                                }}
                                className="p-1.5 rounded-lg neu-btn text-[var(--color-text-tertiary)] hover:text-red-400 transition-colors cursor-pointer"
                                title="Delete Entry"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Folders Display Grid */}
                  {tripoLeadFolders.length > 0 && (
                    <div className="pt-3 border-t border-[var(--color-border-light)] space-y-2.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                        TripO Folders
                      </h4>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
                        {tripoLeadFolders.map((folder) => (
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
                              className="absolute top-2.5 right-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity text-[var(--color-text-tertiary)] hover:text-red-400 p-1"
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
                    </div>
                  )}
                </div>
              ) : (

                /* IF A FOLDER IS OPENED: SHOW FOLDER DETAILS & FILE UPLOAD */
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
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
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
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
                      {folderFiles.map((file) => (
                        <div key={file.id} className="rounded-2xl neu-card p-4 relative group">
                          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                            <button
                              onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                              className={`cursor-pointer ${
                                file.is_starred ? 'text-amber-500' : 'text-[var(--color-text-tertiary)] hover:text-amber-500'
                              }`}
                              title={file.is_starred ? 'Unstar File' : 'Star File'}
                            >
                              <Star className={`h-4 w-4 ${file.is_starred ? 'fill-amber-500 text-amber-500' : ''}`} />
                            </button>
                            <button
                              onClick={() => softDeleteFileMutation.mutate(file.id)}
                              className="text-[var(--color-text-tertiary)] hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                              title="Delete File"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          <div onClick={() => setPreviewFile(file)} className="cursor-pointer space-y-3">
                            <div className="h-24 w-full neu-pressed rounded-xl flex items-center justify-center overflow-hidden">
                              <FileIcon extension={file.extension} />
                            </div>

                            <div>
                              <h4 className="text-xs font-bold text-[var(--color-text-primary)] truncate" title={file.name}>
                                {file.name}
                              </h4>
                              <p className="text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
                                {formatBytes(file.size_bytes)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="neu-card rounded-2xl overflow-hidden border border-[var(--color-border-light)]/40">
                      <div className="divide-y divide-[var(--color-border-light)]/40">
                        {folderFiles.map((file) => (
                          <div key={file.id} className="p-3 md:p-4 flex items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors">
                            <div onClick={() => setPreviewFile(file)} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                              <div className="h-10 w-10 neu-circle flex items-center justify-center shrink-0">
                                <FileIcon extension={file.extension} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="text-xs md:text-sm font-bold text-[var(--color-text-primary)] truncate">{file.name}</h4>
                                <div className="flex items-center gap-3 text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
                                  <span>{formatBytes(file.size_bytes)}</span>
                                  <span>•</span>
                                  <span>{formatDate(file.created_at)}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => toggleStarFileMutation.mutate({ fileId: file.id, starred: !file.is_starred })}
                                className={`cursor-pointer ${file.is_starred ? 'text-amber-500' : 'text-[var(--color-text-tertiary)] hover:text-amber-500'}`}
                              >
                                <Star className={`h-4 w-4 ${file.is_starred ? 'fill-amber-500 text-amber-500' : ''}`} />
                              </button>
                              <button
                                onClick={() => softDeleteFileMutation.mutate(file.id)}
                                className="text-[var(--color-text-tertiary)] hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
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

          {/* TAB: STARRED LEADS */}
          {activeTab === 'starred' && (
            <div className="space-y-4">
              {/* Header / Search & Professional Filter */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                  Starred Leads
                </h1>

                <div className="flex items-center gap-2 flex-1 max-w-xl">
                  {/* Status Filter in Starred */}
                  <select
                    value={starredStatus}
                    onChange={(e) => setStarredStatus(e.target.value)}
                    className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer shrink-0"
                    aria-label="Filter Starred by Status"
                  >
                    <option value="All">Status: All</option>
                    <option value="No Status">Status: No Status</option>
                    <option value="Interested">Status: Interested</option>
                    <option value="Follow up">Status: Follow up</option>
                    <option value="No Response">Status: No Response</option>
                    <option value="Pending">Status: Pending</option>
                    <option value="Complete">Status: Complete</option>
                  </select>

                  {/* Professional Filter in Starred */}
                  <select
                    value={starredProfession}
                    onChange={(e) => setStarredProfession(e.target.value)}
                    className="rounded-lg neu-input px-3 py-2 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none cursor-pointer shrink-0"
                    aria-label="Filter Starred by Professional"
                  >
                    <option value="All">Profession: All</option>
                    {TRIPO_LEAD_PROFESSIONAL_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>

                  {/* Search Bar */}
                  <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search starred leads..."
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
                </div>
              </div>

              {/* Starred List */}
              {loadingEntries ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-16 rounded-xl neu-card animate-pulse" />
                  ))}
                </div>
              ) : (() => {
                const starredEntries = entries.filter((entry) => {
                  if (!entry.is_starred || entry.deleted_at) return false;
                  if (starredStatus !== 'All') {
                    if (starredStatus === 'No Status') {
                      if (entry.status && entry.status.trim() !== '' && entry.status !== 'No Status') return false;
                    } else if (starredStatus === 'Follow up' || starredStatus === 'Follow Up') {
                      if (entry.status !== 'Follow up' && entry.status !== 'Follow Up') return false;
                    } else if (entry.status !== starredStatus) {
                      return false;
                    }
                  }
                  if (starredProfession !== 'All') {
                    if (!entry.professional || entry.professional !== starredProfession) return false;
                  }
                  if (searchQuery && searchQuery.trim()) {
                    const q = searchQuery.trim().toLowerCase();
                    return (
                      entry.hotel_name.toLowerCase().includes(q) ||
                      entry.district.toLowerCase().includes(q) ||
                      entry.area.toLowerCase().includes(q) ||
                      (entry.location_link && entry.location_link.toLowerCase().includes(q)) ||
                      (entry.professional && entry.professional.toLowerCase().includes(q)) ||
                      (entry.mobile_number && entry.mobile_number.toLowerCase().includes(q)) ||
                      (entry.status && entry.status.toLowerCase().includes(q)) ||
                      (entry.short_notes && entry.short_notes.toLowerCase().includes(q))
                    );
                  }
                  return true;
                });

                if (starredEntries.length === 0) {
                  return (
                    <EmptyState
                      icon={Star}
                      title={searchQuery ? 'No matching starred leads' : 'No starred leads yet.'}
                      description={
                        searchQuery
                          ? 'Try adjusting your search query.'
                          : 'Star important TripO Lead entries from Home to view them here.'
                      }
                    />
                  );
                }

                return (
                  <div className="space-y-2.5">
                    {starredEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl neu-card p-3.5 relative group hover:border-[var(--color-primary)]/40 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
                                {entry.hotel_name}
                              </h3>
                              {entry.professional && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                                  {entry.professional}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                  entry.status === 'No Response'
                                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                    : entry.status === 'Pending'
                                    ? 'bg-red-500/10 text-red-400 border-red-500/30'
                                    : entry.status === 'Complete'
                                    ? 'bg-[#00E676]/10 text-[#00E676] border-[#00E676]/30'
                                    : entry.status === 'Follow up' || entry.status === 'Follow Up'
                                    ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30'
                                    : entry.status === 'Interested'
                                    ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/30'
                                    : 'bg-[#141414] text-[#BDBDBD] border-[#252525]'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    entry.status === 'No Response'
                                      ? 'bg-amber-400'
                                      : entry.status === 'Pending'
                                      ? 'bg-red-400'
                                      : entry.status === 'Complete'
                                      ? 'bg-[#00E676]'
                                      : entry.status === 'Follow up' || entry.status === 'Follow Up'
                                      ? 'bg-[var(--color-primary)]'
                                      : entry.status === 'Interested'
                                      ? 'bg-[var(--color-primary)]'
                                      : 'bg-[#737373]'
                                  }`}
                                />
                                {entry.status || 'No Status'}
                              </span>
                            </div>

                            <div className="flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)] flex-wrap">
                              {entry.state && (
                                <>
                                  <span className="flex items-center gap-1">
                                    <MapPin className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                    {entry.state}
                                  </span>
                                  <span>•</span>
                                </>
                              )}
                              {entry.district && (
                                <span className="flex items-center gap-1">
                                  <MapPin className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                  {entry.district}
                                </span>
                              )}
                              {entry.area && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1">
                                    <Navigation className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                    {entry.area}
                                  </span>
                                </>
                              )}
                              {entry.mobile_number && (
                                <>
                                  <span>•</span>
                                  <a
                                    href={formatTelUri(entry.mobile_number)}
                                    onClick={(e) => {
                                      if (typeof window !== 'undefined' && window.innerWidth >= 768) {
                                        e.preventDefault();
                                      }
                                    }}
                                    className="flex items-center gap-1 text-[var(--color-text-primary)] font-medium cursor-pointer hover:underline md:hover:no-underline md:cursor-default md:pointer-events-none"
                                    title={"Call " + entry.mobile_number}
                                  >
                                    <Phone className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                    <span>{entry.mobile_number}</span>
                                  </a>
                                </>
                              )}
                              {entry.approach_date && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1 text-[var(--color-text-tertiary)]">
                                    <Calendar className="h-3 w-3 text-[var(--color-primary)] shrink-0" />
                                    {entry.approach_date}
                                  </span>
                                </>
                              )}
                            </div>

                            {entry.short_notes && (
                              <p className="text-xs text-[var(--color-text-tertiary)] mt-1 line-clamp-2 bg-[#141414] p-2 rounded-lg border border-[#252525]">
                                <span className="font-medium text-[var(--color-text-secondary)]">Notes:</span> {entry.short_notes}
                              </p>
                            )}
                          </div>

                          {/* Actions */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleStarMutation.mutate({
                                  entryId: entry.id,
                                  isStarred: !entry.is_starred,
                                });
                              }}
                              className="p-1.5 rounded-lg neu-btn text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                              title="Unstar Lead"
                              aria-label="Unstar lead"
                            >
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            </button>

                            {entry.location_link && (
                              <a
                                href={entry.location_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg neu-btn text-[var(--color-primary)] transition-colors"
                                title="Open Link"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}

                            <button
                              onClick={() => {
                                setEditingEntry(entry);
                                setAddEntryModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors cursor-pointer"
                              title="Edit Entry Details"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            <button
                              onClick={() => {
                                setActiveEntry(entry);
                                setUpdateModalOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg neu-btn text-xs font-medium text-[var(--color-primary)] flex items-center gap-1 cursor-pointer"
                              title="Update Status"
                            >
                              <Edit2 className="h-3 w-3" />
                              <span>Status</span>
                            </button>

                            <button
                              onClick={() => {
                                if (confirm(`Delete entry "${entry.hotel_name}"?`)) {
                                  softDeleteEntryMutation.mutate(entry.id);
                                }
                              }}
                              className="p-1.5 rounded-lg neu-btn text-[var(--color-text-tertiary)] hover:text-red-400 transition-colors cursor-pointer"
                              title="Delete Entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 2: MY FILES */}
          {activeTab === 'files' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                  <span className="hidden md:inline">TripO Lead Files</span>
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
                <EmptyState icon={FolderOpen} title="No files in TripO Lead" description="Upload a file to TripO Lead to get started." />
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

          {/* TAB 3: META (Synced from Meta Ads -> TripO Campaigns) */}
          {activeTab === 'meta' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                    <span className="hidden md:inline">TripO Lead Meta</span>
                    <span className="md:hidden">Meta</span>
                  </h1>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    Leads generated from TripO Meta Ads campaigns ({metaCampaignLeads.length})
                  </p>
                </div>
              </div>

              {loadingMetaLeads ? (
                <div className="grid grid-cols-1 gap-2.5">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <FileCardSkeleton key={i} />
                  ))}
                </div>
              ) : metaCampaignLeads.length === 0 ? (
                <EmptyState
                  icon={Megaphone}
                  title="No Meta campaign leads yet"
                  description="TripO leads added inside Meta Ads campaigns will appear here automatically."
                />
              ) : (
                <div className="neu-card rounded-xl overflow-hidden border border-[var(--color-border-light)]">
                  <div className="divide-y divide-[var(--color-border-light)]">
                    {metaCampaignLeads.map((lead) => (
                      <div
                        key={lead.linkId}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-xs font-semibold text-[var(--color-text-primary)] truncate">
                              {lead.companyName}
                            </h4>
                            <span className="inline-flex items-center gap-1 rounded bg-[#00E5F0]/15 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-semibold text-[#00E5F0]">
                              <Megaphone className="h-2.5 w-2.5" />
                              {lead.campaignName}
                            </span>
                            {lead.service && (
                              <span className="rounded bg-[#0D0D0D] border border-[#252525] px-2 py-0.5 text-[10px] text-[#BDBDBD]">
                                {lead.service}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-secondary)]">
                            {lead.mobileNumber && (
                              <a
                                href={formatTelUri(lead.mobileNumber)}
                                className="inline-flex items-center gap-1 text-[var(--color-primary)] hover:underline"
                              >
                                <Phone className="h-3 w-3" />
                                <span>{lead.mobileNumber}</span>
                              </a>
                            )}
                            <span>
                              {[lead.area, lead.district, lead.state].filter(Boolean).join(', ')}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-[var(--color-text-tertiary)] whitespace-nowrap">
                            {formatDate(lead.leadCreatedAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedMetaLeadItem(lead)}
                            className="inline-flex items-center gap-1 rounded-lg neu-btn px-2.5 py-1.5 text-[11px] font-medium text-[#00E5F0] cursor-pointer"
                            title="View Campaign Details"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Campaign</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: TRASH */}
          {activeTab === 'trash' && (
            <div className="space-y-4">
              <h1 className="text-base md:text-lg font-semibold text-[var(--color-text-primary)]">
                <span className="hidden md:inline">TripO Lead Trash</span>
                <span className="md:hidden">Trash</span>
              </h1>

              {trashFiles.length === 0 && trashEntries.length === 0 ? (
                <EmptyState icon={Trash2} title="Trash is empty" description="Deleted items in TripO Lead will appear here." />
              ) : (
                <div className="space-y-4">
                  {/* Deleted Entries Section */}
                  {trashEntries.length > 0 && (
                    <div className="neu-card rounded-xl overflow-hidden border border-[var(--color-border-light)]">
                      <div className="p-2.5 bg-[#0D0D0D] border-b border-[var(--color-border-light)] font-semibold text-xs text-[var(--color-text-primary)] uppercase tracking-wider">
                        Deleted Entries ({trashEntries.length})
                      </div>
                      <div className="divide-y divide-[var(--color-border-light)]">
                        {trashEntries.map((entry) => (
                          <div key={entry.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-xs font-medium text-[var(--color-text-primary)] truncate">{entry.hotel_name}</h4>
                                {entry.professional && (
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/30">
                                    {entry.professional}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[var(--color-text-secondary)]">
                                {entry.district} &middot; {entry.area} {entry.mobile_number ? `· ${entry.mobile_number}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => restoreEntryMutation.mutate(entry.id)}
                                className="p-1.5 rounded-lg neu-btn text-[#00E676] flex items-center justify-center cursor-pointer transition-colors"
                                title="Restore"
                                aria-label="Restore"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => setPermDeleteTarget({ type: 'entry', id: entry.id, name: entry.hotel_name, item: entry })}
                                className="p-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                                title="Permanent Delete"
                                aria-label="Permanent Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Deleted Files Section */}
                  {trashFiles.length > 0 && (
                    <div className="neu-card rounded-xl overflow-hidden border border-[var(--color-border-light)]">
                      <div className="p-2.5 bg-[#0D0D0D] border-b border-[var(--color-border-light)] font-semibold text-xs text-[var(--color-text-primary)] uppercase tracking-wider">
                        Deleted Files ({trashFiles.length})
                      </div>
                      <div className="divide-y divide-[var(--color-border-light)]">
                        {trashFiles.map((file) => (
                          <div key={file.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--color-primary)]/5 transition-colors">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="h-9 w-9 neu-circle flex items-center justify-center shrink-0">
                                <FileIcon extension={file.extension} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <span className="text-xs font-medium text-[var(--color-text-primary)] truncate block" title={file.name}>
                                  {file.name}
                                </span>
                                <span className="text-[11px] text-[var(--color-text-tertiary)]">
                                  {formatBytes(file.size_bytes)} &middot; {formatDate(file.updated_at)}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => restoreFile(file.id).then(() => queryClient.invalidateQueries({ queryKey: ['tripoLeadTrashFiles', task.id] }))}
                                className="p-1.5 rounded-lg neu-btn text-[#00E676] flex items-center justify-center cursor-pointer transition-colors"
                                title="Restore"
                                aria-label="Restore"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => setPermDeleteTarget({ type: 'file', id: file.id, name: file.name, item: file })}
                                className="p-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                                title="Permanent Delete"
                                aria-label="Permanent Delete"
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
        </main>
      </div>

      {/* TripO Lead Mobile Bottom Navigation */}
      <TripoLeadMobileBottomNav
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setOpenedFolder(null);
        }}
      />

      {/* TripO Lead Entry Creation / Edit Modal */}
      <TripoLeadEntryModal
        open={addEntryModalOpen}
        onClose={() => {
          setAddEntryModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={async (data) => {
          if (editingEntry) {
            await updateEntryDetailsMutation.mutateAsync({ entryId: editingEntry.id, data });
          } else {
            await addEntryMutation.mutateAsync(data);
          }
        }}
        initialData={editingEntry}
        isSubmitting={addEntryMutation.isPending || updateEntryDetailsMutation.isPending}
      />

      {/* TripO Lead Entry Status Update Modal */}
      <TripoLeadUpdateModal
        open={updateModalOpen}
        onClose={() => {
          setUpdateModalOpen(false);
          setActiveEntry(null);
        }}
        onSave={async (data) => {
          await updateEntryMutation.mutateAsync(data);
        }}
        entry={activeEntry}
        isSubmitting={updateEntryMutation.isPending}
      />

      {/* Create Folder Modal */}
      <TripoLeadCreateFolderModal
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
          queryClient.invalidateQueries({ queryKey: ['tripoLeadFolderFiles', task.id, openedFolder?.id] });
          queryClient.invalidateQueries({ queryKey: ['tripoLeadFiles', task.id] });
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

      {/* Permanent Delete Confirmation Modal */}
      {permDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75" onClick={() => setPermDeleteTarget(null)} />
          <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                Permanent Delete Confirmation
              </h3>
              <button
                onClick={() => setPermDeleteTarget(null)}
                className="h-7 w-7 neu-circle text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                aria-label="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs text-[var(--color-text-secondary)]">
                Are you sure you want to permanently delete this item?
              </p>
              <div className="p-2.5 rounded-lg neu-pressed border border-red-500/30">
                <span className="text-xs font-medium text-[var(--color-text-primary)] break-all">
                  "{permDeleteTarget.name}"
                </span>
              </div>
              <p className="text-[11px] text-red-400">
                This item will be permanently removed and cannot be recovered.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-border-light)]">
              <button
                type="button"
                onClick={() => setPermDeleteTarget(null)}
                className="px-4 py-2 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (permDeleteTarget.type === 'entry') {
                    permanentDeleteEntryMutation.mutate(permDeleteTarget.id);
                  } else {
                    permanentDeleteFileMutation.mutate(permDeleteTarget.item);
                  }
                  setPermDeleteTarget(null);
                }}
                className="px-4 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                Permanent Delete
              </button>
            </div>
          </div>
        </div>
      )}
      <MetaCampaignQuickDetailModal
        leadItem={selectedMetaLeadItem}
        onClose={() => setSelectedMetaLeadItem(null)}
      />
    </div>
  );
}

