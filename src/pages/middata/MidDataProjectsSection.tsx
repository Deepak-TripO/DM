import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMidFinanceProjects,
  getMidFinanceProjectById,
  createMidFinanceProject,
  deleteMidFinanceProject,
  updateMidFinanceProjectStatus,
  normalizeProjectStatus,
  type MidFinanceProject,
  type MidFinanceProjectStatus,
} from '@/services/midFinanceProjectService';
import { MidDataProjectDetailView } from './MidDataProjectDetailView';
import { formatDate } from '@/utils';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';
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
  ArrowLeft,
  AlertCircle,
  RefreshCw,
  MapPin,
  Phone,
} from 'lucide-react';
import { toast } from 'sonner';

interface MidDataProjectsSectionProps {
  taskId?: string;
  resetSignal?: number;
}

interface ProjectFormErrors {
  company_name?: string;
  project_name?: string;
  address?: string;
  mobile_number?: string;
}

function isValidMobileNumber(value: string): boolean {
  const digitsOnly = value.replace(/\D/g, '');
  return digitsOnly.length >= 10 && digitsOnly.length <= 15;
}

/**
 * MID DATA -> Project section with isolated Create Project Folder fields
 * (1. Company Name, 2. Project Name, 3. Address, 4. Mobile Number).
 */
