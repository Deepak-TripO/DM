import { useState, useRef, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Download,
  Loader2,
  ArrowLeft,
  Trash2,
} from 'lucide-react';
import {
  bulkImportCommercialProjectLeadEntries,
  type CommercialBulkImportResult,
  type CommercialProjectLeadEntry,
} from '@/services/projectLeadService';
import {
  uploadCommercialSourceFile,
  listCommercialUploadedFiles,
  getCommercialFileSignedUrl,
  deleteCommercialUploadedFile,
  PROJECT_LEAD_COMMERCIAL_BUCKET,
  type CommercialStorageFileRecord,
} from '@/services/projectLeadCommercialStorageService';
import {
  buildImportErrorReportCsv,
  parseCommercialSpreadsheetFile,
  type CommercialUploadParseResult,
  type ParsedCommercialPreviewRow,
} from './commercialImportUtils';
import { formatBytes } from '@/utils';
import { toast } from 'sonner';

interface CommercialUploadModalProps {
  open: boolean;
  onClose: () => void;
  taskId: string;
  userId?: string;
  existingEntries: CommercialProjectLeadEntry[];
  onImportComplete: () => Promise<void> | void;
}

type ModalStage = 'select' | 'preview' | 'summary';
type PreviewTab = 'all' | 'valid' | 'duplicate' | 'invalid';

const PREVIEW_ROW_RENDER_LIMIT = 200;

/**
 * Modal workflow for uploading .xlsx, .xls, and .csv files into Project Lead -> Commercial:
 * File Selection -> Automatic Column Mapping & Preview -> Chunked Import & Summary Report.
 */
