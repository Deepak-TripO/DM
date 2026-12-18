import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '@/services/categoryService';
import { formatDate } from '@/utils';
import type { CategoryItem, FileCategory } from '@/types';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  Loader2,
  X,
  FileText,
  Image,
  Video,
  Music,
  FileType,
  FileSpreadsheet,
  Presentation,
  FileArchive,
  FileCode,
  File,
} from 'lucide-react';
import { toast } from 'sonner';

const categoryTypeOptions: { value: FileCategory; label: string; icon: typeof File }[] = [
  { value: 'document', label: 'Document', icon: FileText },
  { value: 'image', label: 'Image', icon: Image },
  { value: 'video', label: 'Video', icon: Video },
  { value: 'audio', label: 'Audio', icon: Music },
  { value: 'pdf', label: 'PDF Document', icon: FileType },
  { value: 'spreadsheet', label: 'Spreadsheet', icon: FileSpreadsheet },
  { value: 'presentation', label: 'Presentation', icon: Presentation },
  { value: 'archive', label: 'Archive & ZIP', icon: FileArchive },
  { value: 'code', label: 'Source Code', icon: FileCode },
  { value: 'other', label: 'Other', icon: File },
];

export default function AdminCategories() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Inactive'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [type, setType] = useState<FileCategory>('document');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [nameError, setNameError] = useState('');

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ['adminCategories'],
    queryFn: getCategories,
  });

  const createMutation = useMutation({
    mutationFn: createCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminCategories'] });
      toast.success('Category created successfully');
      closeModal();
    },
    onError: () => {
      toast.error('Failed to create category');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { id: string; updates: Partial<CategoryItem> }) =>
      updateCategory(vars.id, vars.updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminCategories'] });
      toast.success('Category updated successfully');
      closeModal();
    },
    onError: () => {
      toast.error('Failed to update category');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminCategories'] });
      toast.success('Category deleted');
    },
    onError: () => {
      toast.error('Failed to delete category');
    },
  });

  const openAddModal = () => {
    setEditingCategory(null);
    setName('');
    setType('document');
    setStatus('Active');
    setNameError('');
    setIsModalOpen(true);
  };

  const openEditModal = (cat: CategoryItem) => {
    setEditingCategory(cat);
    setName(cat.name);
    setType(cat.type);
    setStatus(cat.status);
    setNameError('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingCategory(null);
    setName('');
    setNameError('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Category name cannot be empty');
      return;
    }

    // Check duplicate name
    const duplicate = categories.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase() && c.id !== editingCategory?.id
    );
    if (duplicate) {
      setNameError('A category with this name already exists');
      return;
    }

    if (editingCategory) {
      updateMutation.mutate({
        id: editingCategory.id,
        updates: { name: trimmed, type, status },
      });
    } else {
      createMutation.mutate({ name: trimmed, type, status });
    }
  };

  const toggleStatus = (cat: CategoryItem) => {
    const nextStatus = cat.status === 'Active' ? 'Inactive' : 'Active';
    updateMutation.mutate({
      id: cat.id,
      updates: { status: nextStatus },
    });
  };

  const filteredCategories = categories.filter((cat) => {
    const matchesSearch = cat.name.toLowerCase().includes(searchQuery.toLowerCase()) || cat.type.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || cat.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-3.5 md:p-5 space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="text-lg font-semibold text-[var(--color-text-primary)]">Category Management</h1>

        <button
          onClick={openAddModal}
          className="flex items-center justify-center gap-1.5 rounded-lg neu-btn-primary px-3.5 py-2 text-xs font-semibold text-black shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Category</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search categories by name or type..."
            className="w-full rounded-lg neu-input py-2 pl-9 pr-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
          />
        </div>

        <div className="flex gap-2">
          {(['all', 'Active', 'Inactive'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'neu-pressed text-[var(--color-primary)] border-[var(--color-primary)]'
                  : 'neu-btn text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              {st === 'all' ? 'All Status' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Categories Table */}
      <div className="neu-table-container">
        {isLoading ? (
          <div className="p-6 text-center text-xs text-[var(--color-text-tertiary)] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--color-primary)]" />
            Loading categories...
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--color-text-tertiary)]">
            No categories found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs neu-table">
              <thead>
                <tr className="border-b border-[var(--color-border-light)] text-[11px] font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider">
                  <th className="px-4 py-2.5">Category Name</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Created Date</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-light)]">
                {filteredCategories.map((cat) => {
                  const typeOpt = categoryTypeOptions.find((t) => t.value === cat.type);
                  const Icon = typeOpt?.icon || File;

                  return (
                    <tr key={cat.id} className="transition-colors">
                      <td className="px-4 py-2.5 font-medium text-[var(--color-text-primary)]">
                        <div className="flex items-center gap-2.5">
                          <Icon className="h-3.5 w-3.5 text-[var(--color-primary)] shrink-0" />
                          <span>{cat.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="rounded-md neu-badge text-[11px] text-[var(--color-text-secondary)] capitalize">
                          {cat.type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          onClick={() => toggleStatus(cat)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                            cat.status === 'Active'
                              ? 'bg-[#00E676]/10 text-[#00E676] border-[#00E676]/30'
                              : 'bg-[#141414] text-[#BDBDBD] border-[#252525]'
                          }`}
                          title="Click to toggle status"
                        >
                          {cat.status === 'Active' ? (
                            <CheckCircle className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          <span>{cat.status}</span>
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[var(--color-text-tertiary)]">
                        {formatDate(cat.created_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openEditModal(cat)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg neu-circle text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors cursor-pointer"
                            title="Edit Category"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Delete category "${cat.name}"?`)) {
                                deleteMutation.mutate(cat.id);
                              }
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg neu-circle text-[var(--color-danger)] hover:text-red-400 transition-colors cursor-pointer"
                            title="Delete Category"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Category Dialog Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl neu-modal p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border-light)] mb-4">
              <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                {editingCategory ? 'Edit Category' : 'Add Category'}
              </h2>
              <button
                onClick={closeModal}
                className="flex h-7 w-7 items-center justify-center rounded-lg neu-circle text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                  Category Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  placeholder="e.g. Legal Documents"
                  className="w-full rounded-lg neu-input py-2 px-3 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
                  autoFocus
                />
                {nameError && (
                  <p className="mt-1 text-xs text-red-500">{nameError}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                  Category Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as FileCategory)}
                  className="w-full rounded-lg neu-input py-2 px-3 text-xs text-[var(--color-text-primary)]"
                >
                  {categoryTypeOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-secondary)] mb-1">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
                  className="w-full rounded-lg neu-input py-2 px-3 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-border-light)] mt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg neu-btn px-3.5 py-2 text-xs font-medium text-[var(--color-text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg neu-btn-primary px-4 py-2 text-xs font-semibold text-black disabled:opacity-60 cursor-pointer"
                >
                  {(createMutation.isPending || updateMutation.isPending) && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>{editingCategory ? 'Save Changes' : 'Save Category'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
