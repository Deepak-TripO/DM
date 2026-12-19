import { supabase } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/authCache';

export const PROJECT_LEAD_COMMERCIAL_BUCKET = 'project-lead-commercial';
export const PROJECT_LEAD_COMMERCIAL_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_COMMERCIAL_STORAGE_EXTENSIONS = ['.xlsx', '.xls', '.csv'] as const;

export interface CommercialStorageFileRecord {
  id: string;
  task_id: string;
  commercial_lead_id: string | null;
  original_file_name: string;
  storage_path: string;
  file_type: string;
  file_size: number;
  uploaded_by: string;
  content_hash: string | null;
  imported_count: number;
  uploaded_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface UploadCommercialSourceResult {
  record: CommercialStorageFileRecord;
  deduplicated: boolean;
}

function sanitizeStorageFileName(fileName: string): string {
  const cleaned = fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_');
  return cleaned || 'commercial_upload.csv';
}

function resolveCommercialMimeType(file: File): string {
  if (file.type && file.type.trim()) {
    return file.type;
  }
  const lower = file.name.trim().toLowerCase();
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) {
    return 'application/vnd.ms-excel';
  }
  return 'text/csv';
}

export function buildCommercialStoragePath(
  taskId: string,
  userId: string,
  fileId: string,
  fileName: string
): string {
  return `commercial/${taskId}/${userId}/${fileId}_${sanitizeStorageFileName(fileName)}`;
}

export function validateCommercialStorageFile(file: Pick<File, 'name' | 'size'>): void {
  const lower = (file.name || '').trim().toLowerCase();
  const validExt = ALLOWED_COMMERCIAL_STORAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!validExt) {
    throw new Error('Unsupported file type. Only .xlsx, .xls, and .csv files are allowed.');
  }
  if (!file.size || file.size <= 0) {
    throw new Error('Cannot upload an empty file.');
  }
  if (file.size > PROJECT_LEAD_COMMERCIAL_MAX_FILE_BYTES) {
    throw new Error('File size exceeds the 10 MB bucket limit.');
  }
}

export async function computeFileSha256(file: Pick<File, 'arrayBuffer'>): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      return null;
    }
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

function isMissingRelationError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

/**
 * Uploads a validated Commercial Excel/CSV file to the private 'project-lead-commercial' bucket
 * and records deduplicated metadata in public.project_lead_commercial_files.
 */