export function CommercialUploadModal({
  open,
  onClose,
  taskId,
  userId,
  existingEntries,
  onImportComplete,
}: CommercialUploadModalProps) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const confirmLockRef = useRef(false);

  const [stage, setStage] = useState<ModalStage>('select');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parseResult, setParseResult] = useState<CommercialUploadParseResult | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('all');

  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ processed: 0, total: 0 });
  const [storageProgress, setStorageProgress] = useState(0);
  const [importResult, setImportResult] = useState<CommercialBulkImportResult | null>(null);
  const [storedFileRecord, setStoredFileRecord] = useState<CommercialStorageFileRecord | null>(null);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  const { data: uploadedFiles = [], isLoading: loadingUploadedFiles } = useQuery({
    queryKey: ['commercialUploadedFiles', taskId],
    queryFn: () => listCommercialUploadedFiles(taskId),
    enabled: open,
  });

  const resetModalState = () => {
    confirmLockRef.current = false;
    setStage('select');
    setIsDragging(false);
    setIsParsing(false);
    setParseError(null);
    setSelectedFile(null);
    setParseResult(null);
    setPreviewTab('all');
    setIsImporting(false);
    setImportProgress({ processed: 0, total: 0 });
    setStorageProgress(0);
    setImportResult(null);
    setStoredFileRecord(null);
    setStorageNotice(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (isParsing || isImporting) return;
    resetModalState();
    onClose();
  };

  const handleFileChosen = async (file: File | null | undefined) => {
    if (!file) return;
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parseCommercialSpreadsheetFile(file, existingEntries);
      setSelectedFile(file);
      setParseResult(parsed);
      setPreviewTab(
        parsed.validRows.length > 0
          ? 'all'
          : parsed.invalidRows.length > 0
          ? 'invalid'
          : 'duplicate'
      );
      setStage('preview');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to read the uploaded file. Please check the format and try again.';
      setSelectedFile(null);
      setParseError(msg);
      toast.error(msg);
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const filteredPreviewRows = useMemo<ParsedCommercialPreviewRow[]>(() => {
    if (!parseResult) return [];
    if (previewTab === 'valid') {
      return parseResult.previewRows.filter((r) => r.category === 'valid');
    }
    if (previewTab === 'duplicate') {
      return parseResult.duplicateRows;
    }
    if (previewTab === 'invalid') {
      return parseResult.invalidRows;
    }
    return parseResult.previewRows;
  }, [parseResult, previewTab]);

  const visiblePreviewRows = useMemo(
    () => filteredPreviewRows.slice(0, PREVIEW_ROW_RENDER_LIMIT),
    [filteredPreviewRows]
  );

  const handleConfirmImport = async () => {
    if (!parseResult || parseResult.validRows.length === 0 || isImporting || confirmLockRef.current) {
      return;
    }

    confirmLockRef.current = true;
    setIsImporting(true);
    setImportProgress({ processed: 0, total: parseResult.validRows.length });
    setStorageProgress(0);
    setStoredFileRecord(null);
    setStorageNotice(null);

    try {
      const result = await bulkImportCommercialProjectLeadEntries(
        taskId,
        parseResult.validRows,
        userId,
        (processed, total) => setImportProgress({ processed, total })
      );

      if (selectedFile) {
        try {
          const uploadRes = await uploadCommercialSourceFile({
            taskId,
            file: selectedFile,
            userId,
            importedCount: result.importedEntries.length,
            commercialLeadId: result.importedEntries[0]?.id ?? null,
            onProgress: (pct) => setStorageProgress(pct),
          });
          setStoredFileRecord(uploadRes.record);
          await queryClient.invalidateQueries({ queryKey: ['commercialUploadedFiles', taskId] });
        } catch (storageErr: unknown) {
          const errMsg =
            storageErr instanceof Error
              ? storageErr.message
              : `Could not archive file in bucket '${PROJECT_LEAD_COMMERCIAL_BUCKET}'.`;
          setStorageNotice(errMsg);
          toast.error(errMsg);
        }
      }

      setImportResult(result);
      setStage('summary');

      if (result.importedEntries.length > 0) {
        await onImportComplete();
        toast.success(
          `Imported ${result.importedEntries.length} Commercial ${
            result.importedEntries.length === 1 ? 'lead' : 'leads'
          }`
        );
      } else if (result.failedRows.length > 0) {
        toast.error(result.failedRows[0].reason || 'Import failed.');
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while importing leads.';
      toast.error(message);
    } finally {
      confirmLockRef.current = false;
      setIsImporting(false);
    }
  };

  const handleDownloadStoredFile = async (record: CommercialStorageFileRecord) => {
    setDownloadingFileId(record.id);
    try {
      const signedUrl = await getCommercialFileSignedUrl(
        record.storage_path,
        300,
        record.original_file_name
      );
      const link = document.createElement('a');
      link.href = signedUrl;
      link.download = record.original_file_name;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to retrieve stored file.');
    } finally {
      setDownloadingFileId(null);
    }
  };

  const handleDeleteStoredFile = async (record: CommercialStorageFileRecord) => {
    setDeletingFileId(record.id);
    try {
      await deleteCommercialUploadedFile(record);
      await queryClient.invalidateQueries({ queryKey: ['commercialUploadedFiles', taskId] });
      toast.success(`Removed "${record.original_file_name}" from ${PROJECT_LEAD_COMMERCIAL_BUCKET}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete stored file.');
    } finally {
      setDeletingFileId(null);
    }
  };

  const handleDownloadErrorReport = () => {
    if (!parseResult || !importResult) return;
    const csv = buildImportErrorReportCsv(
      parseResult.invalidRows,
      parseResult.duplicateRows,
      importResult.failedRows
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const baseName = parseResult.fileName.replace(/\.[^.]+$/, '') || 'commercial_upload';
    link.href = url;
    link.download = `${baseName}_error_report.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  const hasSummaryIssues =
    Boolean(parseResult && (parseResult.invalidRows.length > 0 || parseResult.duplicateRows.length > 0)) ||
    Boolean(importResult && importResult.failedRows.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" onClick={handleClose} />
      <div className="relative w-full max-w-4xl rounded-xl neu-modal p-5 space-y-4 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border-light)] pb-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="h-4 w-4 text-[var(--color-primary)] shrink-0" />
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
              {stage === 'select' && 'Upload Commercial Leads (Excel / CSV)'}
              {stage === 'preview' && 'Preview Commercial Lead Import'}
              {stage === 'summary' && 'Commercial Lead Import Summary'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isParsing || isImporting}
            className="h-7 w-7 neu-circle flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50 shrink-0"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-0.5">
          {stage === 'select' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isParsing) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (!isParsing) {
                    handleFileChosen(e.dataTransfer.files?.[0]);
                  }
                }}
                className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
                  isDragging
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/10'
                    : 'border-[#252525] bg-[#0D0D0D] hover:border-[var(--color-primary)]/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                  onChange={(e) => handleFileChosen(e.target.files?.[0])}
                  className="hidden"
                  aria-label="Select Excel or CSV file"
                />

                {isParsing ? (
                  <div className="space-y-2.5 py-2">
                    <Loader2 className="h-7 w-7 text-[var(--color-primary)] animate-spin mx-auto" />
                    <p className="text-xs font-medium text-white">
                      Reading file and validating rows...
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Upload className="h-7 w-7 text-[var(--color-primary)] mx-auto" />
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-white">
                        Choose an Excel or CSV file to upload
                      </p>
                      <p className="text-[11px] text-[#BDBDBD]">
                        Supports .xlsx, .xls, and .csv files up to 10 MB (max 5,000 rows).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Select File</span>
                    </button>
                  </div>
                )}
              </div>

              {parseError && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-400 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              <div className="rounded-lg neu-pressed p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                  Supported Columns
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#BDBDBD]">
                  <span>• Company Name (Required) — e.g. Company, Business Name</span>
                  <span>• Address (Required) — e.g. Address, Location</span>
                  <span>• District (Required) — Tamil Nadu district / city</span>
                  <span>• Mobile Number (Required) — 10–15 digits</span>
                  <span>• Service (Required) — e.g. Service, Business Service</span>
                  <span>• Status (Optional) — Complete, Follow Up, N/A, or blank</span>
                </div>
              </div>

              {(loadingUploadedFiles || uploadedFiles.length > 0) && (
                <div className="rounded-lg neu-pressed p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                      Stored Files ({PROJECT_LEAD_COMMERCIAL_BUCKET})
                    </p>
                    <span className="text-[10px] text-[#BDBDBD]">
                      {loadingUploadedFiles ? 'Loading...' : `${uploadedFiles.length} saved`}
                    </span>
                  </div>
                  {uploadedFiles.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {uploadedFiles.map((fileRec) => (
                        <div
                          key={fileRec.id}
                          className="rounded-lg bg-black border border-[#252525] px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">
                              {fileRec.original_file_name}
                            </p>
                            <p className="text-[10px] text-[#BDBDBD] truncate">
                              {formatBytes(fileRec.file_size)} · {fileRec.imported_count} imported ·{' '}
                              {new Date(fileRec.uploaded_at).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDownloadStoredFile(fileRec)}
                              disabled={downloadingFileId === fileRec.id}
                              className="neu-btn px-2.5 py-1 rounded text-[11px] font-medium text-[var(--color-primary)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Download via private signed URL"
                            >
                              {downloadingFileId === fileRec.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              <span>Download</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStoredFile(fileRec)}
                              disabled={deletingFileId === fileRec.id}
                              className="h-6 w-6 neu-circle text-red-400 hover:text-red-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
                              title="Delete stored file"
                              aria-label="Delete stored file"
                            >
                              {deletingFileId === fileRec.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {stage === 'preview' && parseResult && (
            <div className="space-y-3.5">
              {/* File Info + Stats */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg neu-pressed px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">
                    {parseResult.fileName}
                    {parseResult.sheetName ? ` · Sheet: ${parseResult.sheetName}` : ''}
                  </p>
                  <p className="text-[11px] text-[#BDBDBD]">
                    {parseResult.totalRows} data {parseResult.totalRows === 1 ? 'row' : 'rows'} detected
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setParseError(null);
                    setStage('select');
                  }}
                  disabled={isImporting}
                  className="neu-btn px-3 py-1.5 rounded-lg text-[11px] font-medium text-[var(--color-primary)] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft className="h-3 w-3" />
                  <span>Change File</span>
                </button>
              </div>

              {/* Detected Column Mapping */}
              <div className="rounded-lg neu-pressed p-3 space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
                  Detected Column Mapping
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {parseResult.detectedMappings.map((m) => (
                    <div
                      key={m.field}
                      className="rounded-lg bg-black border border-[#252525] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-[#BDBDBD] truncate">
                        {m.label}
                        {m.required ? ' *' : ''}
                      </span>
                      <span
                        className={`font-medium truncate ${
                          m.sourceHeader
                            ? 'text-[var(--color-primary)]'
                            : m.required
                            ? 'text-red-400'
                            : 'text-[#737373]'
                        }`}
                        title={m.sourceHeader || 'Not mapped'}
                      >
                        {m.sourceHeader || 'Not found'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Count Summary Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTab('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border ${
                    previewTab === 'all'
                      ? 'bg-[var(--color-primary)] text-black border-[var(--color-primary)] font-semibold'
                      : 'neu-btn text-[#BDBDBD] border-[#252525]'
                  }`}
                >
                  All ({parseResult.totalRows})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('valid')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border inline-flex items-center gap-1.5 ${
                    previewTab === 'valid'
                      ? 'bg-[#00E676] text-black border-[#00E676] font-semibold'
                      : 'neu-btn text-[#00E676] border-[#252525]'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Valid ({parseResult.validRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('duplicate')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border inline-flex items-center gap-1.5 ${
                    previewTab === 'duplicate'
                      ? 'bg-amber-400 text-black border-amber-400 font-semibold'
                      : 'neu-btn text-amber-400 border-[#252525]'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Duplicates ({parseResult.duplicateRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('invalid')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border inline-flex items-center gap-1.5 ${
                    previewTab === 'invalid'
                      ? 'bg-red-500 text-white border-red-500 font-semibold'
                      : 'neu-btn text-red-400 border-[#252525]'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Invalid ({parseResult.invalidRows.length})</span>
                </button>
              </div>

              {/* Preview Table */}
              <div className="neu-table-container max-h-[300px] overflow-auto">
                <table className="w-full min-w-[740px] text-left text-[11px] neu-table">
                  <thead className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)] border-b border-[var(--color-border-light)] sticky top-0 bg-[#0D0D0D]">
                    <tr>
                      <th className="px-3 py-2 whitespace-nowrap">Row</th>
                      <th className="px-3 py-2 whitespace-nowrap">State</th>
                      <th className="px-3 py-2 whitespace-nowrap">Company Name</th>
                      <th className="px-3 py-2 whitespace-nowrap">District</th>
                      <th className="px-3 py-2 whitespace-nowrap">Mobile</th>
                      <th className="px-3 py-2 whitespace-nowrap">Service</th>
                      <th className="px-3 py-2 whitespace-nowrap">Status</th>
                      <th className="px-3 py-2">Notes / Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-light)]">
                    {visiblePreviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-6 text-center text-[#BDBDBD]">
                          No rows in this category.
                        </td>
                      </tr>
                    ) : (
                      visiblePreviewRows.map((row) => (
                        <tr key={`${row.rowNumber}-${row.category}`}>
                          <td className="px-3 py-2 text-[#BDBDBD] whitespace-nowrap">
                            #{row.rowNumber}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.category === 'valid' && (
                              <span className="inline-flex px-2 py-0.5 rounded bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30 font-medium">
                                Valid
                              </span>
                            )}
                            {row.category === 'duplicate' && (
                              <span className="inline-flex px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 font-medium">
                                Duplicate
                              </span>
                            )}
                            {row.category === 'invalid' && (
                              <span className="inline-flex px-2 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/30 font-medium">
                                Invalid
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-white font-medium whitespace-nowrap max-w-[160px] truncate">
                            {row.company_name || '—'}
                          </td>
                          <td className="px-3 py-2 text-[#BDBDBD] whitespace-nowrap">
                            {row.district || '—'}
                          </td>
                          <td className="px-3 py-2 text-[var(--color-primary)] whitespace-nowrap">
                            {row.mobile_number || '—'}
                          </td>
                          <td className="px-3 py-2 text-[#BDBDBD] whitespace-nowrap max-w-[130px] truncate">
                            {row.service || '—'}
                          </td>
                          <td className="px-3 py-2 text-[#BDBDBD] whitespace-nowrap">
                            {row.status || row.rawStatus || '—'}
                          </td>
                          <td className="px-3 py-2 text-[#BDBDBD] max-w-[260px]">
                            {row.reasons.length > 0 ? (
                              <span className={row.category === 'invalid' ? 'text-red-400' : 'text-amber-400'}>
                                {row.reasons.join(' ')}
                              </span>
                            ) : (
                              <span className="text-[#00E676]">Ready to import</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {filteredPreviewRows.length > PREVIEW_ROW_RENDER_LIMIT && (
                <p className="text-[11px] text-[#BDBDBD]">
                  Showing first {PREVIEW_ROW_RENDER_LIMIT} of {filteredPreviewRows.length} rows in preview. All {parseResult.validRows.length} valid leads will be imported.
                </p>
              )}

              {isImporting && (
                <div className="rounded-lg neu-pressed p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-white">
                    <span>
                      {storageProgress > 0
                        ? `Uploading file to ${PROJECT_LEAD_COMMERCIAL_BUCKET}...`
                        : 'Importing valid leads...'}
                    </span>
                    <span>
                      {storageProgress > 0
                        ? `${storageProgress}%`
                        : `${importProgress.processed} / ${importProgress.total}`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#1a1a1a] overflow-hidden">
                    <div
                      className="h-full bg-[var(--color-primary)] transition-all"
                      style={{
                        width: `${
                          storageProgress > 0
                            ? storageProgress
                            : importProgress.total > 0
                            ? Math.round((importProgress.processed / importProgress.total) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {stage === 'summary' && parseResult && importResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="rounded-lg neu-pressed p-3">
                  <p className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">Total Rows</p>
                  <p className="text-base font-semibold text-white mt-0.5">
                    {parseResult.totalRows}
                  </p>
                </div>
                <div className="rounded-lg neu-pressed p-3">
                  <p className="text-[10px] uppercase tracking-wider text-[#00E676]">Imported</p>
                  <p className="text-base font-semibold text-[#00E676] mt-0.5">
                    {importResult.importedEntries.length}
                  </p>
                </div>
                <div className="rounded-lg neu-pressed p-3">
                  <p className="text-[10px] uppercase tracking-wider text-red-400">
                    Skipped Invalid
                  </p>
                  <p className="text-base font-semibold text-red-400 mt-0.5">
                    {parseResult.invalidRows.length}
                  </p>
                </div>
                <div className="rounded-lg neu-pressed p-3">
                  <p className="text-[10px] uppercase tracking-wider text-amber-400">
                    Duplicates
                  </p>
                  <p className="text-base font-semibold text-amber-400 mt-0.5">
                    {parseResult.duplicateRows.length}
                  </p>
                </div>
                <div className="rounded-lg neu-pressed p-3">
                  <p className="text-[10px] uppercase tracking-wider text-red-400">Failed</p>
                  <p className="text-base font-semibold text-red-400 mt-0.5">
                    {importResult.failedRows.length}
                  </p>
                </div>
              </div>

              {importResult.failedRows.length > 0 && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 space-y-1.5">
                  <p className="text-xs font-semibold text-red-400">
                    Failed Database Rows ({importResult.failedRows.length})
                  </p>
                  <ul className="text-[11px] text-red-300 space-y-1 max-h-36 overflow-y-auto">
                    {importResult.failedRows.slice(0, 50).map((f) => (
                      <li key={f.rowNumber}>
                        Row #{f.rowNumber} ({f.company_name || 'Unknown'}): {f.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {storedFileRecord && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg neu-pressed px-3.5 py-2.5 border border-[#00E676]/30">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#00E676]">
                      Source file stored securely in {PROJECT_LEAD_COMMERCIAL_BUCKET}
                    </p>
                    <p className="text-[11px] text-[#BDBDBD] truncate">
                      {storedFileRecord.original_file_name} ({formatBytes(storedFileRecord.file_size)})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadStoredFile(storedFileRecord)}
                    disabled={downloadingFileId === storedFileRecord.id}
                    className="neu-btn px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--color-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Retrieve File</span>
                  </button>
                </div>
              )}

              {storageNotice && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-300">
                  Storage notice: {storageNotice}
                </div>
              )}

              {hasSummaryIssues && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg neu-pressed px-3.5 py-2.5">
                  <p className="text-xs text-[#BDBDBD]">
                    Some rows were skipped or failed. Download the CSV report to inspect details.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadErrorReport}
                    className="neu-btn px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--color-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Error Report</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-border-light)] shrink-0">
          {stage === 'select' && (
            <button
              type="button"
              onClick={handleClose}
              disabled={isParsing}
              className="px-4 py-2 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
          )}

          {stage === 'preview' && parseResult && (
            <>
              <button
                type="button"
                onClick={handleClose}
                disabled={isImporting}
                className="px-4 py-2 rounded-lg neu-btn text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={parseResult.validRows.length === 0 || isImporting}
                className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <span>
                    Confirm Import ({parseResult.validRows.length})
                  </span>
                )}
              </button>
            </>
          )}

          {stage === 'summary' && (
            <button
              type="button"
              onClick={handleClose}
              className="neu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold text-black cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
