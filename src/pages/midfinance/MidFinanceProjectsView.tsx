import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidFinanceProjects,
  createMidFinanceProject,
  deleteMidFinanceProject,
  type MidFinanceProject,
} from '@/services/midFinanceProjectService';
import { formatDate } from '@/utils';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  FolderPlus,
  Plus,
  Search,
  Trash2,
  FolderKanban,
  Upload,
  X,
  Loader2,
  ArrowRight,
  ImageIcon,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidFinanceProjectsViewProps {
  taskId?: string;
  onOpenProject: (project: MidFinanceProject) => void;
}

export function MidFinanceProjectsView({
  taskId,
  onOpenProject,
}: MidFinanceProjectsViewProps) {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState<MidFinanceProject | null>(null);

  // Form State
  const [companyName, setCompanyName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [companyLogo, setCompanyLogo] = useState<string | undefined>(undefined);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  // Query Project Folders
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['midFinanceProjects', taskId, searchQuery],
    queryFn: () => getMidFinanceProjects(taskId, searchQuery),
  });

  // Create Project Mutation
  const createMutation = useMutation({
    mutationFn: () =>
      createMidFinanceProject({
        company_name: companyName,
        project_name: projectName,
        company_logo: companyLogo,
        task_id: taskId,
      }),
    onSuccess: (newProject) => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      setCreateModalOpen(false);
      resetForm();
      toast.success(`Project "${newProject.project_name}" created successfully`);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to create project folder');
    },
  });

  // Delete Project Mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMidFinanceProject(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      setDeletingProject(null);
      toast.success('Project folder deleted successfully');
    },
    onError: () => toast.error('Failed to delete project folder'),
  });

  const resetForm = () => {
    setCompanyName('');
    setProjectName('');
    setCompanyLogo(undefined);
    setLogoPreview(null);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a valid image file (PNG, JPG, SVG, WebP)');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size must be less than 5MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setCompanyLogo(result);
      setLogoPreview(result);
    };
    reader.readAsDataURL(file);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      toast.error('Company Name is required');
      return;
    }
    if (!projectName.trim()) {
      toast.error('Project Name is required');
      return;
    }
    createMutation.mutate();
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-white">
            Projects
          </h1>
        </div>

        <button
          onClick={() => {
            resetForm();
            setCreateModalOpen(true);
          }}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>Create Project Folder</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#BDBDBD]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search projects by company or project name..."
          className="w-full rounded-lg bg-[#0D0D0D] border border-[#252525] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
        />
      </div>

      {/* Projects Grid / List */}
      {isLoading ? (
        <div className="flex h-40 w-full items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[220px]">
          <FolderKanban className="h-8 w-8 text-[#00E5F0] mb-3" />
          <h3 className="text-sm font-semibold text-white">
            No project folders yet
          </h3>
          <button
            onClick={() => {
              resetForm();
              setCreateModalOpen(true);
            }}
            className="mt-4 flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Project Folder</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <div
              key={project.id}
              onClick={() => onOpenProject(project)}
              className="group relative flex flex-col justify-between rounded-xl bg-[#0D0D0D] p-4 text-left transition-colors cursor-pointer border border-[#252525] hover:border-[#00E5F0]"
            >
              {/* Card Top: Logo & Delete Action */}
              <div className="flex items-start justify-between gap-2.5 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {project.company_logo ? (
                    <img
                      src={project.company_logo}
                      alt={project.company_name}
                      className="h-10 w-10 rounded-lg object-contain border border-[#252525] p-0.5 bg-white shrink-0"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#00E5F0]/15 text-[#00E5F0] font-semibold text-xs shrink-0 border border-[#00E5F0]/30">
                      {project.company_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#00E5F0] uppercase tracking-wider truncate">
                      {project.company_name}
                    </p>
                    <h3 className="truncate text-sm font-semibold text-white">
                      {project.project_name}
                    </h3>
                  </div>
                </div>

                {/* Delete button (stop click propagation) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeletingProject(project);
                  }}
                  className="rounded-lg p-1.5 bg-black border border-[#252525] text-[#BDBDBD] hover:text-red-400 hover:border-red-500/40 transition-colors shrink-0 cursor-pointer"
                  title="Delete project folder"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Card Middle: Financial Preview & Date */}
              <div className="space-y-1.5 py-2 border-t border-[#252525]">
                <div className="flex items-center justify-between text-xs text-[#BDBDBD]">
                  <span>Project Amount</span>
                  <span className="text-xs font-semibold text-white">
                    {formatCurrency(project.total_amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#BDBDBD]">
                  <span>Created</span>
                  <span>{formatDate(project.created_at)}</span>
                </div>
              </div>

              {/* Card Bottom: Open Folder Link */}
              <div className="flex items-center justify-between pt-2.5 border-t border-[#252525] text-xs font-medium text-[#00E5F0]">
                <span>Open Project Folder</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Project Folder Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/75"
            onClick={() => !createMutation.isPending && setCreateModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#252525] pb-3">
              <h3 className="text-sm font-semibold text-white">
                Create Project Folder
              </h3>
              {!createMutation.isPending && (
                <button
                  onClick={() => setCreateModalOpen(false)}
                  className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Form */}
            <form onSubmit={handleFormSubmit} className="space-y-3 text-xs">
              {/* Company Name */}
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Company Name *
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Acme Corporation"
                  required
                  autoFocus
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              {/* Project Name */}
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Project Name *
                </label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Mobile App Redesign"
                  required
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
              </div>

              {/* Company Logo Upload & Preview */}
              <div>
                <label className="mb-1 block text-[#BDBDBD] font-medium">
                  Company Logo (Optional)
                </label>
                {logoPreview ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-lg bg-black border border-[#252525]">
                    <img
                      src={logoPreview}
                      alt="Logo preview"
                      className="h-10 w-10 rounded-lg object-contain bg-white p-0.5 border border-[#252525]"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-white">Logo uploaded</p>
                      <label className="text-[11px] font-medium text-[#00E5F0] hover:underline cursor-pointer">
                        Change logo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCompanyLogo(undefined);
                        setLogoPreview(null);
                      }}
                      className="p-1 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer"
                      title="Remove logo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-3.5 rounded-lg bg-black border border-dashed border-[#252525] cursor-pointer hover:border-[#00E5F0] transition-colors">
                    <Upload className="h-5 w-5 text-[#00E5F0] mb-1" />
                    <span className="text-xs font-medium text-white">
                      Click to upload company logo
                    </span>
                    <span className="text-[10px] text-[#BDBDBD] mt-0.5">
                      PNG, JPG, SVG or WebP (max 5MB)
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  disabled={createMutation.isPending}
                  className="flex-1 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-2 text-xs font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || !companyName.trim() || !projectName.trim()}
                  className="flex-1 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                >
                  {createMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Project</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={!!deletingProject}
        onClose={() => setDeletingProject(null)}
        onConfirm={() => deletingProject && deleteMutation.mutate(deletingProject.id)}
        title="Delete project folder?"
        description={`Are you sure you want to delete "${deletingProject?.project_name}" (${deletingProject?.company_name})? All payment schedules, uploaded documents, invoices, and expenses for this project will be permanently removed.`}
        confirmLabel="Delete Project"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
