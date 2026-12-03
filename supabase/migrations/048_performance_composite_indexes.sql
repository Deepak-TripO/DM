-- 048_performance_composite_indexes.sql
-- Safe composite indexes for frequently filtered and sorted queries across DM modules

DO $$
BEGIN
    IF to_regclass('public.files') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_files_folder_deleted_created ON public.files(folder_id, deleted_at, created_at DESC)';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_files_deleted_updated ON public.files(deleted_at, updated_at DESC)';
    END IF;

    IF to_regclass('public.folders') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_folders_parent_deleted_name ON public.folders(parent_id, deleted_at, name)';
    END IF;

    IF to_regclass('public.finance_entries') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_finance_entries_task_deleted_date ON public.finance_entries(task_id, is_deleted, date DESC)';
    END IF;

    IF to_regclass('public.mid_finance_entries') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_finance_entries_task_deleted_date ON public.mid_finance_entries(task_id, is_deleted, date DESC)';
    END IF;

    IF to_regclass('public.mid_finance_project_expenses') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_finance_expenses_project_date ON public.mid_finance_project_expenses(project_id, date DESC)';
    END IF;

    IF to_regclass('public.mid_finance_payment_schedules') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_finance_payment_schedules_project_date ON public.mid_finance_payment_schedules(project_id, date DESC)';
    END IF;

    IF to_regclass('public.mid_finance_project_invoices') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_finance_invoices_project_created ON public.mid_finance_project_invoices(project_id, created_at DESC)';
    END IF;

    IF to_regclass('public.mid_data_invoices') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_task_created ON public.mid_data_invoices(task_id, created_at DESC)';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_project_created ON public.mid_data_invoices(project_id, project_type, created_at DESC)';
    END IF;

    IF to_regclass('public.project_lead_entries') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_project_lead_entries_task_deleted_created ON public.project_lead_entries(task_id, deleted_at, created_at DESC)';
    END IF;

    IF to_regclass('public.mid_data_student_projects') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_data_student_projects_task_created ON public.mid_data_student_projects(task_id, created_at DESC)';
    END IF;

    IF to_regclass('public.mid_data_student_project_payments') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_data_sp_payments_project_date ON public.mid_data_student_project_payments(student_project_id, date DESC)';
    END IF;

    IF to_regclass('public.mid_data_student_project_expenses') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_mid_data_sp_expenses_project_date ON public.mid_data_student_project_expenses(student_project_id, date DESC)';
    END IF;
END
$$;