export function MidDataProjectsSection({ taskId, resetSignal }: MidDataProjectsSectionProps) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const openedProjectId = searchParams.get('projectId') || '';

  const [searchQuery, setSearchQuery] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState<MidFinanceProject | null>(null);
  const [fallbackProject, setFallbackProject] = useState<MidFinanceProject | null>(null);
  const [updatingStatusProjectId, setUpdatingStatusProjectId] = useState<string | null>(null);

  // Create Project Folder Form State (exact required order)
  const [companyName, setCompanyName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [address, setAddress] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [companyLogo, setCompanyLogo] = useState<string | undefined>(undefined);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<ProjectFormErrors>({});

  const prevResetSignalRef = useRef(resetSignal ?? 0);
  const createLockRef = useRef(false);

  // Only reset back to the Project list when the user explicitly clicks Project in navigation
  useEffect(() => {
    const currentSignal = resetSignal ?? 0;
    if (currentSignal > 0 && currentSignal !== prevResetSignalRef.current) {
      prevResetSignalRef.current = currentSignal;
      setFallbackProject(null);
      setSearchParams(
        (prev) => {
          if (!prev.has('projectId')) return prev;
          const next = new URLSearchParams(prev);
          next.delete('projectId');
          return next;
        },
        { replace: true }
      );
    } else {
      prevResetSignalRef.current = currentSignal;
    }
  }, [resetSignal, setSearchParams]);

  // Query Project Folders (shares underlying records with midFinanceProjectService)
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['midFinanceProjects', taskId, searchQuery],
    queryFn: () => getMidFinanceProjects(taskId, searchQuery),
  });

  const { data: allProjects = [], isLoading: loadingAllProjects } = useQuery({
    queryKey: ['midFinanceProjects', taskId, ''],
    queryFn: () => getMidFinanceProjects(taskId, ''),
    enabled: Boolean(openedProjectId),
  });

  // Always fetch the opened project directly by its unique ID rather than relying on stale lists
  const {
    data: fetchedProjectById,
    isLoading: loadingOpenedProject,
    isError: isOpenedProjectError,
    refetch: refetchOpenedProject,
  } = useQuery({
    queryKey: ['midFinanceProject', openedProjectId],
    queryFn: () => getMidFinanceProjectById(openedProjectId),
    enabled: Boolean(openedProjectId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const listMatchedProject = openedProjectId
    ? allProjects.find((p) => p.id === openedProjectId) ||
      projects.find((p) => p.id === openedProjectId) ||
      (fallbackProject?.id === openedProjectId ? fallbackProject : null)
    : null;

  const activeOpenedProject = openedProjectId
    ? fetchedProjectById || listMatchedProject
    : null;

  // Create Project Mutation
  const createMutation = useMutation({
    mutationFn: () =>
      createMidFinanceProject({
        company_name: companyName.trim(),
        project_name: projectName.trim(),
        address: address.trim(),
        mobile_number: mobileNumber.trim(),
        company_logo: companyLogo,
        task_id: taskId,
      }),
    onSuccess: (newProject) => {
      queryClient.setQueryData(['midFinanceProject', newProject.id], newProject);
      queryClient.setQueriesData<MidFinanceProject[]>(
        { queryKey: ['midFinanceProjects'] },
        (old) => {
          if (!old) return [newProject];
          if (old.some((p) => p.id === newProject.id)) return old;
          return [newProject, ...old];
        }
      );
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      setCreateModalOpen(false);
      resetForm();
      toast.success(`Project "${newProject.project_name}" created successfully`);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create project folder');
    },
    onSettled: () => {
      createLockRef.current = false;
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

  // Active / Inactive Status Mutation (persists independently per project)
  const statusMutation = useMutation({
    mutationFn: ({
      projectId,
      status,
    }: {
      projectId: string;
      status: MidFinanceProjectStatus;
    }) => updateMidFinanceProjectStatus(projectId, status),
    onMutate: ({ projectId, status }) => {
      setUpdatingStatusProjectId(projectId);
      queryClient.setQueriesData<MidFinanceProject[]>(
        { queryKey: ['midFinanceProjects'] },
        (old) =>
          old
            ? old.map((proj) => (proj.id === projectId ? { ...proj, status } : proj))
            : old
      );
      queryClient.setQueryData<MidFinanceProject | null>(
        ['midFinanceProject', projectId],
        (old) => (old ? { ...old, status } : old)
      );
      setFallbackProject((prev) =>
        prev && prev.id === projectId ? { ...prev, status } : prev
      );
    },
    onSuccess: (savedStatus, { projectId }) => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      queryClient.invalidateQueries({ queryKey: ['midFinanceProject', projectId] });
      const targetProj =
        projects.find((p) => p.id === projectId) ||
        allProjects.find((p) => p.id === projectId) ||
        fallbackProject;
      toast.success(`${targetProj?.project_name || 'Project'} marked as ${savedStatus}`);
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ['midFinanceProjects'] });
      toast.error('Failed to update project status');
    },
    onSettled: () => {
      setUpdatingStatusProjectId(null);
    },
  });

  const handleStatusChange = (
    e: React.MouseEvent,
    project: MidFinanceProject,
    nextStatus: MidFinanceProjectStatus
  ) => {
    e.stopPropagation();
    const currentStatus = normalizeProjectStatus(project.status);
    if (currentStatus === nextStatus || updatingStatusProjectId === project.id) return;
    statusMutation.mutate({ projectId: project.id, status: nextStatus });
  };

  const renderStatusControl = (project: MidFinanceProject) => {
    const currentStatus = normalizeProjectStatus(project.status);
    const isBusy = updatingStatusProjectId === project.id;
    return (
      <div
        role="group"
        aria-label={`Project status for ${project.project_name}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1 rounded-xl neu-pressed p-1"
      >
        <button
          type="button"
          onClick={(e) => handleStatusChange(e, project, 'Active')}
          disabled={isBusy}
          aria-pressed={currentStatus === 'Active'}
          className={cn(
            'rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-all cursor-pointer disabled:opacity-60',
            currentStatus === 'Active'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-[var(--color-text-secondary)] hover:text-emerald-600'
          )}
        >
          Active
        </button>
        <button
          type="button"
          onClick={(e) => handleStatusChange(e, project, 'Inactive')}
          disabled={isBusy}
          aria-pressed={currentStatus === 'Inactive'}
          className={cn(
            'rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-all cursor-pointer disabled:opacity-60',
            currentStatus === 'Inactive'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-[var(--color-text-secondary)] hover:text-rose-600'
          )}
        >
          Inactive
        </button>
      </div>
    );
  };

  const resetForm = () => {
    setCompanyName('');
    setProjectName('');
    setAddress('');
    setMobileNumber('');
    setCompanyLogo(undefined);
    setLogoPreview(null);
    setFormErrors({});
  };

  const handleOpenProject = (project: MidFinanceProject) => {
    setFallbackProject(project);
    queryClient.setQueryData(['midFinanceProject', project.id], project);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.set('projectId', project.id);
      return next;
    });
  };

  const handleCloseProject = () => {
    setFallbackProject(null);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('projectId');
      return next;
    });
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
    if (createLockRef.current || createMutation.isPending) return;
    const nextErrors: ProjectFormErrors = {};
    if (!companyName.trim()) nextErrors.company_name = 'Company Name is required.';
    if (!projectName.trim()) nextErrors.project_name = 'Project Name is required.';
    if (!address.trim()) nextErrors.address = 'Address is required.';
    if (!mobileNumber.trim()) {
      nextErrors.mobile_number = 'Mobile Number is required.';
    } else if (!isValidMobileNumber(mobileNumber)) {
      nextErrors.mobile_number = 'Please enter a valid 10–15 digit mobile number.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      toast.error('Please fill in all required project fields');
      return;
    }

    setFormErrors({});
    createLockRef.current = true;
    createMutation.mutate();
  };

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);

  if (openedProjectId) {
    if (activeOpenedProject) {
      const openedStatus = normalizeProjectStatus(activeOpenedProject.status);
      const statusBadge = (
        <span
          className={cn(
            'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider',
            openedStatus === 'Active'
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
          )}
        >
          {openedStatus}
        </span>
      );

      return (
        <MidDataProjectDetailView
          key={activeOpenedProject.id}
          project={activeOpenedProject}
          taskId={taskId || ''}
          statusBadge={statusBadge}
          statusControl={renderStatusControl(activeOpenedProject)}
          onBack={handleCloseProject}
        />
      );
    }

    if (loadingOpenedProject || loadingAllProjects || isLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-24 space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#8B5CF6]" />
          <p className="text-xs font-bold text-[var(--color-text-secondary)]">
            Opening project folder...
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-3xl neu-card p-8 text-center flex flex-col items-center justify-center space-y-4 max-w-md mx-auto my-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-circle text-red-500">
          <AlertCircle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-black text-[var(--color-text-primary)]">
            {isOpenedProjectError ? 'Unable to load project folder' : 'Project folder not found'}
          </h2>
          <p className="text-xs font-semibold text-[var(--color-text-secondary)]">
            {isOpenedProjectError
              ? 'An error occurred while fetching this project. Please retry.'
              : 'This project folder could not be found or may have been deleted.'}
          </p>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => refetchOpenedProject()}
            className="flex items-center gap-1.5 rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white shadow-md cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={handleCloseProject}
            className="flex items-center gap-1.5 rounded-xl neu-btn px-4 py-2 text-xs font-bold text-[var(--color-text-primary)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Projects</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--color-text-primary)]">
            Projects
          </h1>
          <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">
            Manage project folders, financial details, payment schedules &amp; invoices
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetForm();
            setCreateModalOpen(true);
          }}
          className="flex items-center justify-center gap-2 rounded-2xl neu-btn-primary px-4 py-2.5 text-xs font-bold text-white shadow-md hover:scale-[1.02] transition-all cursor-pointer"
        >
          <FolderPlus className="h-4 w-4" />
          <span>Create Project Folder</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search projects by company or project name..."
          className="w-full rounded-xl neu-input py-2 pl-9 pr-3 text-xs font-medium text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
        />
      </div>

      {/* Projects Grid / List */}
      {isLoading ? (
        <div className="flex h-48 w-full items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-3xl neu-card p-12 text-center flex flex-col items-center justify-center min-h-[280px]">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl neu-circle text-[var(--color-primary)]">
            <FolderKanban className="h-8 w-8 text-[#8B5CF6]" />
          </div>
          <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">
            No project folders yet
          </h3>
          <p className="mt-1 text-xs font-semibold text-[var(--color-text-secondary)] max-w-md">
            Create your first project folder to track total project amounts, payment schedules,
            documents, invoices, and expenses.
          </p>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setCreateModalOpen(true);
            }}
            className="mt-5 flex items-center gap-1.5 rounded-xl neu-btn-primary px-4 py-2 text-xs font-bold text-white shadow-md hover:scale-[1.02] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Create Project Folder</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((project) => {
            const projectStatus = normalizeProjectStatus(project.status);
            return (
              <div
                key={project.id}
                onClick={() => handleOpenProject(project)}
                className="group relative flex flex-col justify-between rounded-3xl neu-card p-5 text-left transition-all hover:scale-[1.01] hover:neu-pressed cursor-pointer border border-transparent hover:border-[#8B5CF6]/30 shadow-md"
              >
                {/* Card Top: Logo & Delete Action */}
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {project.company_logo ? (
                      <img
                        src={project.company_logo}
                        alt={project.company_name}
                        className="h-12 w-12 rounded-2xl object-cover neu-flat border border-[var(--color-border-light)]/40 p-1 bg-white shrink-0"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-circle bg-[#F3E8FF] text-[#8B5CF6] font-black text-sm shrink-0">
                        {project.company_name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-[#8B5CF6] uppercase tracking-wider truncate">
                        {project.company_name}
                      </p>
                      <h3 className="truncate text-base font-black text-[var(--color-text-primary)]">
                        {project.project_name}
                      </h3>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeletingProject(project);
                    }}
                    className="rounded-xl p-2 neu-btn text-red-500 hover:text-red-600 hover:bg-red-500/10 transition-colors shrink-0"
                    title="Delete project folder"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Card Middle: Financial Preview, Address/Mobile, Created & Read-Only Status */}
                <div className="space-y-2 py-2 border-t border-[var(--color-border-light)]/40">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--color-text-secondary)]">
                    <span>Project Amount</span>
                    <span className="text-sm font-black text-[var(--color-text-primary)]">
                      {formatCurrency(project.total_amount)}
                    </span>
                  </div>
                  {project.address && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-text-secondary)] truncate">
                      <MapPin className="h-3 w-3 shrink-0 text-[#8B5CF6]" />
                      <span className="truncate">{project.address}</span>
                    </div>
                  )}
                  {project.mobile_number && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-text-secondary)] truncate">
                      <Phone className="h-3 w-3 shrink-0 text-emerald-600" />
                      <span className="truncate">{project.mobile_number}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--color-text-tertiary)]">
                    <span>Created</span>
                    <span>{formatDate(project.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--color-text-secondary)]">
                    <span>Status</span>
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider',
                        projectStatus === 'Active'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                      )}
                    >
                      {projectStatus}
                    </span>
                  </div>
                </div>

                {/* Card Bottom: Open Folder Link */}
                <div className="flex items-center justify-between pt-3 border-t border-[var(--color-border-light)]/40 text-xs font-bold text-[#8B5CF6]">
                  <span>Open Project Folder</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Project Folder Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => !createMutation.isPending && setCreateModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl neu-modal p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--color-border-light)]/40 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl neu-circle text-[#8B5CF6]">
                  <FolderPlus className="h-4.5 w-4.5" />
                </div>
                <h2 className="text-base font-black text-[var(--color-text-primary)]">
                  Create Project Folder
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                disabled={createMutation.isPending}
                className="p-1.5 rounded-xl neu-btn text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form (1. Company Name, 2. Project Name, 3. Address, 4. Mobile Number) */}
            <form onSubmit={handleFormSubmit} className="space-y-4 text-xs font-bold" noValidate>
              {/* 1. Company Name */}
              <div>
                <label
                  htmlFor="mid-data-project-company"
                  className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  1. Company Name *
                </label>
                <input
                  id="mid-data-project-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    setFormErrors((prev) => ({ ...prev, company_name: undefined }));
                  }}
                  placeholder="e.g. Acme Corporation"
                  required
                  autoFocus
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                />
                {formErrors.company_name && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">
                    {formErrors.company_name}
                  </p>
                )}
              </div>

              {/* 2. Project Name */}
              <div>
                <label
                  htmlFor="mid-data-project-name"
                  className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  2. Project Name *
                </label>
                <input
                  id="mid-data-project-name"
                  type="text"
                  value={projectName}
                  onChange={(e) => {
                    setProjectName(e.target.value);
                    setFormErrors((prev) => ({ ...prev, project_name: undefined }));
                  }}
                  placeholder="e.g. Mobile App Redesign"
                  required
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                />
                {formErrors.project_name && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">
                    {formErrors.project_name}
                  </p>
                )}
              </div>

              {/* 3. Address */}
              <div>
                <label
                  htmlFor="mid-data-project-address"
                  className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  3. Address *
                </label>
                <textarea
                  id="mid-data-project-address"
                  rows={2}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    setFormErrors((prev) => ({ ...prev, address: undefined }));
                  }}
                  placeholder="e.g. 45, Business Avenue, Chennai, Tamil Nadu - 600001"
                  required
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none resize-none"
                />
                {formErrors.address && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">{formErrors.address}</p>
                )}
              </div>

              {/* 4. Mobile Number */}
              <div>
                <label
                  htmlFor="mid-data-project-mobile"
                  className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider"
                >
                  4. Mobile Number *
                </label>
                <input
                  id="mid-data-project-mobile"
                  type="tel"
                  value={mobileNumber}
                  onChange={(e) => {
                    setMobileNumber(e.target.value);
                    setFormErrors((prev) => ({ ...prev, mobile_number: undefined }));
                  }}
                  placeholder="e.g. +91 98765 43210"
                  required
                  className="w-full rounded-xl neu-input px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] focus:outline-none"
                />
                {formErrors.mobile_number && (
                  <p className="mt-1 text-[11px] font-bold text-red-500">
                    {formErrors.mobile_number}
                  </p>
                )}
              </div>

              {/* Company Logo Upload & Preview (Optional) */}
              <div>
                <label className="mb-1 block text-[var(--color-text-secondary)] uppercase tracking-wider">
                  Company Logo (Optional)
                </label>
                {logoPreview ? (
                  <div className="flex items-center gap-3 p-3 rounded-2xl neu-pressed">
                    <img
                      src={logoPreview}
                      alt="Logo preview"
                      className="h-12 w-12 rounded-xl object-contain bg-white p-1 border border-slate-200"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-extrabold text-[var(--color-text-primary)]">
                        Logo uploaded
                      </p>
                      <label className="text-[11px] font-bold text-[#8B5CF6] hover:underline cursor-pointer">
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
                      className="p-1 rounded-lg text-red-500 hover:bg-red-500/10"
                      title="Remove logo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-4 rounded-2xl neu-pressed border-2 border-dashed border-[var(--color-border-light)]/60 cursor-pointer hover:border-[#8B5CF6]/50 transition-colors">
                    <Upload className="h-6 w-6 text-[#8B5CF6] mb-1.5" />
                    <span className="text-xs font-bold text-[var(--color-text-primary)]">
                      Click to upload company logo
                    </span>
                    <span className="text-[10px] font-semibold text-[var(--color-text-tertiary)] mt-0.5">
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
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  disabled={createMutation.isPending}
                  className="flex-1 rounded-xl neu-btn px-4 py-2.5 text-xs font-bold text-[var(--color-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl neu-btn-primary px-4 py-2.5 text-xs font-bold text-white shadow-md hover:scale-[1.01] disabled:opacity-50 cursor-pointer"
                >
                  {createMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <span>Create Folder</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Project Confirmation */}
      <ConfirmDialog
        open={!!deletingProject}
        onClose={() => setDeletingProject(null)}
        onConfirm={() => deletingProject && deleteMutation.mutate(deletingProject.id)}
        title="Delete project folder?"
        description={`Are you sure you want to delete "${deletingProject?.company_name} - ${deletingProject?.project_name}"? This will remove all associated payment schedules, documents, and invoices.`}
        confirmLabel="Delete Folder"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