export async function uploadCommercialSourceFile(params: {
  taskId: string;
  file: File;
  userId?: string;
  importedCount?: number;
  commercialLeadId?: string | null;
  onProgress?: (percent: number) => void;
}): Promise<UploadCommercialSourceResult> {
  const { taskId, file, importedCount = 0, commercialLeadId = null, onProgress } = params;

  validateCommercialStorageFile(file);

  const sessionUser = await getSessionUser();
  const effectiveUserId = params.userId || sessionUser?.id;
  if (!effectiveUserId) {
    throw new Error('Access Denied: Please sign in to upload files to project-lead-commercial.');
  }

  onProgress?.(15);
  const contentHash = await computeFileSha256(file);

  // Deduplicate identical active file uploads by the same user for this task
  if (contentHash) {
    const { data: existingMatch } = await supabase
      .from('project_lead_commercial_files')
      .select('*')
      .eq('task_id', taskId)
      .eq('uploaded_by', effectiveUserId)
      .eq('content_hash', contentHash)
      .is('deleted_at', null)
      .maybeSingle();

    if (existingMatch) {
      const existingRecord = existingMatch as CommercialStorageFileRecord;
      if (importedCount > (existingRecord.imported_count || 0) || (commercialLeadId && !existingRecord.commercial_lead_id)) {
        const { data: updated } = await supabase
          .from('project_lead_commercial_files')
          .update({
            imported_count: Math.max(importedCount, existingRecord.imported_count || 0),
            commercial_lead_id: existingRecord.commercial_lead_id || commercialLeadId,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingRecord.id)
          .select()
          .single();

        onProgress?.(100);
        return {
          record: (updated as CommercialStorageFileRecord) || existingRecord,
          deduplicated: true,
        };
      }

      onProgress?.(100);
      return { record: existingRecord, deduplicated: true };
    }
  }

  const fileId = crypto.randomUUID();
  const storagePath = buildCommercialStoragePath(taskId, effectiveUserId, fileId, file.name);
  const resolvedMime = resolveCommercialMimeType(file);

  onProgress?.(40);
  const { error: uploadError } = await supabase.storage
    .from(PROJECT_LEAD_COMMERCIAL_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '3600',
      contentType: resolvedMime,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      `Storage upload failed (${PROJECT_LEAD_COMMERCIAL_BUCKET}): ${uploadError.message}`
    );
  }

  onProgress?.(75);
  const now = new Date().toISOString();
  const { data: insertedMeta, error: metaError } = await supabase
    .from('project_lead_commercial_files')
    .insert({
      id: fileId,
      task_id: taskId,
      commercial_lead_id: commercialLeadId,
      original_file_name: file.name,
      storage_path: storagePath,
      file_type: resolvedMime,
      file_size: file.size,
      uploaded_by: effectiveUserId,
      content_hash: contentHash,
      imported_count: importedCount,
      uploaded_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (metaError || !insertedMeta) {
    // Roll back orphaned storage object on metadata write failure
    await supabase.storage
      .from(PROJECT_LEAD_COMMERCIAL_BUCKET)
      .remove([storagePath])
      .catch(() => {});

    throw new Error(
      metaError?.message || 'Failed to save uploaded file metadata to project_lead_commercial_files.'
    );
  }

  onProgress?.(100);
  return {
    record: insertedMeta as CommercialStorageFileRecord,
    deduplicated: false,
  };
}

/** Lists active uploaded source files for a Project Lead Commercial task. */
export async function listCommercialUploadedFiles(
  taskId: string
): Promise<CommercialStorageFileRecord[]> {
  const sessionUser = await getSessionUser();
  if (!sessionUser?.id) {
    return [];
  }

  const { data, error } = await supabase
    .from('project_lead_commercial_files')
    .select('*')
    .eq('task_id', taskId)
    .is('deleted_at', null)
    .order('uploaded_at', { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) {
      return [];
    }
    throw new Error(error.message || 'Failed to load uploaded Commercial files.');
  }

  return (data as CommercialStorageFileRecord[]) || [];
}

/** Generates a temporary private signed URL for downloading or inspecting an uploaded Commercial file. */
export async function getCommercialFileSignedUrl(
  storagePath: string,
  expiresIn = 300,
  downloadFileName?: string
): Promise<string> {
  if (!storagePath) {
    throw new Error('Storage path is required to retrieve the file.');
  }

  const sessionUser = await getSessionUser();
  if (!sessionUser?.id) {
    throw new Error('Access Denied: Please sign in to retrieve stored files.');
  }

  const { data, error } = await supabase.storage
    .from(PROJECT_LEAD_COMMERCIAL_BUCKET)
    .createSignedUrl(
      storagePath,
      expiresIn,
      downloadFileName ? { download: downloadFileName } : undefined
    );

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create signed URL for file retrieval.');
  }

  return data.signedUrl;
}

/** Removes the storage object from 'project-lead-commercial' and soft-deletes its metadata record. */
export async function deleteCommercialUploadedFile(
  record: Pick<CommercialStorageFileRecord, 'id' | 'storage_path'>
): Promise<void> {
  const sessionUser = await getSessionUser();
  if (!sessionUser?.id) {
    throw new Error('Access Denied: Please sign in to delete uploaded files.');
  }

  const { error: storageErr } = await supabase.storage
    .from(PROJECT_LEAD_COMMERCIAL_BUCKET)
    .remove([record.storage_path]);

  if (storageErr && !storageErr.message.toLowerCase().includes('not found')) {
    throw new Error(storageErr.message || 'Failed to delete file from storage bucket.');
  }

  const { error: dbErr } = await supabase
    .from('project_lead_commercial_files')
    .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', record.id);

  if (dbErr) {
    throw new Error(dbErr.message || 'Failed to delete uploaded file metadata.');
  }
}
