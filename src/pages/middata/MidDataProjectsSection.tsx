import { useState, useEffect, useRef, Suspense } from 'react';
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
import { lazyRetry } from '@/lib/lazyRetry';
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
  Layers,
} from 'lucide-react';
import { toast } from 'sonner';

const MidDataMaintenanceSection = lazyRetry(() =>
  import('./MidDataMaintenanceSection').then((m) => ({ default: m.MidDataMaintenanceSection }))
);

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
export function MidDataProjectsSection({
  taskId,
  resetSignal,
}: MidDataProjectsSectionProps) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const openedProjectId = searchParams.get('projectId') || '';
  const activeProjectTab: 'project' | 'maintenance' =
    searchParams.get('projectTab') === 'maintenance' ? 'maintenance' : 'project';

  const switchProjectTab = (nextTab: 'project' | 'maintenance') => {
    setFallbackProject(null);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'project');
      next.delete('projectId');
      if (nextTab === 'maintenance') {
        next.set('projectTab', 'maintenance');
        next.delete('metaSection');
        next.delete('metaProjectId');
      } else {
        next.delete('projectTab');
        next.delete('metaSection');
        next.delete('metaProjectId');
      }
      return next;
    });
  };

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
          if (
            !prev.has('projectId') &&
            !prev.has('projectTab') &&
            !prev.has('metaSection') &&
            !prev.has('metaProjectId')
          ) {
            return prev;
          }
          const next = new URLSearchParams(prev);
          next.delete('projectId');
          next.delete('projectTab');
          next.delete('metaSection');
          next.delete('metaProjectId');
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
    staleTime: 1000 * 15,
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
        className="inline-flex items-center gap-1 rounded-lg bg-black border border-[#252525] p-0.5"
      >
        <button
          type="button"
          onClick={(e) => handleStatusChange(e, project, 'Active')}
          disabled={isBusy}
          aria-pressed={currentStatus === 'Active'}
          className={cn(
            'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60',
            currentStatus === 'Active'
              ? 'bg-emerald-600 text-white'
              : 'text-[#BDBDBD] hover:text-emerald-400'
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
            'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60',
            currentStatus === 'Inactive'
              ? 'bg-rose-600 text-white'
              : 'text-[#BDBDBD] hover:text-rose-400'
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
        <div className="flex flex-col items-center justify-center py-20 space-y-2.5">
          <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
          <p className="text-xs font-medium text-[#BDBDBD]">
            Opening project folder...
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center flex flex-col items-center justify-center space-y-3 max-w-md mx-auto my-8">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-500/15 text-red-400">
          <AlertCircle className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-white">
            {isOpenedProjectError ? 'Unable to load project folder' : 'Project folder not found'}
          </h2>
          <p className="text-xs text-[#BDBDBD]">
            {isOpenedProjectError
              ? 'An error occurred while fetching this project. Please retry.'
              : 'This project folder could not be found or may have been deleted.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => refetchOpenedProject()}
            className="flex items-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={handleCloseProject}
            className="flex items-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Projects</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Top Header, Project/Maintenance Toggle & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5">
          <h1 className="text-lg font-semibold tracking-tight text-white">
            Projects
          </h1>

          {/* Toggle-style navigation between Project and Maintenance */}
          <div
            role="tablist"
            aria-label="Project and Maintenance toggle"
            className="inline-flex items-center rounded-lg bg-[#0D0D0D] border border-[#252525] p-0.5 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeProjectTab === 'project'}
              onClick={() => switchProjectTab('project')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                activeProjectTab === 'project'
                  ? 'bg-[#00E5F0] text-black font-semibold'
                  : 'text-[#BDBDBD] hover:text-white'
              )}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Project</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeProjectTab === 'maintenance'}
              onClick={() => switchProjectTab('maintenance')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                activeProjectTab === 'maintenance'
                  ? 'bg-[#00E5F0] text-black font-semibold'
                  : 'text-[#BDBDBD] hover:text-white'
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Maintenance</span>
            </button>
          </div>
        </div>

        {activeProjectTab === 'project' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchProjectTab('maintenance')}
              className="flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              title="Open Maintenance page inside Project section"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Project to Maintenance</span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetForm();
                setCreateModalOpen(true);
              }}
              className="flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Create Project Folder</span>
            </button>
          </div>
        )}
      </div>

      {activeProjectTab === 'maintenance' ? (
        <Suspense
          fallback={
            <div className="flex h-40 w-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#00E5F0]" />
            </div>
          }
        >
          <MidDataMaintenanceSection
            taskId={taskId || ''}
            resetSignal={resetSignal}
            onBackToProject={() => switchProjectTab('project')}
          />
        </Suspense>
      ) : (
        <>
          {/* Search Bar */}
      <div className="relative w-full sm:max-w-md">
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
        <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-8 text-center flex flex-col items-center justify-center min-h-[200px]">
          <FolderKanban className="h-8 w-8 text-[#00E5F0] mb-2.5" />
          <h3 className="text-sm font-semibold text-white">
            No project folders yet
          </h3>
          <button
            type="button"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 w-full">
          {projects.map((project) => {
            const projectStatus = normalizeProjectStatus(project.status);
            return (
              <div
                key={project.id}
                onClick={() => handleOpenProject(project)}
                className="group relative flex flex-col justify-between rounded-xl bg-[#0D0D0D] p-4 text-left transition-colors cursor-pointer border border-[#252525] hover:border-[#00E5F0] overflow-hidden"
              >
                {/* Card Top: Logo & Delete Action */}
                <div className="flex items-start justify-between gap-2.5 mb-3">
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                    {project.company_logo ? (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252525] p-1 bg-white shrink-0 overflow-hidden">
                        <img
                          src={project.company_logo}
                          alt={project.company_name}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#00E5F0]/15 text-[#00E5F0] border border-[#00E5F0]/30 font-semibold text-xs shrink-0">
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

                {/* Card Middle: Financial Preview, Address/Mobile, Created & Read-Only Status */}
                <div className="space-y-1.5 py-2 border-t border-[#252525]">
                  <div className="flex items-center justify-between text-xs text-[#BDBDBD]">
                    <span>Project Amount</span>
                    <span className="text-xs font-semibold text-white">
                      {formatCurrency(project.total_amount)}
                    </span>
                  </div>
                  {project.address && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#BDBDBD] truncate">
                      <MapPin className="h-3 w-3 shrink-0 text-[#00E5F0]" />
                      <span className="truncate">{project.address}</span>
                    </div>
                  )}
                  {project.mobile_number && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#BDBDBD] truncate">
                      <Phone className="h-3 w-3 shrink-0 text-emerald-400" />
                      <span className="truncate">{project.mobile_number}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-[#BDBDBD]">
                    <span>Created</span>
                    <span>{formatDate(project.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#BDBDBD]">
                    <span>Status</span>
                    <span
                      className={cn(
                        'inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                        projectStatus === 'Active'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-rose-500/15 text-rose-400'
                      )}
                    >
                      {projectStatus}
                    </span>
                  </div>
                </div>

                {/* Card Bottom: Open Folder Link */}
                <div className="flex items-center justify-between pt-2.5 border-t border-[#252525] text-xs font-medium text-[#00E5F0]">
                  <span>Open Project Folder</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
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
            className="absolute inset-0 bg-black/75"
            onClick={() => !createMutation.isPending && setCreateModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h2 className="text-sm font-semibold text-white">
                Create Project Folder
              </h2>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                disabled={createMutation.isPending}
                className="p-1 rounded-lg text-[#BDBDBD] hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form (1. Company Name, 2. Project Name, 3. Address, 4. Mobile Number) */}
            <form onSubmit={handleFormSubmit} className="space-y-3 text-xs" noValidate>
              {/* 1. Company Name */}
              <div>
                <label
                  htmlFor="mid-data-project-company"
                  className="mb-1 block text-[#BDBDBD] font-medium"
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
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
                {formErrors.company_name && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {formErrors.company_name}
                  </p>
                )}
              </div>

              {/* 2. Project Name */}
              <div>
                <label
                  htmlFor="mid-data-project-name"
                  className="mb-1 block text-[#BDBDBD] font-medium"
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
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
                {formErrors.project_name && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {formErrors.project_name}
                  </p>
                )}
              </div>

              {/* 3. Address */}
              <div>
                <label
                  htmlFor="mid-data-project-address"
                  className="mb-1 block text-[#BDBDBD] font-medium"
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
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none resize-none"
                />
                {formErrors.address && (
                  <p className="mt-1 text-[11px] text-red-400">{formErrors.address}</p>
                )}
              </div>

              {/* 4. Mobile Number */}
              <div>
                <label
                  htmlFor="mid-data-project-mobile"
                  className="mb-1 block text-[#BDBDBD] font-medium"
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
                  className="w-full rounded-lg bg-black border border-[#252525] px-3 py-2 text-xs text-white placeholder:text-[#BDBDBD] focus:border-[#00E5F0] focus:outline-none"
                />
                {formErrors.mobile_number && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {formErrors.mobile_number}
                  </p>
                )}
              </div>

              {/* Company Logo Upload & Preview (Optional) */}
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
                      <p className="text-xs font-medium text-white">
                        Logo uploaded
                      </p>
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
                  disabled={createMutation.isPending}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[#00E5F0] text-black hover:bg-[#00E5F0]/90 px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer transition-colors"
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
        </>
      )}
    </div>
  );
}
